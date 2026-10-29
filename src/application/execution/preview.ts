import type { ActionPlan } from "../../domain/model.js";

export interface ActionPreview {
  actionType: string;
  target: Record<string, string>;
  payload: Record<string, unknown>;
  payloadHash: string;
  maxCommitmentKopecks?: number;
  requiresApproval: boolean;
  expiresAt: string;
}

export function previewAction(plan: ActionPlan): ActionPreview {
  return {
    actionType: plan.actionType,
    target: { ...plan.target },
    payload: structuredClone(plan.payload),
    payloadHash: plan.payloadHash,
    ...(plan.maxCommitmentKopecks !== undefined
      ? { maxCommitmentKopecks: plan.maxCommitmentKopecks }
      : {}),
    requiresApproval: plan.requiresApproval,
    expiresAt: plan.expiresAt,
  };
}
