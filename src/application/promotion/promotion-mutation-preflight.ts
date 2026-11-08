export type PromotionTargetMode = "manual" | "auto" | "removed";

export interface PromotionPreflightState {
  itemId: string;
  currentMode: PromotionTargetMode | "unknown";
  actionTypeId?: number;
  currentBidKopecks?: number;
  currentLimitKopecks?: number;
  currentBudgetKopecks?: number;
  currentBudgetType?: string;
  minBidKopecks?: number;
  maxBidKopecks?: number;
  minLimitKopecks?: number;
  maxLimitKopecks?: number;
  minBudgetKopecks?: number;
  maxBudgetKopecks?: number;
  observedAt: string;
}

export interface PromotionMutationIntent {
  itemId: string;
  targetMode: PromotionTargetMode;
  targetActionTypeId?: number;
  targetBidKopecks?: number;
  targetLimitKopecks?: number;
  targetBudgetKopecks?: number;
  targetBudgetType?: string;
}

export interface PromotionMutationPreflight {
  ready: boolean;
  blockers: string[];
  warnings: string[];
}

function validMoney(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function validPositiveItemId(value: string): boolean {
  const n = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(n) && n > 0;
}

export function preflightPromotionMutation(
  state: PromotionPreflightState,
  intent: PromotionMutationIntent,
  now: string,
): PromotionMutationPreflight {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const nowMs = Date.parse(now);
  const observedMs = Date.parse(state.observedAt);

  if (!validPositiveItemId(state.itemId)) blockers.push("invalid_current_item_id");
  if (!validPositiveItemId(intent.itemId)) blockers.push("invalid_target_item_id");
  if (state.itemId !== intent.itemId) blockers.push("item_id_mismatch");
  if (state.currentMode === "unknown") blockers.push("current_promotion_state_unknown");
  if (intent.targetActionTypeId !== undefined &&
      (!Number.isSafeInteger(state.actionTypeId) || state.actionTypeId !== intent.targetActionTypeId)) {
    blockers.push("cpx_action_type_mismatch");
  }
  if (!Number.isFinite(observedMs)) blockers.push("invalid_observation_timestamp");
  if (!Number.isFinite(nowMs)) blockers.push("invalid_current_timestamp");
  if (Number.isFinite(nowMs) && Number.isFinite(observedMs) && observedMs > nowMs) {
    blockers.push("promotion_state_observed_in_future");
  }

  if (intent.targetMode === "manual") {
    if (!validMoney(intent.targetBidKopecks)) blockers.push("manual_bid_missing_or_invalid");
    if (validMoney(intent.targetBidKopecks) && validMoney(state.minBidKopecks) &&
        intent.targetBidKopecks < state.minBidKopecks) blockers.push("manual_bid_below_platform_minimum");
    if (validMoney(intent.targetBidKopecks) && validMoney(state.maxBidKopecks) &&
        intent.targetBidKopecks > state.maxBidKopecks) blockers.push("manual_bid_above_platform_maximum");
  }

  if (intent.targetMode === "auto") {
    if (!validMoney(intent.targetBudgetKopecks)) blockers.push("auto_budget_missing_or_invalid");
    if (validMoney(intent.targetBudgetKopecks) && validMoney(state.minBudgetKopecks) &&
        intent.targetBudgetKopecks < state.minBudgetKopecks) blockers.push("auto_budget_below_platform_minimum");
    if (validMoney(intent.targetBudgetKopecks) && validMoney(state.maxBudgetKopecks) &&
        intent.targetBudgetKopecks > state.maxBudgetKopecks) blockers.push("auto_budget_above_platform_maximum");
    if (!["1d", "7d", "30d"].includes(String(intent.targetBudgetType))) blockers.push("auto_budget_period_invalid");
  }

  if (intent.targetLimitKopecks !== undefined && !validMoney(intent.targetLimitKopecks)) {
    blockers.push("target_limit_invalid");
  }
  if (validMoney(intent.targetLimitKopecks) && validMoney(state.minLimitKopecks) &&
      intent.targetLimitKopecks < state.minLimitKopecks) blockers.push("target_limit_below_platform_minimum");
  if (validMoney(intent.targetLimitKopecks) && validMoney(state.maxLimitKopecks) &&
      intent.targetLimitKopecks > state.maxLimitKopecks) blockers.push("target_limit_above_platform_maximum");

  const sameBid = intent.targetBidKopecks === state.currentBidKopecks;
  const sameLimit = intent.targetLimitKopecks === undefined ||
    intent.targetLimitKopecks === state.currentLimitKopecks;
  const sameBudget = intent.targetBudgetKopecks === state.currentBudgetKopecks &&
    intent.targetBudgetType === state.currentBudgetType;
  if (intent.targetMode === state.currentMode &&
      (intent.targetMode === "manual" ? sameBid && sameLimit :
       intent.targetMode === "auto" ? sameBudget :
       intent.targetMode === "removed")) {
    blockers.push("promotion_mutation_is_noop");
  }

  if (state.currentMode !== "unknown" && Number.isFinite(nowMs) && Number.isFinite(observedMs)) {
    const ageMs = nowMs - observedMs;
    if (ageMs > 15 * 60 * 1000) blockers.push("promotion_state_observation_is_stale");
  }

  return { ready: blockers.length === 0, blockers, warnings };
}
