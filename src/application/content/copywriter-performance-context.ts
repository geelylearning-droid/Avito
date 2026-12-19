import type { Property } from "../../domain/model.js";
import type { CopywriterPerformanceContext } from "./ai-copywriter.js";
import {
  buildConversionHypotheses,
  compareConversionFeatures,
  listingConversionMarketSegmentBaseKey,
  type ListingConversionObservation,
} from "./listing-conversion-intelligence.js";

const COPY_FEATURES = new Set([
  "TITLE_HAS_NUMERIC_DETAIL",
  "TITLE_HAS_LOCATION_SIGNAL",
  "DESCRIPTION_HAS_CTA",
  "DESCRIPTION_HAS_HOOK",
  "DESCRIPTION_HAS_STRUCTURE",
  "SEMANTIC_DIVERSITY_HIGH",
  "VERIFIED_FACT_COVERAGE_HIGH",
]);

/** Builds a small, non-causal editorial hint from exact-segment historical observations. */
export function buildCopywriterPerformanceContext(
  property: Property,
  observations: readonly ListingConversionObservation[],
): CopywriterPerformanceContext | undefined {
  const segmentKey = listingConversionMarketSegmentBaseKey(property);
  if (!segmentKey) return undefined;
  const eligible = observations.filter((item) =>
    item.evidence === "OBSERVATIONAL" &&
    item.features.source === "observed" &&
    item.features.marketSegmentBaseKey === segmentKey &&
    item.performance.source === "avito+crm" &&
    item.performance.viewToContactRate !== undefined &&
    Number.isFinite(item.performance.viewToContactRate),
  );
  if (!eligible.length) return undefined;
  const signals = compareConversionFeatures(eligible);
  const hypotheses = buildConversionHypotheses(signals)
    .filter((item) => COPY_FEATURES.has(item.key.replace("feature:", "")))
    .slice(0, 4);
  if (!hypotheses.length) return undefined;
  const relevantSignals = signals.filter((signal) => hypotheses.some((item) => item.key === "feature:" + signal.feature));
  const latest = eligible.reduce((value, item) => item.capturedAt > value ? item.capturedAt : value, eligible[0]!.capturedAt);
  return {
    scope: "Точный сопоставимый сегмент: тип объекта, комнатность, диапазон площади и ЖК.",
    evidence: "OBSERVATIONAL_HYPOTHESIS",
    sampleSize: Math.max(...hypotheses.map((item) => item.sampleSize)),
    matchedCohorts: Math.min(...relevantSignals.map((item) => item.matchedCohorts ?? 0)),
    capturedThrough: latest,
    hypotheses: hypotheses.map((item) => ({
      feature: item.key.replace("feature:", ""),
      direction: item.delta > 0
        ? "PRESENT_ASSOCIATED_WITH_HIGHER_CONVERSION"
        : "ABSENCE_ASSOCIATED_WITH_HIGHER_CONVERSION",
      adjustedDeltaPercentagePoints: Math.round(Math.abs(item.delta) * 10_000) / 100,
      sampleSize: item.sampleSize,
      confidence: item.confidence,
    })),
  };
}
