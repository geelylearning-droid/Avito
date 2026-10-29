import type { FunnelSnapshot } from "./funnel.js";

export type FunnelStage =
  | "IMPRESSION_TO_VIEW"
  | "VIEW_TO_CONTACT"
  | "CONTACT_TO_QUALIFIED"
  | "QUALIFIED_TO_VIEWING"
  | "VIEWING_TO_RESERVATION"
  | "RESERVATION_TO_DEAL";

export interface BottleneckSignal {
  stage: FunnelStage;
  listingRate?: number;
  cohortRate?: number;
  relativeGap?: number;
  confidence: "INSUFFICIENT_DATA" | "LOW" | "MEDIUM" | "HIGH";
}

function rate(numerator?: number, denominator?: number): number | undefined {
  if (numerator === undefined || denominator === undefined || denominator <= 0) return undefined;
  return numerator / denominator;
}

function confidence(denominator?: number): BottleneckSignal["confidence"] {
  if (denominator === undefined || denominator < 20) return "INSUFFICIENT_DATA";
  if (denominator < 50) return "LOW";
  if (denominator < 200) return "MEDIUM";
  return "HIGH";
}

function combinedConfidence(listingDenominator?: number, cohortDenominator?: number): BottleneckSignal["confidence"] {
  const order: BottleneckSignal["confidence"][] = ["INSUFFICIENT_DATA", "LOW", "MEDIUM", "HIGH"];
  const listing = confidence(listingDenominator);
  const cohort = confidence(cohortDenominator);
  return order[Math.min(order.indexOf(listing), order.indexOf(cohort))]!;
}

export function funnelRates(f: FunnelSnapshot): Record<FunnelStage, number | undefined> {
  return {
    IMPRESSION_TO_VIEW: rate(f.views, f.impressions),
    VIEW_TO_CONTACT: rate(f.contacts, f.views),
    CONTACT_TO_QUALIFIED: rate(f.qualifiedLeads, f.contacts),
    QUALIFIED_TO_VIEWING: rate(f.viewings, f.qualifiedLeads),
    VIEWING_TO_RESERVATION: rate(f.reservations, f.viewings),
    RESERVATION_TO_DEAL: rate(f.deals, f.reservations),
  };
}

export function compareWithCohort(
  listing: FunnelSnapshot,
  cohort: FunnelSnapshot,
): BottleneckSignal[] {
  const listingRates = funnelRates(listing);
  const cohortRates = funnelRates(cohort);
  const denominators: Record<FunnelStage, number | undefined> = {
    IMPRESSION_TO_VIEW: listing.impressions,
    VIEW_TO_CONTACT: listing.views,
    CONTACT_TO_QUALIFIED: listing.contacts,
    QUALIFIED_TO_VIEWING: listing.qualifiedLeads,
    VIEWING_TO_RESERVATION: listing.viewings,
    RESERVATION_TO_DEAL: listing.reservations,
  };

  return (Object.keys(listingRates) as FunnelStage[]).map((stage) => {
    const listingRate = listingRates[stage];
    const cohortRate = cohortRates[stage];
    const relativeGap =
      listingRate === undefined || cohortRate === undefined || cohortRate <= 0
        ? undefined
        : (listingRate - cohortRate) / cohortRate;

    const cohortDenominators: Record<FunnelStage, number | undefined> = {
      IMPRESSION_TO_VIEW: cohort.impressions,
      VIEW_TO_CONTACT: cohort.views,
      CONTACT_TO_QUALIFIED: cohort.contacts,
      QUALIFIED_TO_VIEWING: cohort.qualifiedLeads,
      VIEWING_TO_RESERVATION: cohort.viewings,
      RESERVATION_TO_DEAL: cohort.reservations,
    };
    return {
      stage,
      listingRate,
      cohortRate,
      relativeGap,
      confidence: combinedConfidence(denominators[stage], cohortDenominators[stage]),
    };
  });
}

export function weakestComparableStage(signals: readonly BottleneckSignal[]): BottleneckSignal | undefined {
  return signals
    .filter((signal) => signal.relativeGap !== undefined && signal.relativeGap < 0 && signal.confidence !== "INSUFFICIENT_DATA")
    .sort((a, b) => (a.relativeGap ?? 0) - (b.relativeGap ?? 0))[0];
}
