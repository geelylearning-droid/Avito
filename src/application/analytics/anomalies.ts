import type { PlatformMetricWindow } from "../../domain/model.js";
import { ratios } from "./metrics.js";

export type AnomalyMetric =
  | "impressions"
  | "views"
  | "contacts"
  | "spendKopecks"
  | "viewRate"
  | "contactConversion";

export interface AnomalySignal {
  listingId: string;
  metric: AnomalyMetric;
  current: number;
  baseline: number;
  relativeChange: number;
  direction: "DROP" | "SPIKE";
  severity: "LOW" | "MEDIUM" | "HIGH";
  sampleSize: number;
  reason: string;
}

const directMetrics: AnomalyMetric[] = ["impressions", "views", "contacts", "spendKopecks"];

function values(windows: readonly PlatformMetricWindow[], metric: AnomalyMetric): number[] {
  return windows
    .map((window) => {
      if (metric === "impressions") return window.impressions;
      if (metric === "views") return window.views;
      if (metric === "contacts") return window.contacts;
      if (metric === "spendKopecks") return window.spendKopecks;
      if (metric === "viewRate") return ratios(window).viewRate;
      return ratios(window).contactConversion;
    })
    .filter((value): value is number => value !== undefined && Number.isFinite(value));
}

function severity(change: number): AnomalySignal["severity"] {
  const magnitude = Math.abs(change);
  if (magnitude >= 0.5) return "HIGH";
  if (magnitude >= 0.3) return "MEDIUM";
  return "LOW";
}

export function detectAnomalies(
  current: PlatformMetricWindow,
  baseline: readonly PlatformMetricWindow[],
  options: { minSamples?: number; threshold?: number } = {},
): AnomalySignal[] {
  const minSamples = options.minSamples ?? 3;
  const threshold = options.threshold ?? 0.3;
  if (baseline.length < minSamples) return [];

  const signals: AnomalySignal[] = [];
  for (const metric of [...directMetrics, "viewRate", "contactConversion"] as AnomalyMetric[]) {
    const currentValues = values([current], metric);
    const baselineValues = values(baseline, metric);
    const currentValue = currentValues[0];
    if (currentValue === undefined || baselineValues.length < minSamples) continue;

    const baselineMean = baselineValues.reduce((sum, value) => sum + value, 0) / baselineValues.length;
    if (baselineMean <= 0) continue;

    const relativeChange = (currentValue - baselineMean) / baselineMean;
    if (Math.abs(relativeChange) < threshold) continue;

    const direction = relativeChange < 0 ? "DROP" : "SPIKE";
    signals.push({
      listingId: current.listingId,
      metric,
      current: currentValue,
      baseline: baselineMean,
      relativeChange,
      direction,
      severity: severity(relativeChange),
      sampleSize: baselineValues.length,
      reason: `${metric} changed by ${Math.round(relativeChange * 100)}% versus the recent baseline`,
    });
  }

  return signals.sort((a, b) => Math.abs(b.relativeChange) - Math.abs(a.relativeChange));
}
