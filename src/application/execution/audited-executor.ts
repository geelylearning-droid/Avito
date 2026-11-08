import { randomUUID } from "node:crypto";
import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import { executeSafely } from "./safe-executor.js";
import { evaluateExecutionGate } from "./guardrails.js";
import type { ExecutionContext, ExecutionPolicy, MutationExecutor } from "./types.js";
import { MutationUncertainError } from "./types.js";

function stableJson(value: unknown): string {
  if (value===undefined) return "undefined";
  if (typeof value==="number"&&!Number.isFinite(value)) return JSON.stringify(String(value));
  if (Array.isArray(value)) return "["+value.map(stableJson).join(",")+"]";
  if (value && typeof value==="object") {
    return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b))
      .map(([key,item])=>JSON.stringify(key)+":"+stableJson(item)).join(",")+"}";
  }
  return JSON.stringify(value);
}

function utcDayBounds(now: string): { dayStart: string; dayEnd: string } {
  const date = new Date(now);
  if (Number.isNaN(date.getTime())) throw new Error("Invalid execution timestamp");
  const dayStartDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayEndDate = new Date(dayStartDate);
  dayEndDate.setUTCDate(dayEndDate.getUTCDate() + 1);
  return { dayStart: dayStartDate.toISOString(), dayEnd: dayEndDate.toISOString() };
}

function utcMonthBounds(now: string): { monthStart: string; monthEnd: string } {
  const date=new Date(now);
  if(Number.isNaN(date.getTime())) throw new Error("Invalid execution timestamp");
  return {
    monthStart:new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1)).toISOString(),
    monthEnd:new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)).toISOString(),
  };
}

