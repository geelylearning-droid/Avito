import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import type { CausalDoseResponseCurve } from "../experiments/promotion-dose-response.js";
import { confidenceAdjustedMarginalRomi } from "../budget/economic-score.js";

export type BudgetOpportunityStatus = "INSUFFICIENT_DATA" | "NO_POSITIVE_MARGIN" | "ELIGIBLE";

export interface BudgetOpportunity {
  listingId: UUID;
  currentSpendKopecks: MoneyKopecks;
  proposedAdditionalSpendKopecks: MoneyKopecks;
  expectedAdditionalImpressions: number;
  expectedViewRate: number;
  expectedContactRate: number;
  expectedQualifiedRate: number;
  expectedViewingRate: number;
  expectedReservationRate: number;
  expectedDealRate: number;
  economicValuePerDealKopecks: MoneyKopecks;
  confidence: "LOW" | "MEDIUM" | "HIGH" | "INSUFFICIENT_DATA";
  status: BudgetOpportunityStatus;
  patternKey?: string;
  /** Randomized cohort-level dose curve; applied only to an exact matching scope. */
  causalDoseResponseCurve?: CausalDoseResponseCurve;
}

export interface BudgetAllocationInput {
  availableAdditionalBudgetKopecks: MoneyKopecks;
  opportunities: readonly BudgetOpportunity[];
  decisionId: UUID;
  createdAt: ISODateTime;
  expiresAt: ISODateTime;
  minimumConfidence?: "MEDIUM" | "HIGH";
  requiresApproval?: boolean;
}

export interface RankedBudgetOpportunity extends BudgetOpportunity {
  expectedAdditionalDeals: number;
  eligibleAdditionalSpendKopecks: MoneyKopecks;
  expectedAdditionalMarginKopecks: MoneyKopecks;
  marginalMarginPerRuble: number;
  marginalRomI: number;
  confidenceAdjustedMarginalRomI: number;
  economicBasis: "VALIDATED_CAUSAL_DOSE_INCREMENTAL_CONTRIBUTION_MARGIN";
}

export interface BudgetAllocationResult {
  ranked: RankedBudgetOpportunity[];
  allocatedAdditionalBudgetKopecks: MoneyKopecks;
  unallocatedBudgetKopecks: MoneyKopecks;
  plan?: ActionPlan;
}

function boundedRate(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function positiveSafeMoney(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

function stableJson(value: unknown): string {
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => JSON.stringify(key) + ":" + stableJson(item))
      .join(",") + "}";
  }
  return JSON.stringify(value);
}

