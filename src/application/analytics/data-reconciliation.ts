import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";
import { buildEconomicSnapshot } from "../analytics/economic-snapshot.js";

export interface ListingDataReconciliation {
  listingId: string;
  avitoWindows: number;
  avitoSpendWindows: number;
  crmContacts: number;
  contactsMissingSourceId: number;
  linkedFinancialOutcomes: number;
  financialOutcomesMissingLeadLink: number;
  financialOutcomesWithUnknownLead: number;
  financialEvidence: "DIRECT_ONLY" | "MATURED_ZERO_DEALS" | "INCOMPLETE_COHORT";
  unitEconomicsStatus: "FULL_ROMI" | "DOWNSTREAM_PROXY" | "PLATFORM_ONLY" | "INSUFFICIENT_DATA";
  readiness: "ECONOMICS_READY" | "OBSERVATION_ONLY" | "BLOCKED";
  blockers: Array<{
    code: "NO_AVITO_EVIDENCE" | "SPEND_COVERAGE_GAP" | "CONTACT_ID_MISSING" | "FINANCIAL_LINK_MISSING" | "FINANCIAL_LINK_UNKNOWN" | "LEAD_WATERMARK_MISSING" | "FINANCIAL_WATERMARK_MISSING" | "COHORT_NOT_MATURED" | "COHORT_INCOMPLETE";
    message: string;
  }>;
}

export interface DataReconciliationReport {
  generatedAt: string;
  portfolio: {
    listings: number;
    listingsWithAvitoEvidence: number;
    listingsWithSpendEvidence: number;
    crmContactEvents: number;
    contactsMissingSourceId: number;
    financialOutcomes: number;
    financialOutcomesMissingLeadLink: number;
    financialOutcomesWithUnknownLead: number;
    listingsWithFullRomi: number;
    listingsWithIncompleteCohort: number;
    maturedZeroDealListings: number;
    listingsBlocked: number;
    listingsObservationOnly: number;
  };
  completeness: {
    leadsCompleteThrough?: string;
    financialsCompleteThrough?: string;
    leadsWatermarkPresent: boolean;
    financialsWatermarkPresent: boolean;
  };
  listings: ListingDataReconciliation[];
}

function propertyMatchesListing(
  propertyId: string | undefined,
  listingId: string,
  activeListingIdsByProperty: DailyAgentDataset["activeListingIdsByProperty"],
): boolean {
  if (!propertyId) return false;
  const candidates = activeListingIdsByProperty?.get(propertyId) ?? [];
  return candidates.length === 1 && candidates[0] === listingId;
}

/** Evidence reconciliation only; this report does not claim causal incrementality. */
export function buildDataReconciliationReport(input: {
  dataset: DailyAgentDataset;
  generatedAt: string;
}): DataReconciliationReport {
  const { dataset, generatedAt } = input;
  const listingIds = dataset.items.map((item) => item.listing.id);
  const listingSet = new Set(listingIds);
  const avitoWindows = dataset.windows.filter((window) =>
    window.source === "avito" && listingSet.has(window.listingId),
  );
  const crmContacts = dataset.leads.filter((lead) =>
    lead.source === "crm" && lead.stage === "CONTACT",
  );
  const crmLeadsBySourceId = new Set(dataset.leads
    .filter((lead) => lead.source === "crm" && lead.sourceRecordId)
    .map((lead) => lead.sourceRecordId!));
  const outcomes = dataset.dealFinancialOutcomes ?? [];
  const outcomesMissingLeadLink = outcomes.filter((outcome) => !outcome.leadSourceRecordId);
  const outcomesWithUnknownLead = outcomes.filter((outcome) =>
    Boolean(outcome.leadSourceRecordId) && !crmLeadsBySourceId.has(outcome.leadSourceRecordId!),
  );
  const economics = buildEconomicSnapshot({
    listingIds,
    windows: dataset.windows,
    leads: dataset.leads,
    dealFinancialOutcomes: outcomes,
    activeListingIdsByProperty: dataset.activeListingIdsByProperty,
    crmFinancialsCompleteThrough: dataset.crmFinancialsCompleteThrough,
    crmLeadsCompleteThrough: dataset.crmLeadsCompleteThrough,
    now: generatedAt,
  });

  const listings = listingIds.map((listingId): ListingDataReconciliation => {
    const item = economics.listings.get(listingId)!;
    const listingWindows = avitoWindows.filter((window) => window.listingId === listingId);
    const listingContacts = crmContacts.filter((lead) =>
      lead.listingId === listingId
      || (!lead.listingId && propertyMatchesListing(lead.propertyId, listingId, dataset.activeListingIdsByProperty)),
    );
    const listingOutcomes = outcomes.filter((outcome) =>
      outcome.listingId === listingId
      || (!outcome.listingId && propertyMatchesListing(outcome.propertyId, listingId, dataset.activeListingIdsByProperty)),
    );
    return {
      listingId,
      avitoWindows: listingWindows.length,
      avitoSpendWindows: listingWindows.filter((window) => window.spendKopecks !== undefined).length,
      crmContacts: listingContacts.length,
      contactsMissingSourceId: missingContactIds,
      linkedFinancialOutcomes: listingOutcomes.filter((outcome) => Boolean(outcome.leadSourceRecordId)).length,
      financialOutcomesMissingLeadLink: missingFinancialLinks,
      financialOutcomesWithUnknownLead: listingOutcomes.filter((outcome) =>
        Boolean(outcome.leadSourceRecordId) && !crmLeadsBySourceId.has(outcome.leadSourceRecordId!),
      ).length,
      financialEvidence: item.financialEvidence,
      unitEconomicsStatus: item.unitEconomics.status,
    };
  });

  return {
    generatedAt,
    portfolio: {
      listings: listingIds.length,
      listingsWithAvitoEvidence: new Set(avitoWindows.map((window) => window.listingId)).size,
      listingsWithSpendEvidence: new Set(avitoWindows
        .filter((window) => window.spendKopecks !== undefined)
        .map((window) => window.listingId)).size,
      crmContactEvents: crmContacts.length,
      contactsMissingSourceId: crmContacts.filter((lead) => !lead.sourceRecordId).length,
      financialOutcomes: outcomes.length,
      financialOutcomesMissingLeadLink: outcomesMissingLeadLink.length,
      financialOutcomesWithUnknownLead: outcomesWithUnknownLead.length,
      listingsWithFullRomi: listings.filter((listing) => listing.unitEconomicsStatus === "FULL_ROMI").length,
      listingsWithIncompleteCohort: listings.filter((listing) => listing.financialEvidence === "INCOMPLETE_COHORT").length,
      maturedZeroDealListings: listings.filter((listing) => listing.financialEvidence === "MATURED_ZERO_DEALS").length,\n      listingsBlocked: listings.filter((listing) => listing.readiness === "BLOCKED").length,\n      listingsObservationOnly: listings.filter((listing) => listing.readiness === "OBSERVATION_ONLY").length,
    },
    completeness: {
      ...(dataset.crmLeadsCompleteThrough ? { leadsCompleteThrough: dataset.crmLeadsCompleteThrough } : {}),
      ...(dataset.crmFinancialsCompleteThrough ? { financialsCompleteThrough: dataset.crmFinancialsCompleteThrough } : {}),
      leadsWatermarkPresent: Boolean(dataset.crmLeadsCompleteThrough),
      financialsWatermarkPresent: Boolean(dataset.crmFinancialsCompleteThrough),
    },
    listings,
  };
}
