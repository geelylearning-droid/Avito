import type { LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { buildFunnel, type FunnelSnapshot } from "./funnel.js";
import { compareWithCohort, weakestComparableStage, type BottleneckSignal } from "./bottlenecks.js";

export interface ListingAnalysis {
  listingId: UUID;
  funnel: FunnelSnapshot;
  cohort: FunnelSnapshot;
  signals: BottleneckSignal[];
  weakest?: BottleneckSignal;
  diagnostics: string[];
}

export function analyzeListing(input: {
  listingId: UUID;
  listingWindows: readonly PlatformMetricWindow[];
  listingLeads: readonly LeadEvent[];
  cohortListingIds: readonly UUID[];
  cohortWindows: readonly PlatformMetricWindow[];
  cohortLeads: readonly LeadEvent[];
}): ListingAnalysis {
  const funnel = buildFunnel(input.listingId, input.listingWindows, input.listingLeads);

  const cohortFunnels = input.cohortListingIds
    .filter((id) => id !== input.listingId)
    .map((id) => buildFunnel(id, input.cohortWindows, input.cohortLeads));

  const sum = (key: keyof FunnelSnapshot): number | undefined => {
    const values = cohortFunnels.map((f) => f[key]).filter((v): v is number => typeof v === "number");
    return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
  };

  const cohort: FunnelSnapshot = {
    listingId: "COHORT",
    impressions: sum("impressions"), views: sum("views"), contacts: sum("contacts"),
    qualifiedLeads: sum("qualifiedLeads"), viewings: sum("viewings"),
    reservations: sum("reservations"), deals: sum("deals"),
    spendKopecks: sum("spendKopecks"), revenueKopecks: sum("revenueKopecks"),
  };

  const signals = compareWithCohort(funnel, cohort);
  const weakest = weakestComparableStage(signals);
  const diagnostics: string[] = [];
  if (funnel.qualifiedLeads === undefined) diagnostics.push("qualified_leads_unknown");
  if (cohortFunnels.length === 0) diagnostics.push("comparable_cohort_empty");
  if (!weakest) diagnostics.push("no_confident_bottleneck");

  return { listingId: input.listingId, funnel, cohort, signals, weakest, diagnostics };
}
