import type { FunnelStage } from "../analytics/bottlenecks.js";
import type { ExperimentFactor } from "../experiments/experiment-planner.js";
import { evidenceStrength, type LearningEvidence } from "./evidence-learning.js";

export interface FactorEvidence {
  factor: ExperimentFactor;
  contextual?: LearningEvidence;
  global?: LearningEvidence;
}

export interface ExperimentFactorSelection {
  factor: ExperimentFactor;
  reason: "DEFAULT" | "REPEATED_IMPROVEMENT" | "AVOID_REPEATED_WORSENING";
}

export const experimentFactorCandidatesByStage: Record<FunnelStage, readonly ExperimentFactor[]> = {
  IMPRESSION_TO_VIEW: ["COVER", "TITLE"],
  VIEW_TO_CONTACT: ["DESCRIPTION", "TITLE"],
  CONTACT_TO_QUALIFIED: ["OFFER", "DESCRIPTION"],
  QUALIFIED_TO_VIEWING: ["CRM_PROCESS"],
  VIEWING_TO_RESERVATION: ["CRM_PROCESS"],
  RESERVATION_TO_DEAL: ["CRM_PROCESS"],
};

function repeatedEvidence(item: FactorEvidence | undefined): LearningEvidence | undefined {
  if (item?.contextual && evidenceStrength(item.contextual) === "REPEATED") return item.contextual;
  if (item?.global && evidenceStrength(item.global) === "REPEATED") return item.global;
  return undefined;
}

function score(evidence: LearningEvidence | undefined): number {
  if (!evidence || evidence.observations <= 0) return 0;
  return (evidence.improved - evidence.worsened) / evidence.observations;
}

export function selectExperimentFactor(input: {
  stage: FunnelStage;
  defaultFactor: ExperimentFactor;
  evidence?: readonly FactorEvidence[];
}): ExperimentFactorSelection {
  const candidates = experimentFactorCandidatesByStage[input.stage];
  if (!candidates.includes(input.defaultFactor)) {
    return { factor: input.defaultFactor, reason: "DEFAULT" };
  }

  const byFactor = new Map((input.evidence ?? []).map((item) => [item.factor, item]));
  const defaultEvidence = repeatedEvidence(byFactor.get(input.defaultFactor));
  if (!defaultEvidence) return { factor: input.defaultFactor, reason: "DEFAULT" };

  if (score(defaultEvidence) >= 0) {
    return {
      factor: input.defaultFactor,
      reason: defaultEvidence.improved > defaultEvidence.worsened ? "REPEATED_IMPROVEMENT" : "DEFAULT",
    };
  }

  const alternatives = candidates
    .filter((factor) => factor !== input.defaultFactor)
    .map((factor) => ({ factor, evidence: repeatedEvidence(byFactor.get(factor)) }))
    .filter(({ evidence }) => !evidence || score(evidence) >= 0)
    .sort((a, b) => score(b.evidence) - score(a.evidence));

  const replacement = alternatives[0];
  return replacement
    ? { factor: replacement.factor, reason: "AVOID_REPEATED_WORSENING" }
    : { factor: input.defaultFactor, reason: "DEFAULT" };
}
