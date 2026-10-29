import type { ActionPlan, ExecutionRecord, ISODateTime, UUID } from "../../domain/model.js";

export interface Approval {
  id: UUID;
  actionPlanId: UUID;
  approvedBy: string;
  approvedAt: ISODateTime;
  expiresAt: ISODateTime;
  payloadHash: string;
  maxCommitmentKopecks?: number;
}

export interface ExecutionPolicy {
  executionEnabled: boolean;
  allowedAutonomyLevels: Array<"L2" | "L3">;
  dailyFinancialCapKopecks: number;
  perActionFinancialCapKopecks: number;
  requireApprovalForFinancialActions: boolean;
}

export interface ExecutionContext {
  plan: ActionPlan;
  approval?: Approval;
  preflightStatus: "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED";
  autonomyLevel: "L0" | "L1" | "L2" | "L3";
  committedTodayKopecks: number;
  now: ISODateTime;
}

export interface MutationExecutor {
  execute(plan: ActionPlan): Promise<ExecutionRecord>;
  reconcile(plan: ActionPlan, previous: ExecutionRecord): Promise<ExecutionRecord>;
}
