import type { ActionPlan } from "../../domain/model.js";
import type { Approval } from "../execution/types.js";

export function buildApprovalRequest(input: {
  plan: ActionPlan;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string;
}): Approval {
  if (!input.plan.requiresApproval) throw new Error("Approval is not required by this action plan");
  if (input.expiresAt <= input.approvedAt) throw new Error("Approval must expire after approval time");

  return {
    id: crypto.randomUUID(),
    actionPlanId: input.plan.id,
    approvedBy: input.approvedBy,
    approvedAt: input.approvedAt,
    expiresAt: input.expiresAt,
    payloadHash: input.plan.payloadHash,
    maxCommitmentKopecks: input.plan.maxCommitmentKopecks,
  };
}
