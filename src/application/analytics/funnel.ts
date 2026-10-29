import type { LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";

export interface FunnelSnapshot {
  listingId: UUID;
  impressions?: number;
  views?: number;
  contacts?: number;
  qualifiedLeads?: number;
  viewings?: number;
  reservations?: number;
  deals?: number;
  spendKopecks?: number;
  revenueKopecks?: number;
}

function sumKnown(values: Array<number | undefined>): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);
  return known.length === 0 ? undefined : known.reduce((sum, value) => sum + value, 0);
}

function assertNonOverlappingWindows(windows: readonly PlatformMetricWindow[]): void {
  const sorted = [...windows].sort((a, b) => a.from.localeCompare(b.from));
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = sorted[i - 1]!;
    const current = sorted[i]!;
    if (current.from < previous.to) {
      throw new Error(
        `Overlapping metric windows for listing ${current.listingId}: ${previous.from}..${previous.to} overlaps ${current.from}..${current.to}`,
      );
    }
  }
}

export function buildFunnel(
  listingId: UUID,
  windows: readonly PlatformMetricWindow[],
  leads: readonly LeadEvent[],
): FunnelSnapshot {
  const relevant = windows.filter((window) => window.listingId === listingId);
  assertNonOverlappingWindows(relevant);

  const listingLeads = leads.filter((event) => event.listingId === listingId);
  const stageCount = (stage: LeadEvent["stage"]): number | undefined => {
    const matching = listingLeads.filter((event) => event.stage === stage);
    if (matching.length === 0) return undefined;
    return new Set(matching.map((event) => event.personKey)).size;
  };

  return {
    listingId,
    impressions: sumKnown(relevant.map((x) => x.impressions)),
    views: sumKnown(relevant.map((x) => x.views)),
    contacts: sumKnown(relevant.map((x) => x.contacts)),
    qualifiedLeads: stageCount("QUALIFIED") ?? sumKnown(relevant.map((x) => x.qualifiedLeads)),
    viewings: stageCount("VIEWING"),
    reservations: stageCount("RESERVATION"),
    deals: stageCount("DEAL"),
    spendKopecks: sumKnown(relevant.map((x) => x.spendKopecks)),
    revenueKopecks: sumKnown(relevant.map((x) => x.revenueKopecks)),
  };
}
