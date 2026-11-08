import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../../domain/financial-policy.js";
import { buildFunnel, type FunnelSnapshot } from "./funnel.js";
import { attributeDealFinancialOutcomes, type DealFinancialAttributionResult, type ListingDealEconomics } from "./deal-financial-attribution.js";
import { buildListingUnitEconomics, type ListingUnitEconomics } from "./unit-economics.js";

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

function isValidLeadReference(outcome: DealFinancialOutcome, lead: LeadEvent): boolean {
  return lead.source === "crm"
    && lead.stage === "CONTACT"
    && lead.personKey === outcome.personKey
    && Date.parse(lead.occurredAt) <= Date.parse(outcome.occurredAt)
    && (!lead.listingId || !outcome.listingId || lead.listingId === outcome.listingId)
    && (!lead.propertyId || !outcome.propertyId || lead.propertyId === outcome.propertyId);
}

function duplicateFinancialIdentityKeys(outcomes: readonly DealFinancialOutcome[]): Set<string> {
  const sourceCounts = new Map<string, number>();
  const dealCounts = new Map<string, number>();
  for (const outcome of outcomes) {
    const sourceKey = outcome.source + ":" + outcome.sourceRecordId;
    sourceCounts.set(sourceKey, (sourceCounts.get(sourceKey) ?? 0) + 1);
    dealCounts.set(outcome.dealId, (dealCounts.get(outcome.dealId) ?? 0) + 1);
  }
  const duplicates = new Set<string>();
  for (const outcome of outcomes) {
    const sourceKey = outcome.source + ":" + outcome.sourceRecordId;
    if ((sourceCounts.get(sourceKey) ?? 0) > 1 || (dealCounts.get(outcome.dealId) ?? 0) > 1) {
      duplicates.add(sourceKey);
    }
  }
  return duplicates;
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
}): EconomicSnapshot {
  const duplicateFinancialKeys = duplicateFinancialIdentityKeys(input.dealFinancialOutcomes);
  // Duplicate financial identities are invalid evidence. Keep the snapshot available for
  // reconciliation, but fail closed instead of allowing the attribution layer to throw or
  // silently credit one of the conflicting records.
  const financialAttribution = attributeDealFinancialOutcomes({
    outcomes: input.dealFinancialOutcomes.filter((outcome) =>
      !duplicateFinancialKeys.has(outcome.source + ":" + outcome.sourceRecordId)),
    activeListingIdsByProperty: input.activeListingIdsByProperty,
  });
  const listings = new Map<UUID, ListingEconomicSnapshot>();
  const completeThroughMs = input.crmFinancialsCompleteThrough ? Date.parse(input.crmFinancialsCompleteThrough) : Number.NaN;
  const leadCompleteThroughMs = input.crmLeadsCompleteThrough ? Date.parse(input.crmLeadsCompleteThrough) : Number.NaN;
  const nowMs = input.now ? Date.parse(input.now) : Number.NaN;

  for (const listingId of input.listingIds) {
    const listingWindows = input.windows.filter((window) => window.listingId === listingId && window.source === "avito");
    const orderedWindows = [...listingWindows].sort((a, b) => Date.parse(a.from) - Date.parse(b.from));
    const invalidAvitoWindows = orderedWindows.some((window) => {
      const fromMs = Date.parse(window.from);
      const toMs = Date.parse(window.to);
      return !Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs;
    });
    let latestWindowEnd = Number.NEGATIVE_INFINITY;
    let hasOverlap = false;
    for (const window of orderedWindows) {
      const fromMs = Date.parse(window.from);
      const toMs = Date.parse(window.to);
      if (Number.isFinite(fromMs) && Number.isFinite(toMs)) {
        if (fromMs < latestWindowEnd) hasOverlap = true;
        latestWindowEnd = Math.max(latestWindowEnd, toMs);
      }
    }
    const hasGap = orderedWindows.some((window, index) => index > 0
      && Date.parse(window.from) > Date.parse(orderedWindows[index - 1]!.to));
    const evidenceIsContiguous = orderedWindows.length > 0 && !hasGap && !hasOverlap && !invalidAvitoWindows;
    const evidenceFrom = evidenceIsContiguous
      ? orderedWindows.reduce((earliest, window) => Date.parse(window.from) < Date.parse(earliest) ? window.from : earliest, orderedWindows[0]!.from)
      : undefined;
    const evidenceTo = evidenceIsContiguous
      ? orderedWindows.reduce((latest, window) => Date.parse(window.to) > Date.parse(latest) ? window.to : latest, orderedWindows[0]!.to)
      : undefined;
    const hasMeasurementWindow = evidenceFrom !== undefined && evidenceTo !== undefined;
    const periodLeads = hasMeasurementWindow
      ? input.leads.filter((event) => Date.parse(event.occurredAt) >= Date.parse(evidenceFrom!)
        && Date.parse(event.occurredAt) <= Date.parse(evidenceTo!))
      : input.leads;
    // Invalid/overlapping Avito windows are not additive evidence. Exclude them from
    // the funnel so a reconciliation run reports the defect instead of crashing or
    // double-counting platform metrics.
    const funnelWindows = hasOverlap || invalidAvitoWindows
      ? input.windows.filter((window) => window.listingId !== listingId || window.source !== "avito")
      : input.windows;
    const observedFunnel = buildFunnel(listingId, funnelWindows, periodLeads, input.activeListingIdsByProperty);
    const cohortMaturesAt = hasMeasurementWindow
      ? new Date(Date.parse(evidenceTo!) + LEAD_TO_DEAL_MATURATION_DAYS * DAY_MS).toISOString()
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
      && Date.parse(lead.occurredAt) >= Date.parse(evidenceFrom!)
      && Date.parse(lead.occurredAt) <= Date.parse(evidenceTo!)
      && resolveLeadListing(lead, input.activeListingIdsByProperty) === listingId,
    ) : [];
    const cohortByPerson = new Map<string, LeadEvent>();
    for (const lead of cohortContacts.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt))) {
      if (!cohortByPerson.has(lead.personKey)) cohortByPerson.set(lead.personKey, lead);
    }
    const cohortLeads = [...cohortByPerson.values()];
    const cohortIds = new Set(cohortLeads.flatMap((lead) => lead.sourceRecordId ? [lead.sourceRecordId] : []));
    // An empty cohort is valid when the lead watermark proves that no CONTACT events were omitted.
    // Any observed cohort contact must still carry a stable source ID.
    const crmLeadSourceIdCounts = new Map<string, number>();
    for (const lead of input.leads) {
      if (lead.source === "crm" && lead.sourceRecordId) {
        crmLeadSourceIdCounts.set(lead.sourceRecordId, (crmLeadSourceIdCounts.get(lead.sourceRecordId) ?? 0) + 1);
      }
    }
    // A contact source ID must be globally unique across the imported CRM event history.
    // A duplicate on another listing is still an ambiguous identity and blocks this cohort.
    const ambiguousPropertyOnlyCohortContacts = hasMeasurementWindow ? input.leads.filter((lead) => {
      if (lead.stage !== "CONTACT" || lead.source !== "crm" || lead.listingId || !lead.propertyId) return false;
      if (Date.parse(lead.occurredAt) < Date.parse(evidenceFrom!)
        || Date.parse(lead.occurredAt) > Date.parse(evidenceTo!)) return false;
      const candidates = input.activeListingIdsByProperty?.get(lead.propertyId) ?? [];
      return candidates.length > 1 && candidates.includes(listingId);
    }) : [];
    const cohortIdentityComplete = ambiguousPropertyOnlyCohortContacts.length === 0
      && cohortContacts.every((lead) => Boolean(lead.sourceRecordId)
        && crmLeadSourceIdCounts.get(lead.sourceRecordId!) === 1);

    const candidateOutcomes = input.dealFinancialOutcomes.filter((outcome) =>
      matchesListing(outcome, listingId, input.activeListingIdsByProperty)
      && hasMeasurementWindow
      && Date.parse(outcome.occurredAt) >= Date.parse(evidenceFrom!)
      && Date.parse(outcome.occurredAt) <= Date.parse(cohortMaturesAt!),
    );
    const matchedOutcomes: DealFinancialOutcome[] = [];
    let unresolvedCohortOutcome = false;
    for (const outcome of candidateOutcomes) {
      const sourceKey = outcome.source + ":" + outcome.sourceRecordId;
      if (duplicateFinancialKeys.has(sourceKey)) {
        unresolvedCohortOutcome = true;
        continue;
      }
      if (!outcome.leadSourceRecordId) {
        unresolvedCohortOutcome = true;
        continue;
      }
      if (crmLeadSourceIdCounts.get(outcome.leadSourceRecordId) !== 1) {
        unresolvedCohortOutcome = true;
        continue;
      }
      const linkedLead = input.leads.find((lead) => lead.source === "crm" && lead.sourceRecordId === outcome.leadSourceRecordId);
      if (!linkedLead) {
        unresolvedCohortOutcome = true;
        continue;
      }
      // A financial result must reference the originating CONTACT event, not a later
      // pipeline stage. Invalid references cannot be dismissed as an outside-cohort deal.
      if (!isValidLeadReference(outcome, linkedLead)) {
        unresolvedCohortOutcome = true;
        continue;
      }
      if (!cohortIds.has(outcome.leadSourceRecordId)) continue; // Valid CONTACT from outside this exposure cohort.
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
