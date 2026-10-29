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
  causalClaimAllowed: false;
  evaluatedAt: ISODateTime;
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
      evaluatedAt: input.evaluatedAt,
    };
  }

  const baseline = input.baseline.value as number;
  const observed = input.observed.value as number;
  const absoluteChange = observed - baseline;
  const relativeChange = baseline > 0 ? absoluteChange / baseline : undefined;

  let verdict: OutcomeVerdict = "NO_CLEAR_CHANGE";
  if (relativeChange !== undefined && relativeChange >= threshold) verdict = "IMPROVED";
  if (relativeChange !== undefined && relativeChange <= -threshold) verdict = "WORSENED";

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
    evaluatedAt: input.evaluatedAt,
  };
}
