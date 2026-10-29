import type { PlatformMetricWindow } from "../../domain/model.js";
import type { AvitoItemMetric } from "../../integrations/avito/stats.js";

export interface MetricRatios {
  viewRate?: number;
  contactConversion?: number;
  costPerContactKopecks?: number;
  costPerQualifiedLeadKopecks?: number;
}

function ratio(numerator: number | undefined, denominator: number | undefined): number | undefined {
  if (numerator === undefined || denominator === undefined || denominator <= 0) return undefined;
  return numerator / denominator;
}

export function ratios(metric: PlatformMetricWindow): MetricRatios {
  return {
    viewRate: ratio(metric.views, metric.impressions),
    contactConversion: ratio(metric.contacts, metric.views),
    costPerContactKopecks: ratio(metric.spendKopecks, metric.contacts),
    costPerQualifiedLeadKopecks: ratio(metric.spendKopecks, metric.qualifiedLeads),
  };
}

export function avitoStatsToMetricWindow(
  listingId: string,
  from: string,
  to: string,
  capturedAt: string,
  metric: AvitoItemMetric,
): PlatformMetricWindow {
  const out: PlatformMetricWindow = {
    id: crypto.randomUUID(),
    listingId,
    externalItemId: String(metric.itemId),
    from,
    to,
    source: "avito",
    capturedAt,
  };

  if (metric.impressions !== undefined) out.impressions = metric.impressions;
  if (metric.views !== undefined) out.views = metric.views;
  if (metric.contacts !== undefined) out.contacts = metric.contacts;
  if (metric.allSpendingKopecks !== undefined) out.spendKopecks = metric.allSpendingKopecks;

  return out;
}


export interface PerformanceMetrics {
  viewRate?: number;
  contactConversion?: number;
  costPerContactKopecks?: number;
  cpqlKopecks?: number;
}

export function derivePerformance(metric: PlatformMetricWindow): PerformanceMetrics {
  const r = ratios(metric);
  return {
    viewRate: r.viewRate,
    contactConversion: r.contactConversion,
    costPerContactKopecks: r.costPerContactKopecks,
    cpqlKopecks: r.costPerQualifiedLeadKopecks,
  };
}
