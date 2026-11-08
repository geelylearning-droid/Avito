import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { buildFunnel, type FunnelSnapshot } from "./funnel.js";
import { attributeDealFinancialOutcomes, type DealFinancialAttributionResult, type ListingDealEconomics } from "./deal-financial-attribution.js";
import { buildListingUnitEconomics, type ListingUnitEconomics } from "./unit-economics.js";

/** Conservative initial lead-to-deal maturation assumption; calibrate from agency CRM history. */
export const LEAD_TO_DEAL_MATURATION_DAYS = 90;
const DAY_MS = 86_400_000;

export interface ListingEconomicSnapshot {
  listingId: UUID;
  funnel: FunnelSnapshot;
  dealEconomics?: ListingDealEconomics;
  unitEconomics: ListingUnitEconomics;
  financialEvidence: "DIRECT_ONLY" | "MATURED_ZERO_DEALS" | "INCOMPLETE_COHORT";
  financialDealCount?: number;
  evidenceFrom?: string;
  evidenceTo?: string;
  cohortMaturesAt?: string;
}

export interface EconomicSnapshot {
  listings: ReadonlyMap<UUID, ListingEconomicSnapshot>;
  financialAttribution: DealFinancialAttributionResult;
}

function resolveLeadListing(
  lead: LeadEvent,
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>,
): UUID | undefined {
  if (lead.listingId) return lead.listingId;
  if (!lead.propertyId) return undefined;
  const candidates = activeListingIdsByProperty?.get(lead.propertyId) ?? [];
  return candidates.length === 1 ? candidates[0] : undefined;
}

function matchesListing(
  outcome: DealFinancialOutcome,
  listingId: UUID,
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>,
): boolean {
  if (outcome.listingId) return outcome.listingId === listingId;
  if (!outcome.propertyId) return false;
  return activeListingIdsByProperty?.get(outcome.propertyId)?.includes(listingId) === true;
}

function isValidLeadDealPair(outcome: DealFinancialOutcome, lead: LeadEvent, listingId: UUID): boolean {
  return lead.stage === "CONTACT"
    && lead.source === "crm"
    && lead.personKey === outcome.personKey
    && lead.sourceRecordId === outcome.leadSourceRecordId
    && lead.listingId === listingId
    && Date.parse(lead.occurredAt) <= Date.parse(outcome.occurredAt);
}