export async function executeWithAudit(input: {
  executor: MutationExecutor;
  store: ExecutionStore;
  context: ExecutionContext;
  policy: ExecutionPolicy;
}): Promise<ExecutionRecord> {
  await input.store.saveActionPlan(input.context.plan);

  // An action plan is immutable and single-use. If an execution record already
  // exists, never invoke the remote mutation again: retries must reconcile or
  // settle the existing record instead of risking a duplicate paid action.
  const previous = await input.store.findExecutionRecord(input.context.plan.id);
  if (previous) {
    if (previous.result !== "UNCERTAIN" && previous.result !== "IN_PROGRESS") {
      const amount = input.context.plan.maxCommitmentKopecks ?? 0;
      let settlement: "COMMITTED" | "RELEASED" | "HELD" | "NONE" = "NONE";
      if (amount > 0) {
        settlement = await input.store.settleReservation({
          actionPlanId: input.context.plan.id,
          executionRecordId: previous.id,
          amountKopecks: amount,
          result: previous.result,
          occurredAt: previous.completedAt ?? input.context.now,
        });
      }
      await input.store.appendAuditEvent({
        id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_REPLAY_BLOCKED",
        actorType: "SYSTEM", occurredAt: input.context.now,
        payload: { executionRecordId: previous.id, result: previous.result, financialSettlement: settlement },
      });
      return previous;
    }

    // Reconciliation is a recovery operation too. It must share the same per-record
    // lease with the background recovery worker, otherwise two processes can race.
    const recoveryNowMs=Date.parse(input.context.now);
    if(!Number.isFinite(recoveryNowMs)) throw new Error("Invalid execution recovery timestamp");
    const recoveryStaleBefore=new Date(recoveryNowMs-5*60*1000).toISOString();
    const recoveryClaimed=input.store.claimRecovery
      ? await input.store.claimRecovery(previous.id,input.context.now,recoveryStaleBefore)
      : false;
    if(!recoveryClaimed) {
      await input.store.appendAuditEvent({
        id:randomUUID(),actionPlanId:input.context.plan.id,eventType:"EXECUTION_RECONCILIATION_CLAIM_BLOCKED",
        actorType:"SYSTEM",occurredAt:input.context.now,
        payload:{executionRecordId:previous.id,reason:"recovery_claim_unavailable_or_not_stale"},
      });
      return previous;
    }

    // An uncertain or in-progress replay must reconcile the existing remote attempt. Never
    // call execute() again: the remote mutation may already have succeeded.
    let reconciled: ExecutionRecord;
    try {
      const remoteReconciled = await input.executor.reconcile(input.context.plan, previous);
      reconciled = {
        ...remoteReconciled,
        id: previous.id,
        actionPlanId: previous.actionPlanId,
        startedAt: previous.startedAt,
      };
    } catch (error) {
      await input.store.appendAuditEvent({
        id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_RECONCILIATION_UNCERTAIN",
        actorType: "SYSTEM", occurredAt: input.context.now,
        payload: { executionRecordId: previous.id, error: error instanceof Error ? error.message : "unknown_error" },
      });
      return previous;
    }

    if(!["SUCCEEDED","FAILED","CANCELLED","UNCERTAIN","IN_PROGRESS"].includes(reconciled.result)) {
      throw new Error("Invalid reconciled execution result");
    }
    const reconciledStartedMs=Date.parse(reconciled.startedAt);
    const reconciledCompletedMs=reconciled.completedAt===undefined?undefined:Date.parse(reconciled.completedAt);
    const reconciledAtMs=reconciled.reconciledAt===undefined?undefined:Date.parse(reconciled.reconciledAt);
    if(!Number.isFinite(reconciledStartedMs)||
       (reconciledCompletedMs!==undefined&&(!Number.isFinite(reconciledCompletedMs)||reconciledCompletedMs<reconciledStartedMs))||
       (reconciledAtMs!==undefined&&(!Number.isFinite(reconciledAtMs)||reconciledAtMs<reconciledStartedMs))||
       (reconciledCompletedMs!==undefined&&reconciledAtMs!==undefined&&reconciledAtMs<reconciledCompletedMs)||
       ((reconciled.result==="SUCCEEDED"||reconciled.result==="FAILED"||reconciled.result==="CANCELLED")&&reconciledCompletedMs===undefined)||
       ((reconciled.result==="UNCERTAIN"||reconciled.result==="IN_PROGRESS")&&reconciledAtMs!==undefined)) {
      throw new Error("Invalid reconciled execution timestamps");
    }

    if (reconciled.result === "UNCERTAIN" || reconciled.result === "IN_PROGRESS") {
      await input.store.saveExecutionRecord(reconciled);
      return reconciled;
    }

    await input.store.saveExecutionRecord(reconciled);
    const amount = input.context.plan.maxCommitmentKopecks ?? 0;
    if (amount > 0) {
      await input.store.settleReservation({
        actionPlanId: input.context.plan.id,
        executionRecordId: reconciled.id,
        amountKopecks: amount,
        result: reconciled.result,
        occurredAt: reconciled.completedAt ?? input.context.now,
      });
    }
    await input.store.appendAuditEvent({
      id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_RECONCILED",
      actorType: "SYSTEM", occurredAt: input.context.now,
      payload: { executionRecordId: reconciled.id, result: reconciled.result },
    });
    return reconciled;
  }
  if (input.context.approval) await input.store.saveApproval(input.context.approval);
  const persistedPlan=input.store.findActionPlan?await input.store.findActionPlan(input.context.plan.id):null;
  if(input.store.findActionPlan && !persistedPlan) throw new Error("Persisted action plan unavailable after save");
  if(persistedPlan && (persistedPlan.id!==input.context.plan.id ||
      persistedPlan.decisionId!==input.context.plan.decisionId ||
      persistedPlan.actionType!==input.context.plan.actionType ||
      stableJson(persistedPlan.target)!==stableJson(input.context.plan.target) ||
      stableJson(persistedPlan.payload)!==stableJson(input.context.plan.payload) ||
      stableJson(persistedPlan.preconditions)!==stableJson(input.context.plan.preconditions) ||
      persistedPlan.payloadHash!==input.context.plan.payloadHash ||
      persistedPlan.idempotencyKey!==input.context.plan.idempotencyKey ||
      persistedPlan.maxCommitmentKopecks!==input.context.plan.maxCommitmentKopecks ||
      persistedPlan.requiresApproval!==input.context.plan.requiresApproval ||
      persistedPlan.expiresAt!==input.context.plan.expiresAt ||
      persistedPlan.createdAt!==input.context.plan.createdAt)) {
    throw new Error("Persisted action plan identity mismatch");
  }

  await input.store.appendAuditEvent({
    id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_REQUESTED",
    actorType: "SYSTEM", occurredAt: input.context.now,
    payload: { payloadHash: input.context.plan.payloadHash, autonomyLevel: input.context.autonomyLevel },
  });

  const gate = evaluateExecutionGate(input.context, input.policy);
  if (!gate.allowed) throw new Error(gate.reasons.join(","));

  const nowMs = Date.parse(input.context.now);
  const staleBefore = new Date(nowMs - 15 * 60 * 1000).toISOString();
  const claimed = await input.store.claimExecution(input.context.plan.id, input.context.now, staleBefore);
  if (!claimed) {
    await input.store.appendAuditEvent({
      id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_CONCURRENT_REPLAY_BLOCKED",
      actorType: "SYSTEM", occurredAt: input.context.now, payload: {},
    });
    throw new Error("Action plan execution already claimed");
  }

  const amount = input.context.plan.maxCommitmentKopecks ?? 0;
  if (amount > 0) {
    const { dayStart, dayEnd } = utcDayBounds(input.context.now);
    const monthlyBounds=utcMonthBounds(input.context.now);
    if(input.context.plan.actionType==="AVITO_REALLOCATE_PROMOTION_BUDGET"&&input.policy.monthlyFinancialCapKopecks===undefined) {
      throw new Error("Monthly financial cap is required for promotion budget execution");
    }
    const reservation = await input.store.reserveBudget({
      actionPlanId: input.context.plan.id,
      amountKopecks: amount,
      dayKey: dayStart,
      dayEnd,
      dailyCapKopecks: input.policy.dailyFinancialCapKopecks,
      ...(input.policy.monthlyFinancialCapKopecks===undefined?{}:{
        monthKey:monthlyBounds.monthStart,monthEnd:monthlyBounds.monthEnd,
        monthlyCapKopecks:input.policy.monthlyFinancialCapKopecks,
      }),
      occurredAt: input.context.now,
    });
    if (!reservation.reserved) throw new Error("Daily or monthly financial budget reservation rejected");
  }

  const attempt: ExecutionRecord = {
    id: randomUUID(),
    actionPlanId: input.context.plan.id,
    result: "IN_PROGRESS",
    startedAt: input.context.now,
  };
  await input.store.saveExecutionRecord(attempt);

  let record: ExecutionRecord;
  try {
    const remoteRecord = await executeSafely(input.executor, input.context, input.policy);
    record = {
      ...remoteRecord,
      id: attempt.id,
      actionPlanId: attempt.actionPlanId,
      startedAt: attempt.startedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown_error";
    const uncertain = error instanceof MutationUncertainError;
    record = {
      id: attempt.id,
      actionPlanId: input.context.plan.id,
      result: uncertain ? "UNCERTAIN" : "FAILED",
      startedAt: input.context.now,
      completedAt: uncertain ? undefined : input.context.now,
      sanitizedError: message,
    };
  }

  if(!["SUCCEEDED","FAILED","CANCELLED","UNCERTAIN","IN_PROGRESS"].includes(record.result)) {
    throw new Error("Invalid execution result");
  }
  const recordStartedMs=Date.parse(record.startedAt);
  const recordCompletedMs=record.completedAt===undefined?undefined:Date.parse(record.completedAt);
  const recordReconciledMs=record.reconciledAt===undefined?undefined:Date.parse(record.reconciledAt);
  if(!Number.isFinite(recordStartedMs)||
     (recordCompletedMs!==undefined&&(!Number.isFinite(recordCompletedMs)||recordCompletedMs<recordStartedMs))||
     (recordReconciledMs!==undefined&&(!Number.isFinite(recordReconciledMs)||recordReconciledMs<recordStartedMs))||
     (recordCompletedMs!==undefined&&recordReconciledMs!==undefined&&recordReconciledMs<recordCompletedMs)||
     ((record.result==="SUCCEEDED"||record.result==="FAILED"||record.result==="CANCELLED")&&recordCompletedMs===undefined)||
     ((record.result==="UNCERTAIN"||record.result==="IN_PROGRESS")&&recordReconciledMs!==undefined)) {
    throw new Error("Invalid execution timestamps");
  }
  await input.store.saveExecutionRecord(record);

  const settlement = amount > 0 && record.result !== "UNCERTAIN" && record.result !== "IN_PROGRESS"
    ? await input.store.settleReservation({
        actionPlanId: input.context.plan.id,
        executionRecordId: record.id,
        amountKopecks: amount,
        result: record.result,
        occurredAt: record.completedAt ?? input.context.now,
      })
    : "NONE";

  await input.store.appendAuditEvent({
    id: randomUUID(),
    actionPlanId: input.context.plan.id,
    eventType: "EXECUTION_" + record.result,
    actorType: "SYSTEM",
    occurredAt: record.completedAt ?? input.context.now,
    payload: { executionRecordId: record.id, reconciledAt: record.reconciledAt ?? null, financialSettlement: settlement },
  });

  return record;
}
