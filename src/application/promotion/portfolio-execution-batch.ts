import { createHash } from "node:crypto";
import type { ActionPlan, UUID } from "../../domain/model.js";

export interface PromotionListingExecutionState {
  listingId: UUID;
  itemId: number;
  actionTypeId: number;
  currentMode: "manual" | "auto" | "removed";
  currentBidKopecks?: number;
  currentLimitKopecks?: number;
}

export interface PromotionChildMutation {
  id: string;
  listingId: UUID;
  itemId: number;
  phase: "CUT" | "ADD";
  operation: "SET_MANUAL";
  actionTypeID: number;
  bidPenny: number;
  limitPenny: number;
  financialDeltaKopecks: number;
}

export interface PromotionExecutionBatch {
  parentActionPlanId: UUID;
  children: PromotionChildMutation[];
  cutCount: number;
  addCount: number;
  maximumAdditionalCommitmentKopecks: number;
  executionOrder: "CUT_BEFORE_ADD";
  reconciliationRule: "ALL_CHILDREN_EXACT_STATE";
  executable: false;
  blockers: string[];
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => JSON.stringify(k) + ":" + stableJson(v)).join(",") + "}";
  return JSON.stringify(value);
}
const hash = (value: unknown) => createHash("sha256").update(stableJson(value)).digest("hex");
const positiveInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const nonnegativeInt = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;

export function decomposePromotionPortfolioPlan(input: {
  plan: ActionPlan;
  states: readonly PromotionListingExecutionState[];
}): PromotionExecutionBatch {
  const blockers: string[] = [];
  if (input.plan.actionType !== "AVITO_REALLOCATE_PROMOTION_BUDGET") blockers.push("unsupported_parent_action");
  if (input.plan.preconditions.platformMutationContract !== "VERIFIED") blockers.push("platform_mutation_contract_unverified");
  if (input.plan.preconditions.requiresAtomicReconciliation !== true) blockers.push("atomic_reconciliation_not_required_by_parent");

  const states = new Map(input.states.map((state) => [state.listingId, state]));
  if (states.size !== input.states.length) blockers.push("duplicate_listing_state");

  const cuts = Array.isArray(input.plan.payload.cuts) ? input.plan.payload.cuts as Array<Record<string, unknown>> : [];
  const allocations = Array.isArray(input.plan.payload.allocations) ? input.plan.payload.allocations as Array<Record<string, unknown>> : [];
  const children: PromotionChildMutation[] = [];

  const addChild = (listingId: unknown, delta: unknown, phase: "CUT" | "ADD") => {
    if (typeof listingId !== "string" || !positiveInt(delta)) {
      blockers.push("invalid_" + phase.toLowerCase() + "_entry");
      return;
    }
    const state = states.get(listingId);
    if (!state || !positiveInt(state.itemId) || !positiveInt(state.actionTypeId)) {
      blockers.push("missing_or_invalid_live_state:" + listingId);
      return;
    }
    if (state.currentMode !== "manual" || !nonnegativeInt(state.currentLimitKopecks) || !nonnegativeInt(state.currentBidKopecks)) {
      blockers.push("manual_current_state_required:" + listingId);
      return;
    }
    const signedDelta = phase === "CUT" ? -delta : delta;
    const targetLimit = state.currentLimitKopecks + signedDelta;
    if (targetLimit < 0) {
      blockers.push("cut_exceeds_current_limit:" + listingId);
      return;
    }
    children.push({
      id: hash([input.plan.id, listingId, phase, delta]),
      listingId,
      itemId: state.itemId,
      phase,
      operation: "SET_MANUAL",
      actionTypeID: state.actionTypeId,
      bidPenny: state.currentBidKopecks,
      limitPenny: targetLimit,
      financialDeltaKopecks: signedDelta,
    });
  };

  for (const cut of cuts) addChild(cut.listingId, cut.reduceSpendKopecks, "CUT");
  for (const allocation of allocations) addChild(allocation.listingId, allocation.additionalSpendKopecks, "ADD");

  const keys = new Set<string>();
  for (const child of children) {
    const key = child.phase + ":" + child.listingId;
    if (keys.has(key)) blockers.push("duplicate_child_mutation:" + key);
    keys.add(key);
  }

  const additional = children.filter((child) => child.phase === "ADD")
    .reduce((sum, child) => sum + child.financialDeltaKopecks, 0);
  if (input.plan.maxCommitmentKopecks !== undefined && additional > input.plan.maxCommitmentKopecks) {
    blockers.push("child_commitment_exceeds_parent_cap");
  }

  children.sort((a, b) => a.phase === b.phase ? a.listingId.localeCompare(b.listingId) : a.phase === "CUT" ? -1 : 1);
  return {
    parentActionPlanId: input.plan.id,
    children,
    cutCount: children.filter((child) => child.phase === "CUT").length,
    addCount: children.filter((child) => child.phase === "ADD").length,
    maximumAdditionalCommitmentKopecks: additional,
    executionOrder: "CUT_BEFORE_ADD",
    reconciliationRule: "ALL_CHILDREN_EXACT_STATE",
    executable: false,
    blockers,
  };
}
