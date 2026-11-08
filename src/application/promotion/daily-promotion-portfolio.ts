import { randomUUID } from "node:crypto";
import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { buildBudgetReallocationActionPlan, type BudgetCutCandidate, type BudgetReallocationResult } from "./reallocation-engine.js";
import type { BudgetOpportunity } from "./budget-optimizer.js";
import type { CausalDoseResponseCurve } from "../experiments/promotion-dose-response.js";
import { buildEconomicSnapshot } from "../analytics/economic-snapshot.js";
import { buildShadowOpportunityRanking, type ShadowBudgetOpportunity } from "./shadow-opportunity-ranking.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../../domain/financial-policy.js";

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


/**
 * Select each listing's latest contiguous, fully matured Avito measurement run.
 * This isolates financial attribution evidence from the separate, recent spend
 * window used to align a listing with a tested dose tier.
 */
export function selectMaturedPromotionEconomicWindows(
  windows: readonly PlatformMetricWindow[],
  now: string,
): PlatformMetricWindow[] {
  const nowMs=Date.parse(now);
  if(!Number.isFinite(nowMs)) return [];
  const cutoff=nowMs-LEAD_TO_DEAL_MATURATION_DAYS*86_400_000;
  const byListing=new Map<UUID,PlatformMetricWindow[]>();
  for(const window of windows){
    if(window.source!=="avito") continue;
    const list=byListing.get(window.listingId)??[];
    list.push(window);byListing.set(window.listingId,list);
  }
  const selected=new Map<UUID,{from:number;to:number}>();
  for(const [listingId,rows] of byListing){
    const ordered=[...rows].filter(w=>Number.isFinite(Date.parse(w.from))&&Number.isFinite(Date.parse(w.to))&&Date.parse(w.from)<Date.parse(w.to)&&Date.parse(w.to)<=cutoff)
      .sort((a,b)=>Date.parse(a.from)-Date.parse(b.from)||Date.parse(a.to)-Date.parse(b.to));
    let run:{from:number;to:number}|undefined;
    let best:{from:number;to:number}|undefined;
    for(const row of ordered){
      const from=Date.parse(row.from),to=Date.parse(row.to);
      if(!run||from!==run.to){if(run&&(!best||run.to>best.to))best=run;run={from,to};}
      else run.to=to;
    }
    if(run&&(!best||run.to>best.to))best=run;
    if(best)selected.set(listingId,best);
  }
  return windows.filter(window=>{
    const range=selected.get(window.listingId);
    return !!range&&Date.parse(window.from)>=range.from&&Date.parse(window.to)<=range.to;
  });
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


/**
 * Compare a listing's latest complete Avito spend window with the randomized
 * experiment's duration. Missing/overlapping/gapped spend evidence is not zero.
 * The current spend must land exactly on a tested arm level; no interpolation.
 */
export function resolveComparableTestedSpend(
  listingId: UUID,
  windows: readonly PlatformMetricWindow[],
  curve: CausalDoseResponseCurve | undefined,
  now: string,
): number | undefined {
  const measurement = curve?.measurementWindow;
  if (!measurement) return undefined;
  const experimentStart = Date.parse(measurement.startsAt);
  const experimentEnd = Date.parse(measurement.endsAt);
  const nowMs = Date.parse(now);
  const duration = experimentEnd - experimentStart;
  if (!Number.isFinite(experimentStart) || !Number.isFinite(experimentEnd) ||
      !Number.isFinite(nowMs) || duration <= 0 || experimentEnd <= experimentStart) return undefined;
  const listingWindows = windows.filter((w) => w.listingId === listingId && w.source === "avito");
  const valid = listingWindows.filter((w) => {
    const from = Date.parse(w.from), to = Date.parse(w.to);
    return Number.isFinite(from) && Number.isFinite(to) && from < to && to <= nowMs;
  }).sort((a,b) => Date.parse(a.to)-Date.parse(b.to));
  const latest = valid.at(-1);
  if (!latest || nowMs - Date.parse(latest.to) > 48 * 60 * 60 * 1000) return undefined;
  const targetEnd = Date.parse(latest.to);
  const targetStart = targetEnd - duration;
  const selected = valid.filter((w) => Date.parse(w.from) >= targetStart && Date.parse(w.to) <= targetEnd);
  if (!selected.length || Date.parse(selected[0]!.from) !== targetStart ||
      Date.parse(selected[selected.length-1]!.to) !== targetEnd) return undefined;
  let cursor = targetStart;
  let spend = 0;
  for (const window of selected) {
    const from = Date.parse(window.from), to = Date.parse(window.to);
    if (from !== cursor || !Number.isSafeInteger(window.spendKopecks) || window.spendKopecks! < 0) return undefined;
    spend += window.spendKopecks!;
    if (!Number.isSafeInteger(spend)) return undefined;
    cursor = to;
  }
  if (cursor !== targetEnd) return undefined;
  const testedLevels = Object.values(curve!.arms).map((arm) => Math.round(arm.meanSpendKopecks));
  return testedLevels.includes(spend) ? spend : undefined;
}

function matchingCurve(
  listingId: UUID,
  patternKey: string | undefined,
  curves: readonly CausalDoseResponseCurve[] | undefined,
  windows: readonly PlatformMetricWindow[],
  now: string,
): { curve: CausalDoseResponseCurve; currentSpend: number } | undefined {
  if (!patternKey) return undefined;
  const curve = curves?.find((candidate) =>
    candidate.scopeKey === patternKey && candidate.status === "VALIDATED" &&
    candidate.causalEligible === true && candidate.confidence === "HIGH");
  if (!curve) return undefined;
  const currentSpend = resolveComparableTestedSpend(listingId, windows, curve, now);
  return currentSpend === undefined ? undefined : { curve, currentSpend };
}

function buildOpportunity(funnel: FunnelSnapshot, marginKopecks: number | undefined, policy: PromotionPortfolioPolicy, patternKey?: string, causalDoseResponseCurves?: readonly CausalDoseResponseCurve[], matchedDose?: {curve:CausalDoseResponseCurve;currentSpend:number}): BudgetOpportunity {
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
    currentSpendKopecks: matchedDose?.currentSpend ?? 0,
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
    ...(matchedDose ? { causalDoseResponseCurve: matchedDose.curve } : {}),
  };
}

