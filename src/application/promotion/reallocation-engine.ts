import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import type { CausalDoseResponseCurve } from "../experiments/promotion-dose-response.js";
import { buildPromotionBudgetActionPlan, type BudgetAllocationInput } from "./budget-optimizer.js";

export interface BudgetCutCandidate {
  listingId: UUID;
  currentSpendKopecks: MoneyKopecks;
  /** Retained for reconciliation only; average cohort margin cannot authorize a cut. */
  currentExpectedMarginKopecks: MoneyKopecks;
  minimumProtectedSpendKopecks: MoneyKopecks;
  confidence: "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA";
  patternKey?: string;
  causalDoseResponseCurve?: CausalDoseResponseCurve;
}

export interface BudgetReallocationInput extends BudgetAllocationInput {
  cutCandidates: readonly BudgetCutCandidate[];
  minimumConfidence?: "MEDIUM" | "HIGH";
}

export interface BudgetReallocationAddition {
  listingId: UUID;
  additionalSpendKopecks: MoneyKopecks;
  expectedAdditionalMarginKopecks: MoneyKopecks;
  marginalRomI: number;
  confidenceAdjustedMarginalRomI: number;
}

export interface BudgetReallocationResult {
  cuts: Array<{ listingId: UUID; reduceSpendKopecks: MoneyKopecks; marginalRomI: number; reason: "NON_POSITIVE_CAUSAL_MARGINAL_ROMI" }>;
  additions: BudgetReallocationAddition[];
  releasedBudgetKopecks: MoneyKopecks;
  allocation: ReturnType<typeof buildPromotionBudgetActionPlan>;
  plan?: ActionPlan;
}

/**
 * Read the optimizer's funded allocation rows without silently dropping malformed
 * entries. A partial result would under-report the actual proposed budget movement.
 */
