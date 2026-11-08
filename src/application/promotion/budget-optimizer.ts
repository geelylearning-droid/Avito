import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";
import type { PromotionPattern } from "../experiments/pattern-knowledge.js";
import type { CausalDoseResponseCurve, CausalDoseSegment } from "../experiments/promotion-dose-response.js";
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
  validatedPatterns?: readonly PromotionPattern[];
}

export interface RankedBudgetOpportunity extends BudgetOpportunity {
  expectedAdditionalDeals: number;
  expectedAdditionalMarginKopecks: MoneyKopecks;
  marginalMarginPerRuble: number;
  marginalRomI: number;
  confidenceAdjustedMarginalRomI: number;
  appliedPatternId?: UUID;
  patternAdjustedExpectedAdditionalMarginKopecks?: MoneyKopecks;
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
  // Historical spend/impressions and funnel rates are observational. They may form a hypothesis,
  // but must never authorize the next advertising ruble without causal response evidence.
  if (!hasCausalResponseEvidence(opportunity, input.createdAt)) return false;
  if (confidenceRank[opportunity.confidence] < confidenceRank[minimumConfidence]) return false;
  if (!positiveSafeMoney(opportunity.proposedAdditionalSpendKopecks)) return false;
  if (opportunity.expectedAdditionalImpressions <= 0) return false;
  return [
    opportunity.expectedViewRate,
    opportunity.expectedContactRate,
    opportunity.expectedQualifiedRate,
    opportunity.expectedViewingRate,
    opportunity.expectedReservationRate,
    opportunity.expectedDealRate,
  ].every(boundedRate) && positiveSafeMoney(opportunity.economicValuePerDealKopecks);
}

function latestValidatedPattern(input: BudgetAllocationInput, opportunity: BudgetOpportunity): PromotionPattern | undefined {
  if (!opportunity.patternKey) return undefined;
  const now = input.createdAt;
  return (input.validatedPatterns ?? [])
    .filter((pattern) =>
      pattern.status === "VALIDATED" &&
      pattern.confidence === "HIGH" &&
      pattern.causalEligible === true &&
      pattern.staleAfter !== undefined &&
      now < pattern.staleAfter &&
      pattern.effect > -1 &&
      pattern.effect <= 2 &&
      pattern.statement.length > 0 &&
      pattern.id.length > 0 &&
      pattern.sample.treatment >= 30 &&
      pattern.sample.control >= 30 &&
      (pattern as PromotionPattern & { scopeKey?: string }).scopeKey === opportunity.patternKey,
    )
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt))[0];
}

function responseAdjustedImpressions(opportunity: BudgetOpportunity, spendKopecks = opportunity.proposedAdditionalSpendKopecks, inputNow?: ISODateTime): number {
  const dose = opportunity.causalDoseResponseCurve;
  if (dose && inputNow !== undefined && hasCausalResponseEvidence(opportunity,inputNow)) {
    let remainingSpend = spendKopecks;
    let cursorSpend = opportunity.currentSpendKopecks;
    let impressions = 0;
    for (const segment of dose.segments) {
      if (remainingSpend <= 0) break;
      if (cursorSpend < segment.fromSpendKopecks) cursorSpend = segment.fromSpendKopecks;
      if (cursorSpend >= segment.toSpendKopecks) continue;
      const usableSpend = Math.min(remainingSpend, segment.toSpendKopecks - cursorSpend);
      if (usableSpend <= 0) continue;
      impressions += segment.impressionsPerRuble * (usableSpend / 100);
      remainingSpend -= usableSpend;
      cursorSpend += usableSpend;
    }
    if (remainingSpend === 0) return impressions;
    return 0;
  }
  return 0;
}

