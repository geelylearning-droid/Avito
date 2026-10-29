import type { ActionPlan } from "../../domain/model.js";
import type { Approval } from "../execution/types.js";

export function buildApprovalRequest(input: {
  plan: ActionPlan;
  approvedBy: string;
  approvedAt: string;
  expiresAt: string;
}): Approval {
  if (!input.plan.requiresApproval) throw new Error("Approval is not required by this action plan");
  if (!input.approvedBy.trim()) throw new Error("Approval actor is required");
  if (!input.plan.payloadHash.trim()) throw new Error("Action plan payload hash is required");
  const approvedAtMs = Date.parse(input.approvedAt);
  const expiresAtMs = Date.parse(input.expiresAt);
  const planExpiresAtMs = Date.parse(input.plan.expiresAt);
  const planCreatedAtMs = Date.parse(input.plan.createdAt);
  if (!Number.isFinite(approvedAtMs) || !Number.isFinite(expiresAtMs) || !Number.isFinite(planExpiresAtMs) || !Number.isFinite(planCreatedAtMs)) {
    throw new Error("Approval timestamps must be valid");
  }
  if(planExpiresAtMs<=planCreatedAtMs) throw new Error("Invalid action plan lifetime");
  if(approvedAtMs<planCreatedAtMs) throw new Error("Approval cannot predate action plan");
  if (expiresAtMs <= approvedAtMs) throw new Error("Approval must expire after approval time");
  if (approvedAtMs >= planExpiresAtMs) throw new Error("Cannot approve an expired action plan");
  if (expiresAtMs > planExpiresAtMs) throw new Error("Approval cannot outlive action plan");
  if (input.plan.maxCommitmentKopecks !== undefined &&
      (!Number.isSafeInteger(input.plan.maxCommitmentKopecks) || input.plan.maxCommitmentKopecks < 0)) {
    throw new Error("Invalid action plan financial commitment");
  }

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
