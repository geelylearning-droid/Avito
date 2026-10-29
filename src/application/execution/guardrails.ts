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

  if (!policy.executionEnabled) reasons.push("execution_disabled");
  if (context.preflightStatus !== "READY") reasons.push("preflight_not_ready");
  if (!policy.allowedAutonomyLevels.includes(context.autonomyLevel as "L2" | "L3")) {
    reasons.push("autonomy_level_not_allowed");
  }
  if (Date.parse(context.plan.expiresAt) <= Date.parse(context.now)) reasons.push("action_plan_expired");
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
      if (Date.parse(context.approval.expiresAt) <= Date.parse(context.now)) reasons.push("approval_expired");
      if (commitment > 0 && context.approval.maxCommitmentKopecks === undefined) {
        reasons.push("approval_financial_cap_missing");
      } else if (
        commitment > 0 &&
        commitment > context.approval.maxCommitmentKopecks!
      ) {
        reasons.push("approval_financial_cap_exceeded");
      }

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

  if (!policy.executionEnabled) reasons.push("execution_disabled");
  if (context.preflightStatus !== "READY") reasons.push("preflight_not_ready");
  if (!policy.allowedAutonomyLevels.includes(context.autonomyLevel as "L2" | "L3")) {
    reasons.push("autonomy_level_not_allowed");
  }
  if (Date.parse(context.plan.expiresAt) <= Date.parse(context.now)) reasons.push("action_plan_expired");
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
      if (Date.parse(context.approval.expiresAt) <= Date.parse(context.now)) reasons.push("approval_expired");
      if (
        commitment > 0 &&
        (context.approval.maxCommitmentKopecks === undefined ||
          commitment > context.approval.maxCommitmentKopecks)
      ) reasons.push("approval_financial_cap_exceeded");
    }
  }

  return { allowed: reasons.length === 0, reasons };
}