export function buildEconomicSnapshot(input: {
  listingIds: readonly UUID[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  dealFinancialOutcomes: readonly DealFinancialOutcome[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
  crmFinancialsCompleteThrough?: string;
  crmLeadsCompleteThrough?: string;
  now?: string;
  maturationDays?: number;
}): EconomicSnapshot {
  const financialAttribution = attributeDealFinancialOutcomes({
    outcomes: input.dealFinancialOutcomes,
    activeListingIdsByProperty: input.activeListingIdsByProperty,
  });
  const listings = new Map<UUID, ListingEconomicSnapshot>();
  const maturationDays = input.maturationDays ?? LEAD_TO_DEAL_MATURATION_DAYS;
  if (!Number.isSafeInteger(maturationDays) || maturationDays < 1 || maturationDays > 365) {
    throw new Error("maturationDays must be an integer between 1 and 365");
  }
  const completeThroughMs = input.crmFinancialsCompleteThrough ? Date.parse(input.crmFinancialsCompleteThrough) : Number.NaN;
  const leadCompleteThroughMs = input.crmLeadsCompleteThrough ? Date.parse(input.crmLeadsCompleteThrough) : Number.NaN;
  const nowMs = input.now ? Date.parse(input.now) : Number.NaN;

  for (const listingId of input.listingIds) {
    const listingWindows = input.windows.filter((window) => window.listingId === listingId && window.source === "avito");
    const orderedWindows = [...listingWindows].sort((a, b) => a.from.localeCompare(b.from));
    const hasGap = orderedWindows.some((window, index) => index > 0 && window.from > orderedWindows[index - 1]!.to);
    const evidenceFrom = orderedWindows.length > 0 && !hasGap ? orderedWindows[0]!.from : undefined;
    const evidenceTo = orderedWindows.length > 0 && !hasGap ? orderedWindows.reduce(
      (latest, window) => window.to > latest ? window.to : latest,
      orderedWindows[0]!.to,
    ) : undefined;
    const hasMeasurementWindow = evidenceFrom !== undefined && evidenceTo !== undefined;
    const periodLeads = hasMeasurementWindow
      ? input.leads.filter((event) => event.occurredAt >= evidenceFrom! && event.occurredAt <= evidenceTo!)
      : input.leads;
    const observedFunnel = buildFunnel(listingId, input.windows, periodLeads, input.activeListingIdsByProperty);
    const cohortMaturesAt = hasMeasurementWindow
      ? new Date(Date.parse(evidenceTo!) + maturationDays * DAY_MS).toISOString()
      : undefined;
    const leadsComplete = hasMeasurementWindow && Number.isFinite(leadCompleteThroughMs)
      && leadCompleteThroughMs >= Date.parse(evidenceTo!);
    const financiallyMature = cohortMaturesAt !== undefined
      && leadsComplete
      && Number.isFinite(nowMs) && nowMs >= Date.parse(cohortMaturesAt)
      && Number.isFinite(completeThroughMs) && completeThroughMs >= Date.parse(cohortMaturesAt);

    // Only first-contact CRM records with stable source IDs define the exposure cohort.
    const cohortContacts = hasMeasurementWindow ? input.leads.filter((lead) =>
      lead.stage === "CONTACT" && lead.source === "crm"
      && lead.occurredAt >= evidenceFrom! && lead.occurredAt <= evidenceTo!
      && resolveLeadListing(lead, input.activeListingIdsByProperty) === listingId,
    ) : [];
    const cohortByPerson = new Map<string, LeadEvent>();
    for (const lead of cohortContacts.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
      if (!cohortByPerson.has(lead.personKey)) cohortByPerson.set(lead.personKey, lead);
    }
    const cohortLeads = [...cohortByPerson.values()];
    const cohortIds = new Set(cohortLeads.flatMap((lead) => lead.sourceRecordId ? [lead.sourceRecordId] : []));
    const cohortIdentityComplete = cohortLeads.length > 0 && cohortLeads.every((lead) => Boolean(lead.sourceRecordId));

    const candidateOutcomes = input.dealFinancialOutcomes.filter((outcome) =>
      matchesListing(outcome, listingId, input.activeListingIdsByProperty)
      && hasMeasurementWindow
      && outcome.occurredAt >= evidenceFrom!
      && outcome.occurredAt <= cohortMaturesAt!,
    );
    const matchedOutcomes: DealFinancialOutcome[] = [];
    let unresolvedCohortOutcome = false;
    for (const outcome of candidateOutcomes) {
      if (!outcome.leadSourceRecordId) {
        unresolvedCohortOutcome = true;
        continue;
      }
      const linkedLead = input.leads.find((lead) => lead.source === "crm" && lead.sourceRecordId === outcome.leadSourceRecordId);
      if (!linkedLead) {
        unresolvedCohortOutcome = true;
        continue;
      }
      if (!cohortIds.has(outcome.leadSourceRecordId)) continue; // Known lead from outside this exposure cohort.
      if (!isValidLeadDealPair(outcome, linkedLead, listingId)) {
        unresolvedCohortOutcome = true;
        continue;
      }
      matchedOutcomes.push(outcome);
    }

    const cohortAttribution = attributeDealFinancialOutcomes({
      outcomes: matchedOutcomes,
      activeListingIdsByProperty: input.activeListingIdsByProperty,
    });
    const allMatchedOutcomesDirect = cohortAttribution.coverage.total === cohortAttribution.coverage.direct;
    const cohortComplete = financiallyMature && cohortIdentityComplete && !unresolvedCohortOutcome
      && allMatchedOutcomesDirect;
    const financialDealCount = cohortComplete ? matchedOutcomes.length : undefined;
    const dealEconomics = cohortAttribution.byListing.get(listingId);
    const cohortMargin = cohortComplete ? (dealEconomics?.marginKopecks ?? 0) : undefined;
    const funnel = cohortComplete
      ? { ...observedFunnel, deals: financialDealCount!, crmDealStageCount: observedFunnel.crmDealStageCount }
      : observedFunnel;
    const attributionCoverage = {
      total: matchedOutcomes.length,
      attributed: cohortAttribution.coverage.attributed,
      direct: cohortAttribution.coverage.direct,
      inferred: cohortAttribution.coverage.inferred,
      ambiguous: cohortAttribution.coverage.ambiguous,
      unattributed: cohortAttribution.coverage.unattributed,
      attributedRate: matchedOutcomes.length === 0 ? (cohortComplete ? 1 : 0) : cohortAttribution.coverage.attributedRate,
      directRate: matchedOutcomes.length === 0 ? (cohortComplete ? 1 : 0) : cohortAttribution.coverage.directRate,
      globalCoverageComplete: cohortComplete,
    };
    const unitEconomics = buildListingUnitEconomics(
      funnel,
      attributionCoverage,
      cohortMargin,
      financialDealCount,
    );
    listings.set(listingId, {
      listingId,
      funnel,
      ...(dealEconomics ? { dealEconomics: { ...dealEconomics, marginKopecks: cohortMargin ?? dealEconomics.marginKopecks } } : {}),
      ...(financialDealCount !== undefined ? { financialDealCount } : {}),
      unitEconomics,
      financialEvidence: cohortComplete
        ? (financialDealCount === 0 ? "MATURED_ZERO_DEALS" : "DIRECT_ONLY")
        : "INCOMPLETE_COHORT",
      ...(evidenceFrom ? { evidenceFrom } : {}),
      ...(evidenceTo ? { evidenceTo } : {}),
      ...(cohortMaturesAt ? { cohortMaturesAt } : {}),
    });
  }

  return { listings, financialAttribution };
}
