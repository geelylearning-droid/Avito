import { randomUUID } from "node:crypto";
import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { buildBudgetReallocationActionPlan, type BudgetCutCandidate, type BudgetReallocationResult } from "./reallocation-engine.js";
import type { BudgetOpportunity } from "./budget-optimizer.js";
import type { PromotionPattern } from "../experiments/pattern-knowledge.js";
import type { CausalDoseResponseCurve } from "../experiments/promotion-dose-response.js";
import { buildEconomicSnapshot } from "../analytics/economic-snapshot.js";
import { buildShadowOpportunityRanking, type ShadowBudgetOpportunity } from "./shadow-opportunity-ranking.js";

export interface PromotionPortfolioPolicy {
  incrementalSpendPerListingKopecks: number;
  availableAdditionalBudgetKopecks: number;
  minimumProtectedSpendKopecks: number;
  minimumConfidence?: "MEDIUM" | "HIGH";
}

export interface PromotionPortfolioResult extends BudgetReallocationResult {
  decisionId: UUID;
  funnels: FunnelSnapshot[];
  evaluatedAt: string;
  shadowOpportunities: ShadowBudgetOpportunity[];
}

function rate(n: number | undefined, d: number | undefined): number | undefined {
  if (n === undefined || d === undefined || d <= 0) return undefined;
  const value = n / d;
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
}

function confidence(funnel: FunnelSnapshot, marginKopecks?: number): "HIGH" | "MEDIUM" | "LOW" | "INSUFFICIENT_DATA" {
  const deals = funnel.deals ?? 0;
  const contacts = funnel.contacts ?? 0;
  if (deals >= 10 && contacts >= 30) return "HIGH";
  if (deals >= 3 && contacts >= 15) return "MEDIUM";
  if (funnel.spendKopecks !== undefined && funnel.spendKopecks > 0 && marginKopecks !== undefined && contacts >= 30) return "MEDIUM";
  if (contacts > 0) return "LOW";
  return "INSUFFICIENT_DATA";
}

