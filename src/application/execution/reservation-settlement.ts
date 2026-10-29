import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";

export async function settleExecutionReservation(input: {
  store: ExecutionStore;
  actionPlanId: string;
  record: ExecutionRecord;
  amountKopecks: number;
}): Promise<"COMMITTED" | "RELEASED" | "HELD"> {
  if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks <= 0) throw new Error("Settlement amount must be a positive integer");

  if (input.record.result === "UNCERTAIN") {
    await input.store.appendAuditEvent({
      id: crypto.randomUUID(),
      actionPlanId: input.actionPlanId,
      eventType: "FINANCIAL_RESERVATION_HELD",
      actorType: "SYSTEM",
      occurredAt: input.record.completedAt ?? input.record.startedAt,
      payload: {
        executionRecordId: input.record.id,
        amountKopecks: input.amountKopecks,
        reason: "remote_state_uncertain",
      },
    });
    return "HELD";
  }

  const entryType = input.record.result === "SUCCEEDED" ? "COMMITTED" : "RELEASED";
  await input.store.appendFinancialEntry({
    id: crypto.randomUUID(),
    actionPlanId: input.actionPlanId,
    executionRecordId: input.record.id,
    entryType,
    amountKopecks: input.amountKopecks,
    occurredAt: input.record.completedAt ?? input.record.startedAt,
    note: entryType === "COMMITTED" ? "execution succeeded" : "execution failed or cancelled",
  });
  return entryType;
}