function rankOpportunity(input: BudgetAllocationInput, opportunity: BudgetOpportunity): RankedBudgetOpportunity | undefined {
  const expectedAdditionalImpressions = responseAdjustedImpressions(opportunity,opportunity.proposedAdditionalSpendKopecks,input.createdAt);
  const expectedAdditionalDeals =
    expectedAdditionalImpressions *
    opportunity.expectedViewRate *
    opportunity.expectedContactRate *
    opportunity.expectedQualifiedRate *
    opportunity.expectedViewingRate *
    opportunity.expectedReservationRate *
    opportunity.expectedDealRate;

  const baseExpectedAdditionalMarginKopecks =
    Math.round(expectedAdditionalDeals * opportunity.economicValuePerDealKopecks);
  const pattern = latestValidatedPattern(input, opportunity);
  const patternAdjustedExpectedAdditionalMarginKopecks = pattern
    ? Math.round(baseExpectedAdditionalMarginKopecks * (1 + pattern.effect))
    : baseExpectedAdditionalMarginKopecks;
  const expectedAdditionalMarginKopecks = patternAdjustedExpectedAdditionalMarginKopecks;

  if (expectedAdditionalMarginKopecks <= opportunity.proposedAdditionalSpendKopecks) return undefined;

  const marginalMarginPerRuble =
    expectedAdditionalMarginKopecks / opportunity.proposedAdditionalSpendKopecks;

  return {
    ...opportunity,
    expectedAdditionalImpressions,
    expectedAdditionalDeals,
    expectedAdditionalMarginKopecks,
    marginalMarginPerRuble,
    marginalRomI: marginalMarginPerRuble - 1,
    confidenceAdjustedMarginalRomI: confidenceAdjustedMarginalRomi(marginalMarginPerRuble - 1, opportunity.confidence),
    status: "ELIGIBLE",
    appliedPatternId: pattern?.id,
    patternAdjustedExpectedAdditionalMarginKopecks: pattern ? patternAdjustedExpectedAdditionalMarginKopecks : undefined,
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
  const dose = opportunity.causalDoseResponseCurve;
  const doseUsable = dose !== undefined && hasCausalResponseEvidence(opportunity,inputNow);
  const responseSegments = doseUsable ? dose.segments : undefined;
  const fullSpend = opportunity.proposedAdditionalSpendKopecks;
  const effectiveMarginPerImpression = opportunity.expectedAdditionalImpressions > 0
    ? opportunity.expectedAdditionalMarginKopecks / opportunity.expectedAdditionalImpressions
    : 0;

  if (responseSegments) {
    const tranches: Array<{listingId:UUID;additionalSpendKopecks:number;expectedAdditionalMarginKopecks:number;marginalRomI:number;confidenceAdjustedMarginalRomI:number}> = [];
    let cursorSpend = opportunity.currentSpendKopecks;
    let remaining = fullSpend;
    for (const segment of responseSegments) {
      if (remaining <= 0) break;
      if (cursorSpend < segment.fromSpendKopecks) cursorSpend = segment.fromSpendKopecks;
      if (cursorSpend >= segment.toSpendKopecks) continue;
      const amount = Math.min(remaining, segment.toSpendKopecks - cursorSpend);
      if (amount <= 0) continue;
      const impressions = segment.impressionsPerRuble * (amount / 100);
      const causalSegment = doseUsable ? segment as CausalDoseSegment : undefined;
      const margin = causalSegment
        ? Math.round(causalSegment.incrementalMarginKopecks * (amount / causalSegment.incrementalSpendKopecks))
        : Math.round(impressions * effectiveMarginPerImpression);
      if (margin > amount) {
        const marginalMarginPerRuble = margin / amount;
        tranches.push({
          listingId: opportunity.listingId,
          additionalSpendKopecks: amount,
          expectedAdditionalMarginKopecks: margin,
          marginalRomI: marginalMarginPerRuble - 1,
          confidenceAdjustedMarginalRomI: confidenceAdjustedMarginalRomi(marginalMarginPerRuble - 1, opportunity.confidence),
        });
      }
      remaining -= amount;
      cursorSpend += amount;
    }
    if (remaining === 0 && tranches.length > 0) return tranches;
  }

  // A causally eligible opportunity must be fully covered by its causal response segments.
  // Never fall back to observational expected margin when the causal curve cannot price the tranche.
  if (!doseUsable) return [];
  if (opportunity.expectedAdditionalMarginKopecks <= 0) return [];
  return [{
    listingId: opportunity.listingId,
    additionalSpendKopecks: fullSpend,
    expectedAdditionalMarginKopecks: opportunity.expectedAdditionalMarginKopecks,
    marginalRomI: opportunity.marginalRomI,
    confidenceAdjustedMarginalRomI: opportunity.confidenceAdjustedMarginalRomI,
  }];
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
    allocationPolicy: "MARGINAL_EXPECTED_MARGIN_PER_RUBLE",
    allocationGranularity: "CAUSAL_RESPONSE_SEGMENT",
    allocations,
    rankedCandidates: ranked.map((item) => ({
      listingId: item.listingId,
      currentSpendKopecks: item.currentSpendKopecks,
      proposedAdditionalSpendKopecks: item.proposedAdditionalSpendKopecks,
      expectedAdditionalDeals: item.expectedAdditionalDeals,
      expectedAdditionalMarginKopecks: item.expectedAdditionalMarginKopecks,
      marginalMarginPerRuble: item.marginalMarginPerRuble,
      marginalRomI: item.marginalRomI,
      confidenceAdjustedMarginalRomI: item.confidenceAdjustedMarginalRomI,
      confidence: item.confidence,
      patternKey: item.patternKey,
      appliedPatternId: item.appliedPatternId,
      patternAdjustedExpectedAdditionalMarginKopecks: item.patternAdjustedExpectedAdditionalMarginKopecks,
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