function hash(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function hasCausalResponseEvidence(opportunity: BudgetOpportunity, inputNow: ISODateTime): boolean {
  const dose = opportunity.causalDoseResponseCurve;
  if (dose?.status !== "VALIDATED" || dose.causalEligible !== true || dose.scopeKey === undefined || dose.scopeKey !== opportunity.patternKey) return false;
  if (dose.validatedAt === undefined || dose.staleAfter === undefined) return false;
  const nowMs=Date.parse(inputNow),validatedMs=Date.parse(dose.validatedAt),staleMs=Date.parse(dose.staleAfter);
  return Number.isFinite(nowMs) && Number.isFinite(validatedMs) && Number.isFinite(staleMs) &&
    validatedMs <= nowMs && nowMs < staleMs && validatedMs < staleMs;
}

function isEligible(input: BudgetAllocationInput, opportunity: BudgetOpportunity): boolean {
  const minimumConfidence = input.minimumConfidence ?? "MEDIUM";
  const confidenceRank = { INSUFFICIENT_DATA: 0, LOW: 1, MEDIUM: 2, HIGH: 3 } as const;
  if (opportunity.confidence === "INSUFFICIENT_DATA") return false;
  // Observational funnel rates and historical ROMI are diagnostics only. Paid-spend
  // eligibility is derived exclusively from a fresh, exact-scope causal dose curve.
  if (!hasCausalResponseEvidence(opportunity, input.createdAt)) return false;
  if (confidenceRank[opportunity.confidence] < confidenceRank[minimumConfidence]) return false;
  return positiveSafeMoney(opportunity.proposedAdditionalSpendKopecks);
}

interface CausalSpendTranche {
  listingId: UUID;
  additionalSpendKopecks: number;
  expectedAdditionalImpressions: number;
  expectedAdditionalMarginKopecks: number;
  conservativeMarginLowerBoundKopecks: number;
}

function buildCausalSpendTranches(opportunity: BudgetOpportunity, inputNow: ISODateTime): CausalSpendTranche[] {
  if (!hasCausalResponseEvidence(opportunity, inputNow)) return [];
  const dose = opportunity.causalDoseResponseCurve!;
  const segments = [...dose.segments].sort((a, b) => a.fromSpendKopecks - b.fromSpendKopecks);
  let previousTo = Number.NEGATIVE_INFINITY;
  for (const segment of segments) {
    if (!Number.isSafeInteger(segment.fromSpendKopecks) ||
        !Number.isSafeInteger(segment.toSpendKopecks) ||
        !Number.isSafeInteger(segment.incrementalSpendKopecks) ||
        segment.fromSpendKopecks < 0 ||
        segment.toSpendKopecks <= segment.fromSpendKopecks ||
        segment.incrementalSpendKopecks !== segment.toSpendKopecks - segment.fromSpendKopecks ||
        segment.incrementalSpendKopecks <= 0 ||
        segment.fromSpendKopecks < previousTo ||
        !Number.isSafeInteger(segment.incrementalMarginKopecks) ||
        typeof segment.incrementalMarginLowerBoundKopecks !== "number" ||
        !Number.isSafeInteger(segment.incrementalMarginLowerBoundKopecks) ||
        typeof segment.incrementalMarginUpperBoundKopecks !== "number" ||
        !Number.isSafeInteger(segment.incrementalMarginUpperBoundKopecks) ||
        segment.incrementalMarginLowerBoundKopecks > segment.incrementalMarginUpperBoundKopecks ||
        typeof segment.impressionsLowerBound !== "number" || !Number.isFinite(segment.impressionsLowerBound) ||
        segment.impressionsLowerBound <= 0 ||
        !Number.isFinite(segment.incrementalImpressions) ||
        segment.incrementalImpressions < 0) return [];
    previousTo = segment.toSpendKopecks;
  }

  let cursorSpend = opportunity.currentSpendKopecks;
  let remainingSpend = opportunity.proposedAdditionalSpendKopecks;
  const tranches: CausalSpendTranche[] = [];
  for (const segment of segments) {
    if (remainingSpend <= 0) break;
    if (cursorSpend >= segment.toSpendKopecks) continue;
    // A gap in the validated curve means the requested spend is not fully priced.
    if (cursorSpend < segment.fromSpendKopecks) return [];
    const amount = Math.min(remainingSpend, segment.toSpendKopecks - cursorSpend);
    if (amount <= 0) continue;
    const margin = Math.round(segment.incrementalMarginKopecks * amount / segment.incrementalSpendKopecks);
    const conservativeMargin = Math.floor(segment.incrementalMarginLowerBoundKopecks! * amount / segment.incrementalSpendKopecks);
    const impressions = segment.incrementalImpressions * amount / segment.incrementalSpendKopecks;
    // Budget is allocated only through the first contiguous tranche whose
    // conservative lower bound of incremental margin exceeds incremental spend.
    // A later tier cannot be reached by skipping an unprofitable intermediate tier.
    if (conservativeMargin <= amount) break;
    tranches.push({
      listingId: opportunity.listingId,
      additionalSpendKopecks: amount,
      expectedAdditionalImpressions: impressions,
      expectedAdditionalMarginKopecks: conservativeMargin,
      conservativeMarginLowerBoundKopecks: conservativeMargin,
    });
    remainingSpend -= amount;
    cursorSpend += amount;
  }
  return tranches;
}

function rankOpportunity(input: BudgetAllocationInput, opportunity: BudgetOpportunity): RankedBudgetOpportunity | undefined {
  const tranches = buildCausalSpendTranches(opportunity, input.createdAt);
  const eligibleAdditionalSpendKopecks = tranches.reduce((sum, tranche) => sum + tranche.additionalSpendKopecks, 0);
  const expectedAdditionalMarginKopecks = tranches.reduce((sum, tranche) => sum + tranche.expectedAdditionalMarginKopecks, 0);
  const expectedAdditionalImpressions = tranches.reduce((sum, tranche) => sum + tranche.expectedAdditionalImpressions, 0);
  if (!positiveSafeMoney(eligibleAdditionalSpendKopecks) ||
      !positiveSafeMoney(expectedAdditionalMarginKopecks) ||
      expectedAdditionalMarginKopecks <= eligibleAdditionalSpendKopecks ||
      !Number.isSafeInteger(eligibleAdditionalSpendKopecks + expectedAdditionalMarginKopecks) ||
      !Number.isFinite(expectedAdditionalImpressions)) return undefined;

  // Funnel-derived deals remain an observational diagnostic; they do not price
  // the allocation. The same causal segment margin below is used for ranking
  // and for the final funded tranche.
  const observedFunnelRates = [
    opportunity.expectedViewRate,
    opportunity.expectedContactRate,
    opportunity.expectedQualifiedRate,
    opportunity.expectedViewingRate,
    opportunity.expectedReservationRate,
    opportunity.expectedDealRate,
  ];
  const expectedAdditionalDeals = observedFunnelRates.every(boundedRate)
    ? expectedAdditionalImpressions * observedFunnelRates.reduce((product, rate) => product * rate, 1)
    : 0;
  const marginalMarginPerRuble = expectedAdditionalMarginKopecks / eligibleAdditionalSpendKopecks;
  const marginalRomI = marginalMarginPerRuble - 1;
  return {
    ...opportunity,
    expectedAdditionalImpressions,
    expectedAdditionalDeals,
    eligibleAdditionalSpendKopecks,
    expectedAdditionalMarginKopecks,
    marginalMarginPerRuble,
    marginalRomI,
    confidenceAdjustedMarginalRomI: confidenceAdjustedMarginalRomi(marginalRomI, opportunity.confidence),
    economicBasis: "VALIDATED_CAUSAL_DOSE_INCREMENTAL_CONTRIBUTION_MARGIN",
    status: "ELIGIBLE",
  };
}

export function rankBudgetOpportunities(input: BudgetAllocationInput): RankedBudgetOpportunity[] {
  const seenListingIds = new Set<UUID>();
  for (const opportunity of input.opportunities) {
    if (!opportunity.listingId || seenListingIds.has(opportunity.listingId)) {
      throw new Error(`Duplicate or empty budget opportunity listingId: ${opportunity.listingId}`);
    }
    seenListingIds.add(opportunity.listingId);
  }
  return input.opportunities
    .filter((opportunity) => isEligible(input, opportunity))
    .map((opportunity) => rankOpportunity(input, opportunity))
    .filter((opportunity): opportunity is RankedBudgetOpportunity => opportunity !== undefined)
    .sort((a, b) => b.confidenceAdjustedMarginalRomI - a.confidenceAdjustedMarginalRomI || b.marginalRomI - a.marginalRomI);
}

function buildAllocationTranches(opportunity: RankedBudgetOpportunity, inputNow: ISODateTime): Array<{
  listingId: UUID;
  additionalSpendKopecks: number;
  expectedAdditionalMarginKopecks: number;
  marginalRomI: number;
  confidenceAdjustedMarginalRomI: number;
}> {
  return buildCausalSpendTranches(opportunity, inputNow).map((tranche) => {
    const marginalMarginPerRuble = tranche.expectedAdditionalMarginKopecks / tranche.additionalSpendKopecks;
    const marginalRomI = marginalMarginPerRuble - 1;
    return {
      listingId: tranche.listingId,
      additionalSpendKopecks: tranche.additionalSpendKopecks,
      expectedAdditionalMarginKopecks: tranche.expectedAdditionalMarginKopecks,
      marginalRomI,
      confidenceAdjustedMarginalRomI: confidenceAdjustedMarginalRomi(marginalRomI, opportunity.confidence),
    };
  });
}

export function buildPromotionBudgetActionPlan(input: BudgetAllocationInput): BudgetAllocationResult {
  if (!positiveSafeMoney(input.availableAdditionalBudgetKopecks)) {
    return { ranked: [], allocatedAdditionalBudgetKopecks: 0, unallocatedBudgetKopecks: 0 };
  }

  const ranked = rankBudgetOpportunities(input);
  const tranches = ranked
    .flatMap((opportunity) => buildAllocationTranches(opportunity, input.createdAt))
    .sort((a, b) => b.confidenceAdjustedMarginalRomI - a.confidenceAdjustedMarginalRomI || b.marginalRomI - a.marginalRomI);

  let remaining = input.availableAdditionalBudgetKopecks;
  const allocations = [];
  for (const tranche of tranches) {
    if (remaining <= 0) break;
    const amount = Math.min(remaining, tranche.additionalSpendKopecks);
    if (amount <= 0) continue;
    const expectedMargin = amount === tranche.additionalSpendKopecks
      ? tranche.expectedAdditionalMarginKopecks
      : Math.round(tranche.expectedAdditionalMarginKopecks * (amount / tranche.additionalSpendKopecks));
    allocations.push({
      listingId: tranche.listingId,
      additionalSpendKopecks: amount,
      marginalRomI: tranche.marginalRomI,
      confidenceAdjustedMarginalRomI: tranche.confidenceAdjustedMarginalRomI,
      expectedAdditionalMarginKopecks: expectedMargin,
    });
    remaining -= amount;
  }

  if (allocations.length === 0) {
    return {
      ranked,
      allocatedAdditionalBudgetKopecks: 0,
      unallocatedBudgetKopecks: input.availableAdditionalBudgetKopecks,
    };
  }

  const payload: Record<string, unknown> = {
    allocationPolicy: "VALIDATED_CAUSAL_INCREMENTAL_CONTRIBUTION_MARGIN_PER_RUBLE",
    allocationGranularity: "CAUSAL_RESPONSE_SEGMENT",
    allocations,
    rankedCandidates: ranked.map((item) => ({
      listingId: item.listingId,
      currentSpendKopecks: item.currentSpendKopecks,
      proposedAdditionalSpendKopecks: item.proposedAdditionalSpendKopecks,
      expectedAdditionalDeals: item.expectedAdditionalDeals,
      eligibleAdditionalSpendKopecks: item.eligibleAdditionalSpendKopecks,
      expectedAdditionalMarginKopecks: item.expectedAdditionalMarginKopecks,
      marginalMarginPerRuble: item.marginalMarginPerRuble,
      economicBasis: item.economicBasis,
      marginalRomI: item.marginalRomI,
      confidenceAdjustedMarginalRomI: item.confidenceAdjustedMarginalRomI,
      confidence: item.confidence,
      patternKey: item.patternKey,
      causalDoseResponseExperimentId: item.causalDoseResponseCurve?.experimentId,
      causalDoseResponseScopeKey: item.causalDoseResponseCurve?.scopeKey,
    })),
    budgetKopecks: input.availableAdditionalBudgetKopecks,
  };

  const allocated = allocations.reduce((sum, item) => sum + item.additionalSpendKopecks, 0);
  const plan: ActionPlan = {
    id: randomUUID(),
    decisionId: input.decisionId,
    actionType: "AVITO_REALLOCATE_PROMOTION_BUDGET",
    target: { scope: "listings" },
    payload,
    payloadHash: hash(payload),
    preconditions: {
      budgetOptimization: "POSITIVE_MARGINAL_MARGIN_ONLY",
      minimumConfidence: input.minimumConfidence ?? "MEDIUM",
      allocationCount: allocations.length,
      causalResponseEvidenceRequired: true,
      platformMutationContract: "UNVERIFIED",
      executionMustFailClosedUntilContractVerified: true,
    },
    maxCommitmentKopecks: allocated,
    idempotencyKey: hash(["AVITO_REALLOCATE_PROMOTION_BUDGET", input.decisionId, input.createdAt, allocations]),
    requiresApproval: input.requiresApproval ?? true,
    expiresAt: input.expiresAt,
    createdAt: input.createdAt,
  };

  return {
    ranked,
    allocatedAdditionalBudgetKopecks: allocated,
    unallocatedBudgetKopecks: input.availableAdditionalBudgetKopecks - allocated,
    plan,
  };
}
