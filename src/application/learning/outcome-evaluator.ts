import type { ISODateTime, UUID } from "../../domain/model.js";

export type OutcomeVerdict =
  | "IMPROVED"
  | "WORSENED"
  | "NO_CLEAR_CHANGE"
  | "INSUFFICIENT_DATA";

export interface MeasurementPoint {
  value?: number;
  denominator?: number;
}

export interface DecisionOutcome {
  id: UUID;
  decisionId: UUID;
  metric: string;
  baseline: MeasurementPoint;
  observed: MeasurementPoint;
  absoluteChange?: number;
  relativeChange?: number;
  verdict: OutcomeVerdict;
  causalClaimAllowed: boolean;
  learningEligible: boolean;
  evaluatedAt: ISODateTime;
}

function confidenceIntervalForDifference(baseline: MeasurementPoint, observed: MeasurementPoint): { low: number; high: number } | undefined {
  if (baseline.value === undefined || baseline.denominator === undefined ||
      observed.value === undefined || observed.denominator === undefined ||
      baseline.denominator <= 0 || observed.denominator <= 0) return undefined;
  const p1 = baseline.value;
  const p2 = observed.value;
  if (p1 < 0 || p1 > 1 || p2 < 0 || p2 > 1) return undefined;
  const se = Math.sqrt(
    (p1 * (1 - p1)) / baseline.denominator +
    (p2 * (1 - p2)) / observed.denominator,
  );
  const delta = p2 - p1;
  const margin = 1.96 * se;
  return { low: delta - margin, high: delta + margin };
}

function sufficient(point: MeasurementPoint, minimumDenominator: number): boolean {
  return point.value !== undefined &&
    point.denominator !== undefined &&
    point.denominator >= minimumDenominator;
}

export function evaluateOutcome(input: {
  id: UUID;
  decisionId: UUID;
  metric: string;
  baseline: MeasurementPoint;
  observed: MeasurementPoint;
  evaluatedAt: ISODateTime;
  minimumDenominator?: number;
  materialChange?: number;
}): DecisionOutcome {
  const minimum = input.minimumDenominator ?? 20;
  const threshold = input.materialChange ?? 0.05;

  if (!sufficient(input.baseline, minimum) || !sufficient(input.observed, minimum)) {
    return {
      id: input.id,
      decisionId: input.decisionId,
      metric: input.metric,
      baseline: input.baseline,
      observed: input.observed,
      verdict: "INSUFFICIENT_DATA",
      causalClaimAllowed: false,
      learningEligible: false,
      evaluatedAt: input.evaluatedAt,
    };
  }

  const baseline = input.baseline.value as number;
  const observed = input.observed.value as number;
  const absoluteChange = observed - baseline;
  const relativeChange = baseline > 0 ? absoluteChange / baseline : undefined;
  const interval = confidenceIntervalForDifference(input.baseline, input.observed);
  const relativeLow = interval && baseline > 0 ? interval.low / baseline : undefined;
  const relativeHigh = interval && baseline > 0 ? interval.high / baseline : undefined;

  let verdict: OutcomeVerdict = "NO_CLEAR_CHANGE";
  if (relativeChange !== undefined && relativeLow !== undefined && relativeLow >= threshold) verdict = "IMPROVED";
  if (relativeChange !== undefined && relativeHigh !== undefined && relativeHigh <= -threshold) verdict = "WORSENED";

  return {
    id: input.id,
    decisionId: input.decisionId,
    metric: input.metric,
    baseline: input.baseline,
    observed: input.observed,
    absoluteChange,
    relativeChange,
    verdict,
    causalClaimAllowed: false,
    learningEligible: false,
    evaluatedAt: input.evaluatedAt,
  };
}
