import type { ActionPlan, ExecutionRecord, ISODateTime, UUID } from "../../domain/model.js";
import type { Approval } from "../../application/execution/types.js";

export interface FinancialLedgerEntry {
  id: UUID;
  actionPlanId: UUID;
  executionRecordId?: UUID;
  entryType: "RESERVED" | "COMMITTED" | "RELEASED" | "REFUNDED";
  amountKopecks: number;
  occurredAt: ISODateTime;
  note?: string;
}

export interface ExecutionAuditEvent {
  id: UUID;
  actionPlanId?: UUID;
  eventType: string;
  actorType: "AI" | "HUMAN" | "SYSTEM";
  occurredAt: ISODateTime;
  payload: Record<string, unknown>;
}

export interface PendingExecutionSettlement {
  record: ExecutionRecord;
  amountKopecks: number;
}

export interface ExecutionStore {
  saveActionPlan(plan: ActionPlan): Promise<void>;
  saveApproval(approval: Approval): Promise<void>;
  saveExecutionRecord(record: ExecutionRecord): Promise<void>;
  findExecutionRecord(actionPlanId: UUID): Promise<ExecutionRecord | null>;
  findActionPlan?(actionPlanId: UUID): Promise<ActionPlan | null>;
  listRecoverableExecutions?(staleBefore: ISODateTime, limit?: number): Promise<ExecutionRecord[]>;
  listPendingExecutionSettlements?(limit?: number): Promise<PendingExecutionSettlement[]>;
  claimRecovery?(executionRecordId: UUID, claimedAt: ISODateTime, staleBefore: ISODateTime): Promise<boolean>;
  activeReservationKopecks?(actionPlanId: UUID): Promise<number>;
  claimExecution(actionPlanId: UUID, claimedAt: ISODateTime, staleBefore?: ISODateTime): Promise<boolean>;
  appendFinancialEntry(entry: FinancialLedgerEntry): Promise<void>;
  appendAuditEvent(event: ExecutionAuditEvent): Promise<void>;
  listAuditEvents?(eventTypes: readonly string[], limit?: number): Promise<ExecutionAuditEvent[]>;
  committedTodayKopecks(dayStart: ISODateTime, dayEnd: ISODateTime): Promise<number>;
  reserveBudget(input: {
    actionPlanId: UUID;
    amountKopecks: number;
    dayKey: string;
    dayEnd: ISODateTime;
    dailyCapKopecks: number;
    monthKey?: ISODateTime;
    monthEnd?: ISODateTime;
    monthlyCapKopecks?: number;
    occurredAt: ISODateTime;
  }): Promise<{ reserved: boolean; reservedTotalKopecks: number }>;
  settleReservation(input: {
    actionPlanId: UUID;
    executionRecordId: UUID;
    amountKopecks: number;
    result: "SUCCEEDED" | "FAILED" | "UNCERTAIN" | "CANCELLED";
    occurredAt: ISODateTime;
  }): Promise<"COMMITTED" | "RELEASED" | "HELD">;
}