function buildCutCandidate(
  funnel: FunnelSnapshot,
  marginKopecks: number | undefined,
  policy: PromotionPortfolioPolicy,
  patternKey: string | undefined,
  causalDoseResponseCurves: readonly CausalDoseResponseCurve[] | undefined,
  windows: readonly PlatformMetricWindow[],
  now: string,
): BudgetCutCandidate {
  const matchedDose = matchingCurve(funnel.listingId, patternKey, causalDoseResponseCurves, windows, now);
  const causalDoseResponseCurve = matchedDose?.curve;
  return {
    listingId: funnel.listingId,
    currentSpendKopecks: matchedDose?.currentSpend ?? 0,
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
    currentSpendWindows?: readonly PlatformMetricWindow[];
    leads: readonly LeadEvent[];
    dealFinancialOutcomes?: readonly DealFinancialOutcome[];
    activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
    crmFinancialsCompleteThrough?: string;
    crmLeadsCompleteThrough?: string;
    listingIds: readonly UUID[];
    policy: PromotionPortfolioPolicy;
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
    const patternKey=input.patternKeyByListing?.(funnel.listingId);
    const matchedDose=matchingCurve(funnel.listingId,patternKey,input.causalDoseResponseCurves,input.currentSpendWindows??input.windows,input.now);
    if (economics?.status !== "FULL_ROMI") return buildOpportunity(funnel, undefined, input.policy, patternKey, input.causalDoseResponseCurves, matchedDose);
    return buildOpportunity(funnel, marginFor(funnel.listingId), input.policy, patternKey, input.causalDoseResponseCurves, matchedDose);
  });
  const cuts = funnels.map((funnel) =>
    buildCutCandidate(
      funnel,
      marginFor(funnel.listingId),
      input.policy,
      input.patternKeyByListing?.(funnel.listingId),
      input.causalDoseResponseCurves,
      input.currentSpendWindows??input.windows,
      input.now,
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
  });

  const shadowOpportunities=buildShadowOpportunityRanking({opportunities,createdAt:input.now});
  return { ...allocation, decisionId, funnels, evaluatedAt: input.now, shadowOpportunities };
}
