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

export function buildFunnel(
  listingId: UUID,
  windows: readonly PlatformMetricWindow[],
  leads: readonly LeadEvent[],
): FunnelSnapshot {
  const relevant = windows.filter((window) => window.listingId === listingId);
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
