import type { DealFinancialOutcome, UUID } from "../../domain/model.js";
import { attributeDealFinancialOutcome, summarizeAttributionCoverage, type AttributionCoverage, type OutcomeAttribution } from "./crm-attribution.js";

export interface AttributedDealFinancialOutcome {
  outcome: DealFinancialOutcome;
  attribution: OutcomeAttribution;
}

export interface ListingDealEconomics {
  listingId: UUID;
  deals: number;
  revenueKopecks?: number;
  marginKopecks: number;
}

export interface DealFinancialAttributionResult {
  attributed: AttributedDealFinancialOutcome[];
  unresolved: AttributedDealFinancialOutcome[];
  coverage: AttributionCoverage;
  byListing: ReadonlyMap<UUID, ListingDealEconomics>;
}

function assertFinancialOutcome(outcome: DealFinancialOutcome): void {
  if (!outcome.dealId.trim()) throw new Error("dealId is required");
  if (!outcome.sourceRecordId.trim()) throw new Error("sourceRecordId is required");
  if (!Number.isSafeInteger(outcome.marginKopecks)) throw new Error("marginKopecks must be a safe integer");
  if (outcome.revenueKopecks !== undefined && (!Number.isSafeInteger(outcome.revenueKopecks) || outcome.revenueKopecks < 0)) {
    throw new Error("revenueKopecks must be a non-negative safe integer");
  }
}

export function attributeDealFinancialOutcomes(input: {
  outcomes: readonly DealFinancialOutcome[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): DealFinancialAttributionResult {
  const sourceRecords = new Set<string>();
  const dealIds = new Set<string>();
  const rows: AttributedDealFinancialOutcome[] = [];

  for (const outcome of input.outcomes) {
    assertFinancialOutcome(outcome);
    const sourceKey = outcome.source + ":" + outcome.sourceRecordId;
    if (sourceRecords.has(sourceKey)) throw new Error("duplicate CRM financial source record");
    sourceRecords.add(sourceKey);
    if (dealIds.has(outcome.dealId)) throw new Error("duplicate deal financial outcome");
    dealIds.add(outcome.dealId);
    rows.push({
      outcome,
      attribution: attributeDealFinancialOutcome({
        outcome,
        activeListingIdsByProperty: input.activeListingIdsByProperty,
      }),
    });
  }

  const attributed = rows.filter((row) => row.attribution.status === "DIRECT");
  const unresolved = rows.filter((row) => row.attribution.status !== "DIRECT");
  const byListing = new Map<UUID, ListingDealEconomics>();
  const revenueCompleteByListing = new Map<UUID, boolean>();

  for (const row of attributed) {
    const listingId = row.attribution.listingId!;
    const current = byListing.get(listingId);
    const revenueComplete = (revenueCompleteByListing.get(listingId) ?? true)
      && row.outcome.revenueKopecks !== undefined;
    revenueCompleteByListing.set(listingId, revenueComplete);
    byListing.set(listingId, {
      listingId,
      deals: (current?.deals ?? 0) + 1,
      marginKopecks: (current?.marginKopecks ?? 0) + row.outcome.marginKopecks,
      ...(revenueComplete ? { revenueKopecks: (current?.revenueKopecks ?? 0) + row.outcome.revenueKopecks! } : {}),
    });
  }

  return {
    attributed,
    unresolved,
    coverage: summarizeAttributionCoverage(rows.map((row) => row.attribution)),
    byListing,
  };
}
