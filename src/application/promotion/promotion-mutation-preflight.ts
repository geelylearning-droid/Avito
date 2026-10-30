export type PromotionTargetMode = "manual" | "auto" | "removed";

export interface PromotionPreflightState {
  itemId: string;
  currentMode: PromotionTargetMode | "unknown";
  currentBidKopecks?: number;
  currentLimitKopecks?: number;
  minBidKopecks?: number;
  maxBidKopecks?: number;
  minLimitKopecks?: number;
  maxLimitKopecks?: number;
  observedAt: string;
}

export interface PromotionMutationIntent {
  itemId: string;
  targetMode: PromotionTargetMode;
  targetBidKopecks?: number;
  targetLimitKopecks?: number;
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

  if (intent.targetLimitKopecks !== undefined && !validMoney(intent.targetLimitKopecks)) {
    blockers.push("target_limit_invalid");
  }
  if (validMoney(intent.targetLimitKopecks) && validMoney(state.minLimitKopecks) &&
      intent.targetLimitKopecks < state.minLimitKopecks) blockers.push("target_limit_below_platform_minimum");
  if (validMoney(intent.targetLimitKopecks) && validMoney(state.maxLimitKopecks) &&
      intent.targetLimitKopecks > state.maxLimitKopecks) blockers.push("target_limit_above_platform_maximum");

  const sameBid = intent.targetBidKopecks === state.currentBidKopecks;
  const sameLimit = intent.targetLimitKopecks === state.currentLimitKopecks;
  if (intent.targetMode === state.currentMode && (intent.targetMode !== "manual" || sameBid) && sameLimit) {
    blockers.push("promotion_mutation_is_noop");
  }

  if (state.currentMode !== "unknown" && Number.isFinite(nowMs) && Number.isFinite(observedMs)) {
    const ageMs = nowMs - observedMs;
    if (ageMs > 15 * 60 * 1000) warnings.push("promotion_state_observation_is_stale");
  }

  return { ready: blockers.length === 0, blockers, warnings };
}
