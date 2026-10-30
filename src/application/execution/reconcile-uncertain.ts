import { randomUUID } from "node:crypto";
import type { ExecutionRecord, ISODateTime } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";

export type RemoteExecutionState = "SUCCEEDED" | "FAILED" | "UNKNOWN";

export interface RemoteExecutionResolver {
  resolve(input: {
    actionPlanId: string;
    executionRecord: ExecutionRecord;
  }): Promise<RemoteExecutionState>;
}

export async function reconcileUncertainExecution(input: {
  store: ExecutionStore;
  resolver: RemoteExecutionResolver;
  record: ExecutionRecord;
  amountKopecks: number;
  now: ISODateTime;
}): Promise<{
  state: RemoteExecutionState;
  settlement: "COMMITTED" | "RELEASED" | "HELD";
  record: ExecutionRecord;
}> {
  if (input.record.result !== "UNCERTAIN" && input.record.result !== "IN_PROGRESS") {
    throw new Error("Only UNCERTAIN or IN_PROGRESS execution records may be reconciled");
  }
  if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks < 0) {
    throw new Error("Reconciliation amount must be a non-negative integer");
  }

  if(input.record.actionPlanId.trim()===""||input.record.id.trim()==="") throw new Error("Invalid reconciliation record identity");
  const nowMs = Date.parse(input.now);
  const startedMs = Date.parse(input.record.startedAt);
  const completedMs = input.record.completedAt===undefined?undefined:Date.parse(input.record.completedAt);
  const reconciledMs = input.record.reconciledAt===undefined?undefined:Date.parse(input.record.reconciledAt);
  if (!Number.isFinite(nowMs) || !Number.isFinite(startedMs) || nowMs < startedMs ||
      completedMs!==undefined ||
      (completedMs!==undefined&&(!Number.isFinite(completedMs)||completedMs<startedMs||completedMs>nowMs)) ||
      (reconciledMs!==undefined&&(!Number.isFinite(reconciledMs)||reconciledMs<startedMs||reconciledMs>nowMs))) {
    throw new Error("Invalid reconciliation timestamp");
  }

  const state = await input.resolver.resolve({
    actionPlanId: input.record.actionPlanId,
    executionRecord: input.record,
  });

  if (!["SUCCEEDED","FAILED","UNKNOWN"].includes(state)) throw new Error("Invalid remote reconciliation state");

  if (state === "UNKNOWN") {
    await input.store.appendAuditEvent({
      id: randomUUID(),
      actionPlanId: input.record.actionPlanId,
      eventType: "UNCERTAIN_RECONCILIATION_INCONCLUSIVE",
      actorType: "SYSTEM",
      occurredAt: input.now,
      payload: { executionRecordId: input.record.id, settlement: "HELD" },
    });
    return { state, settlement: "HELD", record: input.record };
  }

  const reconciledRecord: ExecutionRecord = {
    ...input.record,
    result: state,
    reconciledAt: input.now,
    completedAt: input.record.completedAt ?? input.now,
  };

  // Persist the reconciled execution record before settling money. If the
  // settlement transaction fails, the record remains available for a safe,
  // idempotent reconciliation retry rather than losing the observed remote state.
  await input.store.saveExecutionRecord(reconciledRecord);

  const settlement: "COMMITTED" | "RELEASED" | "HELD" = input.amountKopecks === 0 ? (state === "SUCCEEDED" ? "COMMITTED" : "RELEASED") : await input.store.settleReservation({
    actionPlanId: reconciledRecord.actionPlanId,
    executionRecordId: reconciledRecord.id,
    amountKopecks: input.amountKopecks,
    result: state,
    occurredAt: input.now,
  });
  await input.store.appendAuditEvent({
    id: randomUUID(),
    actionPlanId: input.record.actionPlanId,
    eventType: "UNCERTAIN_RECONCILED",
    actorType: "SYSTEM",
    occurredAt: input.now,
    payload: { executionRecordId: input.record.id, remoteState: state, settlement },
  });

  return { state, settlement, record: reconciledRecord };
}
