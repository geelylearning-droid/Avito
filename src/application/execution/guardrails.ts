import type { ExecutionContext, ExecutionPolicy } from "./types.js";

export interface ExecutionGate {
  allowed: boolean;
  reasons: string[];
}

export function evaluateExecutionGate(
  context: ExecutionContext,
  policy: ExecutionPolicy,
): ExecutionGate {
  const reasons: string[] = [];
  const commitment = context.plan.maxCommitmentKopecks ?? 0;
  const nowMs = Date.parse(context.now);
  const planExpiryMs = Date.parse(context.plan.expiresAt);

  if (!Number.isFinite(nowMs)) reasons.push("invalid_execution_timestamp");
  if (!Number.isFinite(planExpiryMs)) reasons.push("invalid_action_plan_expiry");

  if (!policy.executionEnabled) reasons.push("execution_disabled");
  if (context.preflightStatus !== "READY") reasons.push("preflight_not_ready");
  if (!policy.allowedAutonomyLevels.includes(context.autonomyLevel as "L2" | "L3")) {
    reasons.push("autonomy_level_not_allowed");
  }
  if (Number.isFinite(nowMs) && Number.isFinite(planExpiryMs) && planExpiryMs <= nowMs) reasons.push("action_plan_expired");
  if (!context.plan.idempotencyKey) reasons.push("missing_idempotency_key");

  if (commitment > policy.perActionFinancialCapKopecks) reasons.push("per_action_cap_exceeded");
  if (context.committedTodayKopecks + commitment > policy.dailyFinancialCapKopecks) {
    reasons.push("daily_cap_exceeded");
  }

  const financial = commitment > 0;
  const approvalRequired =
    context.plan.requiresApproval ||
    (financial && policy.requireApprovalForFinancialActions);

  if (approvalRequired) {
    if (!context.approval) {
      reasons.push("approval_missing");
    } else {
      if (context.approval.actionPlanId !== context.plan.id) reasons.push("approval_plan_mismatch");
      if (context.approval.payloadHash !== context.plan.payloadHash) reasons.push("approval_payload_mismatch");
      const approvedAtMs = Date.parse(context.approval.approvedAt);
      const approvalExpiryMs = Date.parse(context.approval.expiresAt);
      if (!Number.isFinite(approvedAtMs)) reasons.push("invalid_approval_timestamp");
      if (!Number.isFinite(approvalExpiryMs)) reasons.push("invalid_approval_expiry");
      if (Number.isFinite(nowMs) && Number.isFinite(approvedAtMs) && approvedAtMs > nowMs) reasons.push("approval_not_yet_valid");
      if (Number.isFinite(nowMs) && Number.isFinite(approvalExpiryMs) && approvalExpiryMs <= nowMs) reasons.push("approval_expired");
      if (commitment > 0 && context.approval.maxCommitmentKopecks === undefined) {
        reasons.push("approval_financial_cap_missing");
      } else if (
        commitment > 0 &&
        commitment > context.approval.maxCommitmentKopecks!
      ) {
        reasons.push("approval_financial_cap_exceeded");
      }
    }
  }

  return { allowed: reasons.length === 0, reasons };
}
