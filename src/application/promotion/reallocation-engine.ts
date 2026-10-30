import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import { buildPromotionBudgetActionPlan, type BudgetAllocationInput } from "./budget-optimizer.js";

export interface BudgetCutCandidate {
  listingId: UUID;
  currentSpendKopecks: MoneyKopecks;
  currentExpectedMarginKopecks: MoneyKopecks;
  minimumProtectedSpendKopecks: MoneyKopecks;
  confidence: "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA";
  /** True only when current margin is backed by direct financial attribution. */
  directFinancialEvidence?: boolean;
}

export interface BudgetReallocationInput extends BudgetAllocationInput {
  cutCandidates: readonly BudgetCutCandidate[];
  minimumConfidence?: "MEDIUM" | "HIGH";
}

export interface BudgetReallocationResult {
  cuts: Array<{ listingId: UUID; reduceSpendKopecks: MoneyKopecks; currentRomI: number; reason: "NEGATIVE_OR_LOW_EXPECTED_ROMI" }>;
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

function stableJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + stableJson(item)).join(",") + "}";
  }
  return JSON.stringify(value);
}

function hash(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

/**
 * Two-sided budget optimization: safely release weak spend, then redirect
 * released/new budget only to positive marginal opportunities.
 */
export function buildBudgetReallocationActionPlan(input: BudgetReallocationInput): BudgetReallocationResult {
  const minimumConfidence = input.minimumConfidence ?? "MEDIUM";
  const cuts = input.cutCandidates
    .filter((candidate) => candidate.directFinancialEvidence !== false)
    .filter((candidate) => confidenceRank(candidate.confidence) >= confidenceRank(minimumConfidence))
    .filter((candidate) => positiveMoney(candidate.currentSpendKopecks))
    .map((candidate) => {
      const protectedSpend = Math.min(candidate.currentSpendKopecks, Math.max(0, candidate.minimumProtectedSpendKopecks));
      const reducible = candidate.currentSpendKopecks - protectedSpend;
      const currentRomI = candidate.currentExpectedMarginKopecks / candidate.currentSpendKopecks - 1;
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
  const releasedBudgetKopecks = cutPayload.reduce((sum, item) => sum + item.reduceSpendKopecks, 0);

  const allocation = buildPromotionBudgetActionPlan({
    ...input,
    availableAdditionalBudgetKopecks: input.availableAdditionalBudgetKopecks + releasedBudgetKopecks,
  });

  if (!allocation.plan && cutPayload.length === 0) {
    return { cuts: [], additions: [], releasedBudgetKopecks: 0, allocation };
  }

  const finalPayload = {
    ...((allocation.plan?.payload ?? {}) as Record<string, unknown>),
    cuts: cutPayload,
    releasedBudgetKopecks,
    netNewBudgetKopecks: input.availableAdditionalBudgetKopecks,
  };

  const finalIdempotencySeed = [
    "AVITO_REALLOCATE_PROMOTION_BUDGET",
    input.decisionId,
    input.createdAt,
    cutPayload,
    allocation.plan?.idempotencyKey ?? null,
  ];

  const plan: ActionPlan = allocation.plan
    ? {
        ...allocation.plan,
        actionType: "AVITO_REALLOCATE_PROMOTION_BUDGET",
        payload: finalPayload,
        payloadHash: hash(finalPayload),
        idempotencyKey: hash(finalIdempotencySeed),
        preconditions: {
          ...allocation.plan.preconditions,
          requiresAtomicReconciliation: true,
          directFinancialEvidenceRequiredForCuts: true,
          cutBeforeAdd: true,
          noSpendIncreaseWithoutVerifiedMutationContract: true,
        },
      }
    : {
        id: randomUUID(),
        decisionId: input.decisionId,
        actionType: "AVITO_REALLOCATE_PROMOTION_BUDGET",
        target: { scope: "listings" },
        payload: finalPayload,
        payloadHash: hash(finalPayload),
        preconditions: {
          budgetOptimization: "CUT_WEAK_SPEND",
          directFinancialEvidenceRequiredForCuts: true,
          minimumConfidence,
          cutCount: cutPayload.length,
          platformMutationContract: "UNVERIFIED",
          executionMustFailClosedUntilContractVerified: true,
          requiresAtomicReconciliation: true,
          cutBeforeAdd: false,
          noSpendIncreaseWithoutVerifiedMutationContract: true,
        },
        maxCommitmentKopecks: 0,
        idempotencyKey: hash(finalIdempotencySeed),
        requiresApproval: input.requiresApproval ?? true,
        expiresAt: input.expiresAt,
        createdAt: input.createdAt,
      };

  return {
    cuts: cutPayload,
    additions: input.opportunities,
    releasedBudgetKopecks,
    allocation,
    plan,
  };
}