function observedMarginPerDeal(funnel: FunnelSnapshot, marginKopecks?: number): number | undefined {
  if (marginKopecks === undefined || funnel.deals === undefined || funnel.deals <= 0) return undefined;
  const value = Math.floor(marginKopecks / funnel.deals);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function buildOpportunity(funnel: FunnelSnapshot, marginKopecks: number | undefined, policy: PromotionPortfolioPolicy, patternKey?: string, causalDoseResponseCurves?: readonly CausalDoseResponseCurve[]): BudgetOpportunity {
  const spend = funnel.spendKopecks ?? 0;
  const additionalSpend = policy.incrementalSpendPerListingKopecks;
  const impressionsPerKopeck = spend > 0 && funnel.impressions !== undefined ? funnel.impressions / spend : undefined;
  const expectedAdditionalImpressions = impressionsPerKopeck !== undefined
    ? Math.floor(impressionsPerKopeck * additionalSpend)
    : 0;
  const valuePerDeal = observedMarginPerDeal(funnel, marginKopecks);
  const viewRate = rate(funnel.views, funnel.impressions);
  const contactRate = rate(funnel.contacts, funnel.views);
  const qualifiedRate = rate(funnel.qualifiedLeads, funnel.contacts);
  const viewingRate = rate(funnel.viewings, funnel.qualifiedLeads);
  const reservationRate = rate(funnel.reservations, funnel.viewings);
  const dealRate = rate(funnel.deals, funnel.reservations);

  return {
    listingId: funnel.listingId,
    currentSpendKopecks: Number.isSafeInteger(spend) && spend >= 0 ? spend : 0,
    proposedAdditionalSpendKopecks: additionalSpend,
    expectedAdditionalImpressions,
    expectedViewRate: viewRate ?? 0,
    expectedContactRate: contactRate ?? 0,
    expectedQualifiedRate: qualifiedRate ?? 0,
    expectedViewingRate: viewingRate ?? 0,
    expectedReservationRate: reservationRate ?? 0,
    expectedDealRate: dealRate ?? 0,
    economicValuePerDealKopecks: valuePerDeal ?? 0,
    confidence: confidence(funnel, marginKopecks),

    status: valuePerDeal && expectedAdditionalImpressions > 0 ? "ELIGIBLE" : "INSUFFICIENT_DATA",
    ...(patternKey ? { patternKey } : {}),
    ...(patternKey ? (() => { const curve = causalDoseResponseCurves?.find((candidate) => candidate.scopeKey === patternKey && candidate.status === "VALIDATED" && candidate.causalEligible === true); return curve ? { causalDoseResponseCurve: curve } : {}; })() : {}),
  };
}

function buildCutCandidate(
  funnel: FunnelSnapshot,
  marginKopecks: number | undefined,
  policy: PromotionPortfolioPolicy,
  patternKey: string | undefined,
  causalDoseResponseCurves: readonly CausalDoseResponseCurve[] | undefined,
): BudgetCutCandidate {
  const causalDoseResponseCurve = patternKey
    ? causalDoseResponseCurves?.find((curve) =>
      curve.scopeKey === patternKey && curve.status === "VALIDATED" && curve.causalEligible === true)
    : undefined;
  return {
    listingId: funnel.listingId,
    currentSpendKopecks: funnel.spendKopecks ?? 0,
    currentExpectedMarginKopecks: marginKopecks ?? 0,
    minimumProtectedSpendKopecks: policy.minimumProtectedSpendKopecks,
    confidence: confidence(funnel, marginKopecks),
    ...(patternKey ? { patternKey } : {}),
    ...(causalDoseResponseCurve ? { causalDoseResponseCurve } : {}),
  };
}

export function buildDailyPromotionPortfolio(
  input: {
    windows: readonly PlatformMetricWindow[];
    leads: readonly LeadEvent[];
    dealFinancialOutcomes?: readonly DealFinancialOutcome[];
    activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
    crmFinancialsCompleteThrough?: string;
    crmLeadsCompleteThrough?: string;
    listingIds: readonly UUID[];
    policy: PromotionPortfolioPolicy;
    validatedPatterns?: readonly PromotionPattern[];
    causalDoseResponseCurves?: readonly CausalDoseResponseCurve[];
    patternKeyByListing?: (listingId: UUID) => string | undefined;
    now: string;
  },
): PromotionPortfolioResult {
  if (!Number.isSafeInteger(input.policy.incrementalSpendPerListingKopecks) || input.policy.incrementalSpendPerListingKopecks <= 0) {
    throw new Error("incrementalSpendPerListingKopecks must be a positive safe integer");
  }
  if (!Number.isSafeInteger(input.policy.availableAdditionalBudgetKopecks) || input.policy.availableAdditionalBudgetKopecks < 0) {
    throw new Error("availableAdditionalBudgetKopecks must be a non-negative safe integer");
  }
  if (!Number.isSafeInteger(input.policy.minimumProtectedSpendKopecks) || input.policy.minimumProtectedSpendKopecks < 0) {
    throw new Error("minimumProtectedSpendKopecks must be a non-negative safe integer");
  }

  const economicSnapshot = buildEconomicSnapshot({
    listingIds: input.listingIds, windows: input.windows, leads: input.leads,
    dealFinancialOutcomes: input.dealFinancialOutcomes ?? [],
    activeListingIdsByProperty: input.activeListingIdsByProperty,
    crmFinancialsCompleteThrough: input.crmFinancialsCompleteThrough,
    crmLeadsCompleteThrough: input.crmLeadsCompleteThrough,
    now: input.now,
  });
  const funnels = input.listingIds.map((listingId) => economicSnapshot.listings.get(listingId)!.funnel);
  const marginFor = (listingId: UUID) => economicSnapshot.listings.get(listingId)?.unitEconomics.marginKopecks;
  const cohortFinancialEvidenceComplete = (listingId: UUID): boolean => {
    const snapshot = economicSnapshot.listings.get(listingId);
    return snapshot !== undefined
      && (snapshot.financialEvidence === "DIRECT_ONLY" || snapshot.financialEvidence === "MATURED_ZERO_DEALS")
      && snapshot.unitEconomics.status === "FULL_ROMI";
  };
  const opportunities = funnels.map((funnel) => {
    const economics = economicSnapshot.listings.get(funnel.listingId)?.unitEconomics;
    if (economics?.status !== "FULL_ROMI") return buildOpportunity(funnel, undefined, input.policy, input.patternKeyByListing?.(funnel.listingId), input.causalDoseResponseCurves);
    return buildOpportunity(funnel, marginFor(funnel.listingId), input.policy, input.patternKeyByListing?.(funnel.listingId), input.causalDoseResponseCurves);
  });
  const cuts = funnels.map((funnel) =>
    buildCutCandidate(
      funnel,
      marginFor(funnel.listingId),
      input.policy,
      input.patternKeyByListing?.(funnel.listingId),
      input.causalDoseResponseCurves,
    ),
  ).filter((candidate) =>
    cohortFinancialEvidenceComplete(candidate.listingId) &&
    candidate.causalDoseResponseCurve !== undefined,
  );
  const decisionId = randomUUID();

  const allocation = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: input.policy.availableAdditionalBudgetKopecks,
    opportunities,
    cutCandidates: cuts,
    decisionId,
    createdAt: input.now,
    expiresAt: new Date(Date.parse(input.now) + 24 * 60 * 60 * 1000).toISOString(),
    minimumConfidence: input.policy.minimumConfidence,
    requiresApproval: true,
    validatedPatterns: input.validatedPatterns,
  });

  const shadowOpportunities=buildShadowOpportunityRanking({opportunities,createdAt:input.now,validatedPatterns:input.validatedPatterns});
  return { ...allocation, decisionId, funnels, evaluatedAt: input.now, shadowOpportunities };
}
