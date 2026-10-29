import { evidenceStrength, type LearningEvidence } from "./evidence-learning.js";

export interface HypothesisScore {
  hypothesisKey: string;
  observations: number;
  successRate?: number;
  netEvidence: number;
  strength: "INSUFFICIENT" | "EARLY" | "REPEATED";
  eligibleForRecommendationBias: boolean;
}

export function scoreHypothesis(evidence: LearningEvidence): HypothesisScore {
  const decisive = evidence.improved + evidence.worsened;
  const successRate = decisive > 0 ? evidence.improved / decisive : undefined;
  const strength = evidenceStrength(evidence);
  return {
    hypothesisKey: evidence.hypothesisKey,
    observations: evidence.observations,
    successRate,
    netEvidence: evidence.improved - evidence.worsened,
    strength,
    eligibleForRecommendationBias:
      strength === "REPEATED" &&
      decisive >= 5 &&
      successRate !== undefined &&
      successRate >= 0.7,
  };
}
