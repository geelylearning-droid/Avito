import type { DecisionOutcome } from "./outcome-evaluator.js";

export interface LearningEvidence {
  hypothesisKey: string;
  observations: number;
  improved: number;
  worsened: number;
  unclear: number;
}

export function updateLearningEvidence(
  current: LearningEvidence | undefined,
  hypothesisKey: string,
  outcome: DecisionOutcome,
): LearningEvidence {
  const base: LearningEvidence = current ?? {
    hypothesisKey,
    observations: 0,
    improved: 0,
    worsened: 0,
    unclear: 0,
  };

  if (outcome.verdict === "INSUFFICIENT_DATA" || !outcome.learningEligible) return base;

  return {
    ...base,
    observations: base.observations + 1,
    improved: base.improved + (outcome.verdict === "IMPROVED" ? 1 : 0),
    worsened: base.worsened + (outcome.verdict === "WORSENED" ? 1 : 0),
    unclear: base.unclear + (outcome.verdict === "NO_CLEAR_CHANGE" ? 1 : 0),
  };
}

export function evidenceStrength(evidence: LearningEvidence): "INSUFFICIENT" | "EARLY" | "REPEATED" {
  if (evidence.observations < 3) return "INSUFFICIENT";
  if (evidence.observations < 10) return "EARLY";
  return "REPEATED";
}
