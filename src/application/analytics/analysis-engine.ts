import type { LeadEvent, PlatformMetricWindow, Property, Listing } from "../../domain/model.js";
import { buildFunnel, type FunnelSnapshot } from "./funnel.js";
import { compareWithCohort, weakestComparableStage, type BottleneckSignal } from "./bottlenecks.js";
import { sameComparableCohort } from "./cohorts.js";
import { detectAnomalies, type AnomalySignal } from "./anomalies.js";

export interface ListingAnalysis {
  listingId: string;
  funnel: FunnelSnapshot;
  cohortSize: number;
  cohortFunnel?: FunnelSnapshot;
  signals: BottleneckSignal[];
  weakest?: BottleneckSignal;
  anomalies: AnomalySignal[];
}

function aggregateCohort(listingId: string, funnels: FunnelSnapshot[]): FunnelSnapshot {
  const sum = (key: keyof FunnelSnapshot): number | undefined => {
    const values = funnels.map((f) => f[key]).filter((v): v is number => typeof v === "number");
    return values.length ? values.reduce((a, b) => a + b, 0) : undefined;
  };
  // Keep cohort rates exposure-weighted: aggregate counts first, then derive conversion.
  // This prevents a tiny listing from having the same influence as a high-volume listing.
  return {
    listingId,
    impressions: sum("impressions"), views: sum("views"), contacts: sum("contacts"),
    qualifiedLeads: sum("qualifiedLeads"), viewings: sum("viewings"),
    reservations: sum("reservations"), deals: sum("deals"),
    spendKopecks: sum("spendKopecks"), revenueKopecks: sum("revenueKopecks"),
    marginKopecks: sum("marginKopecks"),
  };
}

export function analyzeListing(input: {
  target: Listing;
  listings: readonly Listing[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
}): ListingAnalysis {
  const propertyById = new Map(input.properties.map((p) => [p.id, p]));
  const targetProperty = propertyById.get(input.target.propertyId);
  if (!targetProperty) throw new Error("Target property not found");

  const targetFunnel = buildFunnel(input.target.id, input.windows, input.leads);
  const comparableListings = input.listings.filter((listing) => {
    if (listing.id === input.target.id) return false;
    const property = propertyById.get(listing.propertyId);
    return property ? sameComparableCohort(targetProperty, property) : false;
  });

  const cohortFunnels = comparableListings.map((listing) => buildFunnel(listing.id, input.windows, input.leads));
  if (cohortFunnels.length === 0) {
    const targetWindows = input.windows.filter((window) => window.listingId === input.target.id).sort((a, b) => a.from.localeCompare(b.from));
    const current = targetWindows.at(-1);
    const anomalies = current ? detectAnomalies(current, targetWindows.slice(0, -1)) : [];
    return { listingId: input.target.id, funnel: targetFunnel, cohortSize: 0, signals: [], anomalies };
  }

  const cohort = aggregateCohort("cohort:" + input.target.id, cohortFunnels);
  const signals = compareWithCohort(targetFunnel, cohort);
  const targetWindows = input.windows.filter((window) => window.listingId === input.target.id).sort((a, b) => a.from.localeCompare(b.from));
  const current = targetWindows.at(-1);
  const anomalies = current ? detectAnomalies(current, targetWindows.slice(0, -1)) : [];
  return {
    listingId: input.target.id,
    funnel: targetFunnel,
    cohortSize: cohortFunnels.length,
    cohortFunnel: cohort,
    signals,
    weakest: weakestComparableStage(signals),
    anomalies,
  };
}
