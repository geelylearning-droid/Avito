import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";

export async function settleExecutionReservation(input: {
  store: ExecutionStore;
  actionPlanId: string;
  record: ExecutionRecord;
  amountKopecks: number;
}): Promise<"COMMITTED" | "RELEASED" | "HELD"> {
  if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks <= 0) {
    throw new Error("Settlement amount must be a positive integer");
  }
  return input.store.settleReservation({
    actionPlanId: input.actionPlanId,
    executionRecordId: input.record.id,
    amountKopecks: input.amountKopecks,
    result: input.record.result === "IN_PROGRESS" ? "UNCERTAIN" : input.record.result,
    occurredAt: input.record.completedAt ?? input.record.startedAt,
  });
}
