import type { ActionPlan, ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import {
  buildPromotionBudgetActionPlan,
  type BudgetAllocationInput,
  type BudgetOpportunity,
} from "./budget-optimizer.js";

export interface BudgetCutCandidate {
  listingId: UUID;
  currentSpendKopecks: MoneyKopecks;
  currentExpectedMarginKopecks: MoneyKopecks;
  minimumProtectedSpendKopecks: MoneyKopecks;
  confidence: "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA";
}

export interface BudgetReallocationInput extends BudgetAllocationInput {
  cutCandidates: readonly BudgetCutCandidate[];
  minimumConfidence?: "MEDIUM" | "HIGH";
}

export interface BudgetReallocationResult {
  cuts: Array<{
    listingId: UUID;
    reduceSpendKopecks: MoneyKopecks;
    currentRomI: number;
    reason: "NEGATIVE_OR_LOW_EXPECTED_ROMI";
  }>;
  additions: BudgetAllocationInput["opportunities"];
  releasedBudgetKopecks: MoneyKopecks;
  allocation: ReturnType<typeof buildPromotionBudgetActionPlan>;
  plan?: ActionPlan;
}

function confidenceRank(value: BudgetCutCandidate["confidence"]): number {
  return { INSUFFICIENT_DATA: 0, LOW: 1, MEDIUM: 2, HIGH: 3 }[value];
}

function positiveMoney(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

/**
 * Reallocation is deliberately two-sided:
 * 1. identify spend that can be safely released from weak listings;
 * 2. redirect only the released amount plus explicitly available budget to positive marginal opportunities.
 *
 * It never recommends cutting spend when evidence is insufficient.
 */
export function buildBudgetReallocationActionPlan(
  input: BudgetReallocationInput,
): BudgetReallocationResult {
  const minimumConfidence = input.minimumConfidence ?? "MEDIUM";

  const cuts = input.cutCandidates
    .filter((candidate) => confidenceRank(candidate.confidence) >= confidenceRank(minimumConfidence))
    .filter((candidate) => positiveMoney(candidate.currentSpendKopecks))
    .filter((candidate) => candidate.currentExpectedMarginKopecks >= 0)
    .map((candidate) => {
      const protectedSpend = Math.min(
        candidate.currentSpendKopecks,
        Math.max(0, candidate.minimumProtectedSpendKopecks),
      );
      const reducible = candidate.currentSpendKopecks - protectedSpend;
      const currentRomI =
        candidate.currentSpendKopecks === 0
          ? 0
          : candidate.currentExpectedMarginKopecks / candidate.currentSpendKopecks - 1;
      return { candidate, reducible, currentRomI };
    })
    .filter(({ reducible, currentRomI }) => reducible > 0 && currentRomI <= 0)
    .sort((a, b) => a.currentRomI - b.currentRomI);

  const cutPayload = cuts.map(({ candidate, reducible, currentRomI }) => ({
    listingId: candidate.listingId,
    reduceSpendKopecks: reducible,
    currentRomI,
    reason: "NEGATIVE_OR_LOW_EXPECTED_ROMI" as const,
  }));

  const releasedBudgetKopecks = cutPayload.reduce(
    (sum, item) => sum + item.reduceSpendKopecks,
    0,
  );

  const allocation = buildPromotionBudgetActionPlan({
    ...input,
    availableAdditionalBudgetKopecks:
      input.availableAdditionalBudgetKopecks + releasedBudgetKopecks,
  });

  if (!allocation.plan && cutPayload.length === 0) {
    return {
      cuts: [],
      additions: [],
      releasedBudgetKopecks: 0,
      allocation,
    };
  }

  const plan: ActionPlan | undefined = allocation.plan
    ? {
        ...allocation.plan,
        actionType: "AVITO_REALLOCATE_PROMOTION_BUDGET",
        payload: {
          ...allocation.plan.payload,
          cuts: cutPayload,
          releasedBudgetKopecks,
          netNewBudgetKopecks: input.availableAdditionalBudgetKopecks,
        },
        preconditions: {
          ...allocation.plan.preconditions,
          requiresAtomicReconciliation: true,
          cutBeforeAdd: true,
          noSpendIncreaseWithoutVerifiedMutationContract: true,
        },
      }
    : undefined;

  return {
    cuts: cutPayload,
    additions: input.opportunities,
    releasedBudgetKopecks,
    allocation,
    plan,
  };
}
