import type { ListingUnitEconomics } from "./unit-economics.js";

export interface AgencyFinancialCenter {
  generatedAt: string;
  coverage: {
    listings: number;
    listingsWithSpend: number;
    listingsWithQualifiedLeadCount: number;
    listingsWithFullRomi: number;
    portfolioSpendComplete: boolean;
    portfolioQualifiedLeadCountComplete: boolean;
    portfolioMarginComplete: boolean;
  };
  observedSpendKopecks: number;
  observedQualifiedLeads: number;
  qualifiedLeadCostKopecks?: number;
  attributedMarginKopecks?: number;
  netContributionAfterAvitoSpendKopecks?: number;
  romi?: number;
  status: "FULL_PORTFOLIO" | "PARTIAL_PORTFOLIO" | "INSUFFICIENT_DATA";
  leaders: Array<{
    listingId: string;
    spendKopecks?: number;
    qualifiedLeads?: number;
    costPerQualifiedLeadKopecks?: number;
    marginKopecks?: number;
    romi?: number;
    status: ListingUnitEconomics["status"];
    netContributionPerSpendRub?: number;
  }>;
  limitations: string[];
}

/**
 * Agency-level aggregation. Missing listing data never becomes zero. Portfolio
 * CPQL and ROMI are published only when the corresponding inventory coverage is
 * complete; partial sums remain explicitly observed subtotals.
 */
export function buildAgencyFinancialCenter(input: {
  generatedAt: string;
  listings: readonly ListingUnitEconomics[];
  inventoryScopeComplete: boolean;
  financialAttributionComplete: boolean;
}): AgencyFinancialCenter {
  if (!Number.isFinite(Date.parse(input.generatedAt))) throw new Error("Invalid financial center timestamp");
  const ids = new Set<string>();
  for (const listing of input.listings) {
    if (!listing.listingId.trim() || ids.has(listing.listingId)) throw new Error("Duplicate or invalid listing in financial center");
    ids.add(listing.listingId);
    for (const amount of [listing.spendKopecks, listing.qualifiedLeads]) {
      if (amount !== undefined && (!Number.isSafeInteger(amount) || amount < 0)) throw new Error("Invalid financial center metric");
    }
    if (listing.marginKopecks !== undefined && !Number.isSafeInteger(listing.marginKopecks)) {
      throw new Error("Invalid financial center margin");
    }
  }
  const spendRows = input.listings.filter((row) => row.spendKopecks !== undefined);
  const qualifiedRows = input.listings.filter((row) => row.qualifiedLeads !== undefined);
  const fullRomiRows = input.listings.filter((row) => row.status === "FULL_ROMI"
    && row.spendKopecks !== undefined && row.marginKopecks !== undefined && row.romi !== undefined);
  const spend = spendRows.reduce((sum, row) => sum + row.spendKopecks!, 0);
  const qualified = qualifiedRows.reduce((sum, row) => sum + row.qualifiedLeads!, 0);
  const margin = fullRomiRows.reduce((sum, row) => sum + row.marginKopecks!, 0);
  if (![spend, qualified, margin].every(Number.isSafeInteger)) throw new Error("Financial center total exceeds safe integer range");
  const portfolioSpendComplete = input.inventoryScopeComplete && spendRows.length === input.listings.length && input.listings.length > 0;
  const portfolioQualifiedLeadCountComplete = portfolioSpendComplete
    && qualifiedRows.length === input.listings.length;
  const portfolioMarginComplete = portfolioSpendComplete && input.financialAttributionComplete
    && fullRomiRows.length === input.listings.length;
  const limitations: string[] = [];
  if (!input.inventoryScopeComplete) limitations.push("inventory_scope_unverified");
  if (!portfolioSpendComplete) limitations.push("portfolio_spend_incomplete");
  if (!portfolioQualifiedLeadCountComplete) limitations.push("qualified_lead_coverage_incomplete");
  if (!input.financialAttributionComplete) limitations.push("financial_attribution_incomplete");
  if (!portfolioMarginComplete) limitations.push("portfolio_margin_incomplete");
  const leaders = [...input.listings].map((row) => ({
    listingId: row.listingId,
    ...(row.spendKopecks === undefined ? {} : { spendKopecks: row.spendKopecks }),
    ...(row.qualifiedLeads === undefined ? {} : { qualifiedLeads: row.qualifiedLeads }),
    ...(row.costPerQualifiedLeadKopecks === undefined ? {} : { costPerQualifiedLeadKopecks: row.costPerQualifiedLeadKopecks }),
    ...(row.marginKopecks === undefined ? {} : { marginKopecks: row.marginKopecks }),
    ...(row.romi === undefined ? {} : { romi: row.romi }),
    status: row.status,
    ...(row.status === "FULL_ROMI" && row.spendKopecks && row.marginKopecks !== undefined && row.romi !== undefined
      ? { netContributionPerSpendRub: (row.marginKopecks - row.spendKopecks) / row.spendKopecks } : {}),
  })).sort((a, b) => (b.netContributionPerSpendRub ?? Number.NEGATIVE_INFINITY)
    - (a.netContributionPerSpendRub ?? Number.NEGATIVE_INFINITY));
  const status = input.listings.length === 0 ? "INSUFFICIENT_DATA"
    : portfolioMarginComplete ? "FULL_PORTFOLIO" : "PARTIAL_PORTFOLIO";
  return {
    generatedAt: input.generatedAt,
    coverage: {
      listings: input.listings.length,
      listingsWithSpend: spendRows.length,
      listingsWithQualifiedLeadCount: qualifiedRows.length,
      listingsWithFullRomi: fullRomiRows.length,
      portfolioSpendComplete,
      portfolioQualifiedLeadCountComplete,
      portfolioMarginComplete,
    },
    observedSpendKopecks: spend,
    observedQualifiedLeads: qualified,
    ...(portfolioQualifiedLeadCountComplete && qualified > 0 ? { qualifiedLeadCostKopecks: spend / qualified } : {}),
    ...(portfolioMarginComplete ? {
      attributedMarginKopecks: margin,
      netContributionAfterAvitoSpendKopecks: margin - spend,
      romi: spend > 0 ? (margin - spend) / spend : undefined,
    } : {}),
    status,
    leaders,
    limitations,
  };
}
