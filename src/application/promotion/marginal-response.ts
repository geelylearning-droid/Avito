import type { MoneyKopecks, UUID } from "../../domain/model.js";

export type ResponseCurveStatus = "INSUFFICIENT_DATA" | "OBSERVATIONAL_HYPOTHESIS" | "CAUSAL_READY";

export interface PromotionResponsePoint {
  listingId: UUID;
  spendKopecks: MoneyKopecks;
  impressions: number;
  observedAt: string;
  source: "AVITO";
}

export interface MarginalResponseSegment {
  fromSpendKopecks: MoneyKopecks;
  toSpendKopecks: MoneyKopecks;
  incrementalSpendKopecks: MoneyKopecks;
  incrementalImpressions: number;
  impressionsPerRuble: number;
}

export interface MarginalResponseModel {
  listingId: UUID;
  status: ResponseCurveStatus;
  segments: MarginalResponseSegment[];
  diminishingReturns: boolean;
  evidencePoints: number;
  limitations: string[];
  causalEligible: boolean;
}

export interface CausalResponseValidation {
  experimentId: UUID;
  experimentStatus: "VALIDATED";
  confidence: "HIGH";
  causalEligible: true;
  minimumPoints: number;
  validatedAt: string;
}

function validPoint(point: PromotionResponsePoint): boolean {
  return Number.isSafeInteger(point.spendKopecks) &&
    point.spendKopecks >= 0 &&
    Number.isFinite(point.impressions) &&
    point.impressions >= 0 &&
    point.source === "AVITO" &&
    !Number.isNaN(Date.parse(point.observedAt));
}

/**
 * Builds an observational spend-response curve from repeated spend snapshots
 * for one listing. It deliberately does not claim causality: changing spend
 * can coincide with seasonality, inventory, ranking, or other interventions.
 */
export function buildMarginalResponseModel(
  listingId: UUID,
  points: readonly PromotionResponsePoint[],
): MarginalResponseModel {
  const usable = points
    .filter((point) => point.listingId === listingId && validPoint(point))
    .sort((a, b) => a.spendKopecks - b.spendKopecks || a.observedAt.localeCompare(b.observedAt));

  const deduped: PromotionResponsePoint[] = [];
  for (const point of usable) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.spendKopecks === point.spendKopecks) {
      if (Date.parse(point.observedAt) >= Date.parse(previous.observedAt)) deduped[deduped.length - 1] = point;
      continue;
    }
    deduped.push(point);
  }

  if (deduped.length < 3) {
    return {
      listingId,
      status: "INSUFFICIENT_DATA",
      segments: [],
      diminishingReturns: false,
      evidencePoints: deduped.length,
      limitations: [
        "At least three distinct spend levels are required.",
        "Observational spend changes do not establish incremental causal lift.",
      ],
      causalEligible: false,
    };
  }

  const segments: MarginalResponseSegment[] = [];
  for (let i = 1; i < deduped.length; i += 1) {
    const from = deduped[i - 1]!;
    const to = deduped[i]!;
    const incrementalSpendKopecks = to.spendKopecks - from.spendKopecks;
    const incrementalImpressions = to.impressions - from.impressions;
    if (incrementalSpendKopecks <= 0 || incrementalImpressions < 0) continue;
    segments.push({
      fromSpendKopecks: from.spendKopecks,
      toSpendKopecks: to.spendKopecks,
      incrementalSpendKopecks,
      incrementalImpressions,
      impressionsPerRuble: incrementalImpressions / (incrementalSpendKopecks / 100),
    });
  }

  if (segments.length < 2) {
    return {
      listingId,
      status: "INSUFFICIENT_DATA",
      segments,
      diminishingReturns: false,
      evidencePoints: deduped.length,
      limitations: [
        "At least two valid positive spend-response segments are required.",
        "Negative or non-increasing impression deltas are excluded.",
      ],
      causalEligible: false,
    };
  }

  let diminishingComparisons = 0;
  for (let i = 1; i < segments.length; i += 1) {
    if (segments[i]!.impressionsPerRuble < segments[i - 1]!.impressionsPerRuble) diminishingComparisons += 1;
  }

  const diminishingReturns = diminishingComparisons === segments.length - 1;
  return {
    listingId,
    status: "OBSERVATIONAL_HYPOTHESIS",
    segments,
    diminishingReturns,
    evidencePoints: deduped.length,
    limitations: [
      "This is observational evidence, not a causal estimate of incremental impressions.",
      "Ranking, seasonality, inventory, price, creative changes, and concurrent promotion changes may confound the curve.",
      "The curve must not authorize spend changes without a separately validated causal experiment.",
    ],
    causalEligible: false,
  };
}

/**
 * A response curve becomes causally eligible only when a persisted,
 * validated high-confidence experiment explicitly grants causal eligibility.
 */
export function authorizeCausalResponseModel(
  model: MarginalResponseModel,
  validation: CausalResponseValidation,
): MarginalResponseModel {
  if (
    validation.experimentStatus !== "VALIDATED" ||
    validation.confidence !== "HIGH" ||
    validation.causalEligible !== true ||
    model.evidencePoints < validation.minimumPoints ||
    Number.isNaN(Date.parse(validation.validatedAt))
  ) {
    return { ...model, status: "OBSERVATIONAL_HYPOTHESIS", causalEligible: false };
  }

  return { ...model, status: "CAUSAL_READY", causalEligible: true };
}
