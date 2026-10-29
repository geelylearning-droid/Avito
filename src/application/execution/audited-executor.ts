import { randomUUID } from "node:crypto";
import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import { executeSafely } from "./safe-executor.js";
import { evaluateExecutionGate } from "./guardrails.js";
import type { ExecutionContext, ExecutionPolicy, MutationExecutor } from "./types.js";
import { MutationUncertainError } from "./types.js";

function utcDayBounds(now: string): { dayStart: string; dayEnd: string } {
  const date = new Date(now);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid execution timestamp");
  const dayStartDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayEndDate = new Date(dayStartDate);
  dayEndDate.setUTCDate(dayEndDate.getUTCDate() + 1);
  return { dayStart: dayStartDate.toISOString(), dayEnd: dayEndDate.toISOString() };
}

export async function executeWithAudit(input: {
  executor: MutationExecutor;
  store: ExecutionStore;
  context: ExecutionContext;
  policy: ExecutionPolicy;
}): Promise<ExecutionRecord> {
  await input.store.saveActionPlan(input.context.plan);
  if (input.context.approval) await input.store.saveApproval(input.context.approval);

  await input.store.appendAuditEvent({
    id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_REQUESTED",
    actorType: "SYSTEM", occurredAt: input.context.now,
    payload: { payloadHash: input.context.plan.payloadHash, autonomyLevel: input.context.autonomyLevel },
  });

  const gate = evaluateExecutionGate(input.context, input.policy);
  if (!gate.allowed) throw new Error(gate.reasons.join(","));

  const amount = input.context.plan.maxCommitmentKopecks ?? 0;
  if (amount > 0) {
    const { dayStart, dayEnd } = utcDayBounds(input.context.now);
    const reservation = await input.store.reserveBudget({
      actionPlanId: input.context.plan.id,
      amountKopecks: amount,
      dayKey: dayStart,
      dayEnd,
      dailyCapKopecks: input.policy.dailyFinancialCapKopecks,
      occurredAt: input.context.now,
    });
    if (!reservation.reserved) throw new Error("Daily financial budget reservation rejected");
  }

  try {
    const record = await executeSafely(input.executor, input.context, input.policy);
    await input.store.saveExecutionRecord(record);

    const settlement = amount > 0
      ? await input.store.settleReservation({
          actionPlanId: input.context.plan.id,
          executionRecordId: record.id,
          amountKopecks: amount,
          result: record.result,
          occurredAt: record.completedAt ?? input.context.now,
        })
      : "NONE";

    await input.store.appendAuditEvent({
      id: randomUUID(), actionPlanId: input.context.plan.id, eventType: `EXECUTION_${record.result}`,
      actorType: "SYSTEM", occurredAt: record.completedAt ?? input.context.now,
      payload: { executionRecordId: record.id, reconciledAt: record.reconciledAt ?? null, financialSettlement: settlement },
    });
    return record;
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_error";
    const uncertain = error instanceof MutationUncertainError;

    const record: ExecutionRecord = {
      id: randomUUID(),
      actionPlanId: input.context.plan.id,
      result: uncertain ? "UNCERTAIN" : "FAILED",
      startedAt: input.context.now,
      sanitizedError: message,
    };
    await input.store.saveExecutionRecord(record);

    // UNCERTAIN means the remote mutation may have happened. Keep the
    // reservation held until reconciliation resolves the remote state.
    const settlement = !uncertain && amount > 0
      ? await input.store.settleReservation({
          actionPlanId: input.context.plan.id,
          executionRecordId: record.id,
          amountKopecks: amount,
          result: "FAILED",
          occurredAt: input.context.now,
        })
      : "HELD";

    await input.store.appendAuditEvent({
      id: randomUUID(),
      actionPlanId: input.context.plan.id,
      eventType: uncertain ? "EXECUTION_UNCERTAIN" : "EXECUTION_FAILED",
      actorType: "SYSTEM",
      occurredAt: input.context.now,
      payload: { executionRecordId: record.id, reason: message, financialSettlement: settlement },
    });

    if (uncertain) return record;
    if (amount > 0) return record;
    throw error;
  }
}
