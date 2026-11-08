import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, Property, UUID } from "../../domain/model.js";
import type { PortfolioListingInput } from "./portfolio-optimizer.js";

export interface DailyAgentDataset {
  items: readonly PortfolioListingInput[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  dealFinancialOutcomes?: readonly DealFinancialOutcome[];
  /** Explicit CRM/accounting completeness watermark; required before zero-deal margins can be treated as observed zero. */
  crmFinancialsCompleteThrough?: string;
  /** CRM confirms all lead events are imported through this timestamp. */
  crmLeadsCompleteThrough?: string;
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
  /** Source inventory captured before content-based filtering; absent for non-DB snapshot providers. */
  inventory?: {
    activeListingIds: readonly UUID[];
    /** Exact listing/property scope used to load CRM dealFinancialOutcomes, including unfinished experiment cohorts. */
    financialEvidenceListingIds?: readonly UUID[];
    financialEvidencePropertyIds?: readonly UUID[];
    experimentListingIds: readonly UUID[];
    activeListingsMissingContentIds: readonly UUID[];
    experimentListingsMissingContentIds: readonly UUID[];
    /** Platform-active listings whose linked property is not currently sellable. */
    activeListingsWithNonAvailablePropertyIds?: readonly UUID[];
    /** Platform-active listings whose property row could not be resolved. */
    activeListingsWithMissingPropertyIds?: readonly UUID[];
    /** Multiple simultaneous active publications for one physical property; review, not an automatic error. */
    propertiesWithMultipleActiveListings?: readonly { propertyId: UUID; listingIds: readonly UUID[] }[];
    /** Counts of internal lifecycle states across all Avito listing records, including history. */
    listingStateCounts?: Readonly<Record<string, number>>;
    orphanContentVersionCount?: number;
    agencyOwnershipVerification?: "NOT_CONFIGURED" | "VERIFIED";
  };
}

export interface DailyAgentDataProvider {
  loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset>;
}

export class SnapshotDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(private readonly load: (input: { from: string; to: string; capturedAt: string }) => Promise<DailyAgentDataset>) {}
  loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    return this.load(input);
  }
}
