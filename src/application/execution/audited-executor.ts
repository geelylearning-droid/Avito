import { randomUUID } from "node:crypto";
import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import { executeSafely } from "./safe-executor.js";
import type { ExecutionContext, ExecutionPolicy, MutationExecutor } from "./types.js";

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

  try {
    const record = await executeSafely(input.executor, input.context, input.policy);
    await input.store.saveExecutionRecord(record);

    if ((record.committedKopecks ?? 0) > 0 && record.result === "SUCCEEDED") {
      await input.store.appendFinancialEntry({
        id: randomUUID(), actionPlanId: input.context.plan.id, executionRecordId: record.id,
        entryType: "COMMITTED", amountKopecks: record.committedKopecks!, occurredAt: record.completedAt ?? input.context.now,
      });
    }

    await input.store.appendAuditEvent({
      id: randomUUID(), actionPlanId: input.context.plan.id, eventType: `EXECUTION_${record.result}`,
      actorType: "SYSTEM", occurredAt: record.completedAt ?? input.context.now,
      payload: { executionRecordId: record.id, reconciledAt: record.reconciledAt ?? null },
    });
    return record;
  } catch (error) {
    await input.store.appendAuditEvent({
      id: randomUUID(), actionPlanId: input.context.plan.id, eventType: "EXECUTION_BLOCKED_OR_FAILED",
      actorType: "SYSTEM", occurredAt: input.context.now,
      payload: { error: error instanceof Error ? error.message : "unknown_error" },
    });
    throw error;
  }
}
