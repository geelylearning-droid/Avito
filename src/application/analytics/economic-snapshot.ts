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
    const listingWindows = input.windows.filter((window) => window.listingId === listingId && window.source === "avito");
    // A single min/max envelope can hide gaps between Avito observations and
    // incorrectly make financial outcomes look covered by spend evidence.
    // Expose a window only when Avito evidence is one contiguous interval.
    const orderedWindows = [...listingWindows].sort((a, b) => a.from.localeCompare(b.from));
    const hasGap = orderedWindows.some((window, index) =>
      index > 0 && window.from > orderedWindows[index - 1]!.to,
    );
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
    const periodOutcomes = hasMeasurementWindow
      ? input.dealFinancialOutcomes.filter((outcome) => outcome.occurredAt >= evidenceFrom! && outcome.occurredAt <= evidenceTo!)
      : input.dealFinancialOutcomes;
    const periodAttribution = attributeDealFinancialOutcomes({
      outcomes: periodOutcomes,
      activeListingIdsByProperty: input.activeListingIdsByProperty,
    });
    const dealEconomics = periodAttribution.byListing.get(listingId);
    const financialDealCount = periodAttribution.attributed.filter((row) => row.attribution.listingId === listingId).length;
    const allFinancialOutcomesDirect = periodAttribution.coverage.total > 0
      && periodAttribution.coverage.direct === periodAttribution.coverage.total;
    // Financial deal records are the source of truth for deal counts when the
    // complete period's financial outcomes are directly attributed. CRM DEAL
    // stage events remain a reconciliation signal, not a required duplicate.
    const funnel = allFinancialOutcomesDirect && financialDealCount > 0
      ? { ...observedFunnel, deals: financialDealCount }
      : observedFunnel;
    const listingAttributions = periodAttribution.attributed
      .filter((row) => row.attribution.listingId === listingId)
      .map((row) => row.attribution);
    const unresolvedForListing = periodAttribution.unresolved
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
      globalCoverageComplete: hasMeasurementWindow
        && periodAttribution.coverage.total > 0
        && periodAttribution.coverage.direct === periodAttribution.coverage.total,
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