export function extractFundedBudgetAdditions(payload: unknown): BudgetReallocationAddition[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid promotion allocation payload");
  }
  const rows = (payload as Record<string, unknown>).allocations;
  if (!Array.isArray(rows)) throw new Error("Promotion allocation payload is missing allocations");

  return rows.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Invalid funded allocation row at index ${index}`);
    }
    const value = row as Record<string, unknown>;
    if (typeof value.listingId !== "string" || value.listingId.trim().length === 0 ||
        !positiveMoney(value.additionalSpendKopecks as number) ||
        !positiveMoney(value.expectedAdditionalMarginKopecks as number) ||
        typeof value.marginalRomI !== "number" || !Number.isFinite(value.marginalRomI) || value.marginalRomI <= 0 ||
        typeof value.confidenceAdjustedMarginalRomI !== "number" || !Number.isFinite(value.confidenceAdjustedMarginalRomI)) {
      throw new Error(`Invalid funded allocation economics at index ${index}`);
    }
    return {
      listingId: value.listingId,
      additionalSpendKopecks: value.additionalSpendKopecks as number,
      expectedAdditionalMarginKopecks: value.expectedAdditionalMarginKopecks as number,
      marginalRomI: value.marginalRomI,
      confidenceAdjustedMarginalRomI: value.confidenceAdjustedMarginalRomI,
    };
  });
}

function confidenceRank(value: BudgetCutCandidate["confidence"]): number {
  return { INSUFFICIENT_DATA: 0, LOW: 1, MEDIUM: 2, HIGH: 3 }[value];
}

function positiveMoney(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function validatedMarginalCutSegment(candidate: BudgetCutCandidate, now: ISODateTime) {
  const curve = candidate.causalDoseResponseCurve;
  if (curve?.status !== "VALIDATED" || curve.causalEligible !== true ||
      !candidate.patternKey || curve.scopeKey !== candidate.patternKey ||
      !curve.validatedAt || !curve.staleAfter) return undefined;
  const nowMs = Date.parse(now), validatedMs = Date.parse(curve.validatedAt), staleMs = Date.parse(curve.staleAfter);
  if (!Number.isFinite(nowMs) || !Number.isFinite(validatedMs) || !Number.isFinite(staleMs) ||
      validatedMs > nowMs || nowMs >= staleMs || validatedMs >= staleMs) return undefined;
  const segment = curve.segments.at(-1);
  if (!segment ||
      !Number.isSafeInteger(segment.fromSpendKopecks) ||
      !Number.isSafeInteger(segment.toSpendKopecks) ||
      !Number.isSafeInteger(segment.incrementalSpendKopecks) ||
      segment.toSpendKopecks !== candidate.currentSpendKopecks ||
      segment.incrementalSpendKopecks !== segment.toSpendKopecks - segment.fromSpendKopecks ||
      segment.incrementalSpendKopecks <= 0 ||
      !Number.isSafeInteger(segment.incrementalMarginKopecks) ||
      typeof segment.incrementalMarginUpperBoundKopecks !== "number" ||
      !Number.isSafeInteger(segment.incrementalMarginUpperBoundKopecks)) return undefined;
  return segment;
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
  if (!Number.isSafeInteger(input.availableAdditionalBudgetKopecks) || input.availableAdditionalBudgetKopecks < 0) {
    throw new Error("Invalid available additional budget");
  }
  const seenListingIds = new Set<UUID>();
  for (const candidate of input.cutCandidates) {
    if (seenListingIds.has(candidate.listingId)) {
      throw new Error(`Duplicate budget cut candidate for listing ${candidate.listingId}`);
    }
    seenListingIds.add(candidate.listingId);
    if (!positiveMoney(candidate.currentSpendKopecks) || !Number.isSafeInteger(candidate.currentExpectedMarginKopecks) ||
        !Number.isSafeInteger(candidate.minimumProtectedSpendKopecks) || candidate.minimumProtectedSpendKopecks < 0 ||
        !Object.prototype.hasOwnProperty.call({ INSUFFICIENT_DATA: 0, LOW: 1, MEDIUM: 2, HIGH: 3 }, candidate.confidence)) {
      throw new Error(`Invalid budget cut candidate for listing ${candidate.listingId}`);
    }
  }
  const cuts = input.cutCandidates
    .filter((candidate) => confidenceRank(candidate.confidence) >= confidenceRank(minimumConfidence))
    .filter((candidate) => positiveMoney(candidate.currentSpendKopecks))
    .map((candidate) => {
      const segment = validatedMarginalCutSegment(candidate, input.createdAt);
      const protectedSpend = Math.min(candidate.currentSpendKopecks, Math.max(0, candidate.minimumProtectedSpendKopecks));
      const reducible = segment
        ? Math.min(segment.incrementalSpendKopecks, candidate.currentSpendKopecks - protectedSpend)
        : 0;
      // Cut decisions use only the highest validated causal dose increment.
      // Average cohort ROMI is deliberately not used as a marginal-return proxy.
      const marginalRomI = segment
        ? segment.incrementalMarginUpperBoundKopecks! / segment.incrementalSpendKopecks - 1
        : Number.POSITIVE_INFINITY;
      return { candidate, reducible, marginalRomI };
    })
    .filter(({ reducible, marginalRomI }) => reducible > 0 && marginalRomI <= 0)
    .sort((a, b) => a.marginalRomI - b.marginalRomI);

  const cutPayload = cuts.map(({ candidate, reducible, marginalRomI }) => ({
    listingId: candidate.listingId,
    reduceSpendKopecks: reducible,
    marginalRomI,
    reason: "NON_POSITIVE_CAUSAL_MARGINAL_ROMI" as const,
  }));
  const releasedBudgetKopecks = cutPayload.reduce((sum, item) => {
    const next = sum + item.reduceSpendKopecks;
    if (!Number.isSafeInteger(next)) throw new Error("Released promotion budget exceeds safe monetary range");
    return next;
  }, 0);
  const availableBudgetKopecks = input.availableAdditionalBudgetKopecks + releasedBudgetKopecks;
  if (!Number.isSafeInteger(availableBudgetKopecks)) {
    throw new Error("Total reallocation budget exceeds safe monetary range");
  }

  const allocation = buildPromotionBudgetActionPlan({
    ...input,
    availableAdditionalBudgetKopecks: availableBudgetKopecks,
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

  const additions: BudgetReallocationAddition[] = allocation.plan
    ? extractFundedBudgetAdditions(allocation.plan.payload)
    : [];

  return {
    cuts: cutPayload,
    additions,
    releasedBudgetKopecks,
    allocation,
    plan,
  };
}
