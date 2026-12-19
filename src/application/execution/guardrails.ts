import { createHash } from "node:crypto";
import type { ExecutionContext, ExecutionPolicy } from "./types.js";

function stableJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "number" && !Number.isFinite(value)) return JSON.stringify(String(value));
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + stableJson(item)).join(",") + "}";
  }
  return JSON.stringify(value);
}

/** Hashes the exact mutation payload using the canonical serialization shared by execution persistence. */
export function computeActionPayloadHash(payload: Record<string, unknown>): string {
  return createHash("sha256").update(stableJson(payload)).digest("hex");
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
  const nowMs = Date.parse(context.now);
  const planExpiryMs = Date.parse(context.plan.expiresAt);
  const validMoney = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
  const allowedLevels=policy.allowedAutonomyLevels;
  const validAllowedLevels=Array.isArray(allowedLevels)&&allowedLevels.length>0&&
    allowedLevels.every((level)=>level==="L2"||level==="L3")&&new Set(allowedLevels).size===allowedLevels.length;
  const validApprovalRequirement=typeof policy.requireApprovalForFinancialActions==="boolean";
  const validExecutionEnabled=typeof policy.executionEnabled==="boolean";

  if (!Number.isFinite(nowMs)) reasons.push("invalid_execution_timestamp");
  if (!Number.isFinite(planExpiryMs)) reasons.push("invalid_action_plan_expiry");
  const planCreatedMs=Date.parse(context.plan.createdAt);
  if(!Number.isFinite(planCreatedMs)) reasons.push("invalid_action_plan_created_at");
  if(Number.isFinite(planCreatedMs)&&Number.isFinite(planExpiryMs)&&planExpiryMs<=planCreatedMs) reasons.push("invalid_action_plan_lifetime");
  if(Number.isFinite(planCreatedMs)&&Number.isFinite(nowMs)&&planCreatedMs>nowMs) reasons.push("action_plan_not_yet_valid");
  if(!context.plan.id.trim()) reasons.push("missing_action_plan_id");
  if(!context.plan.payloadHash.trim()) reasons.push("missing_payload_hash");
  else if (context.plan.requiresApproval &&
      computeActionPayloadHash(context.plan.payload) !== context.plan.payloadHash.toLowerCase()) {
    reasons.push("action_payload_hash_mismatch");
  }

  if (!validMoney(commitment)) reasons.push("invalid_action_commitment");
  if (!validMoney(context.committedTodayKopecks)) reasons.push("invalid_committed_today");
  if (!validMoney(policy.perActionFinancialCapKopecks)) reasons.push("invalid_per_action_cap");
  if (!validMoney(policy.dailyFinancialCapKopecks)) reasons.push("invalid_daily_cap");
  if (commitment > 0 && context.plan.actionType === "AVITO_REALLOCATE_PROMOTION_BUDGET" &&
      (policy.monthlyFinancialCapKopecks === undefined || !validMoney(policy.monthlyFinancialCapKopecks))) {
    reasons.push("invalid_monthly_cap");
  }

  if(!validExecutionEnabled) reasons.push("invalid_execution_enabled_policy");
  if (policy.executionEnabled!==true) reasons.push("execution_disabled");
  if(!validApprovalRequirement) reasons.push("invalid_financial_approval_policy");
  if(!validAllowedLevels) reasons.push("invalid_allowed_autonomy_levels");
  if (context.preflightStatus !== "READY") reasons.push("preflight_not_ready");
  if (!validAllowedLevels||!allowedLevels.includes(context.autonomyLevel as "L2" | "L3")) {
    reasons.push("autonomy_level_not_allowed");
  }
  if (Number.isFinite(nowMs) && Number.isFinite(planExpiryMs) && planExpiryMs <= nowMs) reasons.push("action_plan_expired");
  if (!context.plan.idempotencyKey) reasons.push("missing_idempotency_key");

  if (validMoney(commitment) && validMoney(policy.perActionFinancialCapKopecks) &&
      commitment > policy.perActionFinancialCapKopecks) reasons.push("per_action_cap_exceeded");
  if (validMoney(commitment) && validMoney(context.committedTodayKopecks) &&
      validMoney(policy.dailyFinancialCapKopecks) &&
      context.committedTodayKopecks + commitment > policy.dailyFinancialCapKopecks) {
    reasons.push("daily_cap_exceeded");
  }

  const financial = commitment > 0;
  const approvalRequired =
    context.plan.requiresApproval ||
    (financial && policy.requireApprovalForFinancialActions===true);

  if (approvalRequired) {
    if (!context.approval) {
      reasons.push("approval_missing");
    } else {
      if(!context.approval.id.trim()) reasons.push("missing_approval_id");
      if(!context.approval.approvedBy.trim()) reasons.push("missing_approval_actor");
      const authorizedActors=policy.authorizedApprovalActors;
      if(!authorizedActors) reasons.push("approval_actor_policy_missing");
      if(authorizedActors){
        const normalizedActors=authorizedActors.map((actor)=>actor.trim()).filter(Boolean);
        if(normalizedActors.length===0) reasons.push("approval_actor_policy_empty");
        else if(new Set(normalizedActors).size!==normalizedActors.length) reasons.push("approval_actor_policy_duplicate");
        else if(!normalizedActors.includes(context.approval.approvedBy.trim())) reasons.push("approval_actor_not_authorized");
      }
      if (context.approval.actionPlanId !== context.plan.id) reasons.push("approval_plan_mismatch");
      if (context.approval.payloadHash !== context.plan.payloadHash) reasons.push("approval_payload_mismatch");
      const approvedAtMs = Date.parse(context.approval.approvedAt);
      const approvalExpiryMs = Date.parse(context.approval.expiresAt);
      if (!Number.isFinite(approvedAtMs)) reasons.push("invalid_approval_timestamp");
      if (!Number.isFinite(approvalExpiryMs)) reasons.push("invalid_approval_expiry");
      if(Number.isFinite(approvedAtMs)&&Number.isFinite(approvalExpiryMs)&&approvalExpiryMs<=approvedAtMs) reasons.push("invalid_approval_lifetime");
      if(Number.isFinite(approvalExpiryMs)&&Number.isFinite(planExpiryMs)&&approvalExpiryMs>planExpiryMs) reasons.push("approval_outlives_action_plan");
      if (Number.isFinite(nowMs) && Number.isFinite(approvedAtMs) && approvedAtMs > nowMs) reasons.push("approval_not_yet_valid");
      if (Number.isFinite(nowMs) && Number.isFinite(approvalExpiryMs) && approvalExpiryMs <= nowMs) reasons.push("approval_expired");
      if (context.approval.maxCommitmentKopecks !== undefined &&
          !validMoney(context.approval.maxCommitmentKopecks)) reasons.push("invalid_approval_financial_cap");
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
