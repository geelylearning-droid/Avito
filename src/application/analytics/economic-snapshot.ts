import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { buildFunnel, type FunnelSnapshot } from "./funnel.js";
import { attributeDealFinancialOutcomes, type DealFinancialAttributionResult, type ListingDealEconomics } from "./deal-financial-attribution.js";
import { buildListingUnitEconomics, type ListingUnitEconomics } from "./unit-economics.js";

export interface ListingEconomicSnapshot {
  listingId: UUID;
  funnel: FunnelSnapshot;
  dealEconomics?: ListingDealEconomics;
  unitEconomics: ListingUnitEconomics;
  financialEvidence: "DIRECT_ONLY" | "NO_DIRECT_FINANCIAL_OUTCOME";
  financialDealCount?: number;
  evidenceFrom?: string;
  evidenceTo?: string;
}

export interface EconomicSnapshot {
  listings: ReadonlyMap<UUID, ListingEconomicSnapshot>;
  financialAttribution: DealFinancialAttributionResult;
}

export function buildEconomicSnapshot(input: {
  listingIds: readonly UUID[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  dealFinancialOutcomes: readonly DealFinancialOutcome[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): EconomicSnapshot {
  const financialAttribution = attributeDealFinancialOutcomes({
    outcomes: input.dealFinancialOutcomes,
    activeListingIdsByProperty: input.activeListingIdsByProperty,
  });
  const listings = new Map<UUID, ListingEconomicSnapshot>();

  for (const listingId of input.listingIds) {
    const funnel = buildFunnel(listingId, input.windows, input.leads, input.activeListingIdsByProperty);
    const listingWindows = input.windows.filter((window) => window.listingId === listingId && window.source === "avito");
    const evidenceFrom = listingWindows.length > 0 ? listingWindows.map((window) => window.from).sort()[0] : undefined;
    const evidenceTo = listingWindows.length > 0 ? listingWindows.map((window) => window.to).sort().at(-1) : undefined;
    const dealEconomics = financialAttribution.byListing.get(listingId);
    const financialDealCount = financialAttribution.attributed.filter((row) => row.attribution.listingId === listingId).length;
    const listingAttributions = financialAttribution.attributed
      .filter((row) => row.attribution.listingId === listingId)
      .map((row) => row.attribution);
    const unresolvedForListing = financialAttribution.unresolved
      .filter((row) => {
        if (row.attribution.listingId === listingId) return true;
        if (row.attribution.status !== "AMBIGUOUS" || row.outcome.propertyId === undefined) return false;
        return input.activeListingIdsByProperty?.get(row.outcome.propertyId)?.includes(listingId) === true;
      })
      .map((row) => row.attribution);
    const allKnown = [...listingAttributions, ...unresolvedForListing];
    const attribution = allKnown.length === 0 ? undefined : {
      total: allKnown.length,
      attributed: listingAttributions.length,
      direct: listingAttributions.length,
      inferred: unresolvedForListing.filter((x) => x.status === "PROPERTY_SINGLETON").length,
      ambiguous: unresolvedForListing.filter((x) => x.status === "AMBIGUOUS").length,
      unattributed: unresolvedForListing.filter((x) => x.status === "UNATTRIBUTED").length,
      attributedRate: listingAttributions.length / allKnown.length,
      directRate: listingAttributions.length / allKnown.length,
    };
    const unitEconomics = buildListingUnitEconomics(funnel, attribution, dealEconomics?.marginKopecks, financialDealCount);
    listings.set(listingId, {
      listingId,
      funnel,
      ...(dealEconomics ? { dealEconomics } : {}),
      ...(financialDealCount > 0 ? { financialDealCount } : {}),
      unitEconomics,
      financialEvidence: dealEconomics ? "DIRECT_ONLY" : "NO_DIRECT_FINANCIAL_OUTCOME",
      ...(evidenceFrom ? { evidenceFrom } : {}),
      ...(evidenceTo ? { evidenceTo } : {}),
    });
  }

  return { listings, financialAttribution };
}
