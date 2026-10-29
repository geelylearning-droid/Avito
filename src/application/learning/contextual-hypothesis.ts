import type { Property } from "../../domain/model.js";
import { cohortKey } from "../analytics/cohorts.js";
import type { ExperimentFactor } from "../experiments/experiment-planner.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";

function part(value: string | number | undefined): string {
  return value === undefined ? "any" : String(value).trim().toLowerCase().replaceAll("|", "_");
}

export function contextualHypothesisKey(stage: FunnelStage, factor: ExperimentFactor, property: Property): string {
  const cohort = cohortKey(property);
  return [
    "context-v1", stage, factor,
    part(cohort.propertyType), part(cohort.complex), part(cohort.rooms),
    part(cohort.priceBand), part(cohort.areaBand), part(cohort.policyVersion),
  ].join("|");
}

export function globalHypothesisKey(stage: FunnelStage, factor: ExperimentFactor): string {
  return ["global-v1", stage, factor].join("|");
}
