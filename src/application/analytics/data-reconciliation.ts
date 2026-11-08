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
  };
  completeness: {
    leadsCompleteThrough?: string;
    financialsCompleteThrough?: string;
    leadsWatermarkPresent: boolean;
    financialsWatermarkPresent: boolean;
  };
  listings: ListingDataReconciliation[];
}

/**
 * Explains the evidence currently available to the economic model.
 * This is a reconciliation view, not a causal-incrementality report.
 */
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
      || (!lead.listingId && lead.propertyId
        && dataset.activeListingIdsByProperty?.get(lead.propertyId)?.length === 1
        && dataset.activeListingIdsByProperty.get(lead.propertyId)?.[0] === listingId),
    );
    const listingOutcomes = outcomes.filter((outcome) =>
      outcome.listingId === listingId
      || (!outcome.listingId && outcome.propertyId
        && dataset.activeListingIdsByProperty?.get(outcome.propertyId)?.includes(listingId)),
    );
    return {
      listingId,
      avitoWindows: listingWindows.length,
      avitoSpendWindows: listingWindows.filter((window) => window.spendKopecks !== undefined).length,
      crmContacts: listingContacts.length,
      contactsMissingSourceId: listingContacts.filter((lead) => !lead.sourceRecordId).length,
      linkedFinancialOutcomes: listingOutcomes.filter((outcome) => Boolean(outcome.leadSourceRecordId)).length,
      financialOutcomesMissingLeadLink: listingOutcomes.filter((outcome) => !outcome.leadSourceRecordId).length,
      financialOutcomesWithUnknownLead: listingOutcomes.filter((outcome) =>
        Boolean(outcome.leadSourceRecordId) && !crmLeadsBySourceId.has(outcome.leadSourceRecordId!),
      ).length,
      financialEvidence: item.financialEvidence,
      unitEconomicsStatus: item.unitEconomics.status,
    };
  });

  const listingsWithAvitoEvidence = new Set(avitoWindows.map((window) => window.listingId)).size;
  const listingsWithSpendEvidence = new Set(avitoWindows
    .filter((window) => window.spendKopecks !== undefined)
    .map((window) => window.listingId)).size;

  return {
    generatedAt,
    portfolio: {
      listings: listingIds.length,
      listingsWithAvitoEvidence,
      listingsWithSpendEvidence,
      crmContactEvents: crmContacts.length,
      contactsMissingSourceId: crmContacts.filter((lead) => !lead.sourceRecordId).length,
      financialOutcomes: outcomes.length,
      financialOutcomesMissingLeadLink: outcomesMissingLeadLink.length,
      financialOutcomesWithUnknownLead: outcomesWithUnknownLead.length,
      listingsWithFullRomi: listings.filter((listing) => listing.unitEconomicsStatus === "FULL_ROMI").length,
      listingsWithIncompleteCohort: listings.filter((listing) => listing.financialEvidence === "INCOMPLETE_COHORT").length,
      maturedZeroDealListings: listings.filter((listing) => listing.financialEvidence === "MATURED_ZERO_DEALS").length,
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
