import { evidenceStrength, type LearningEvidence } from "./evidence-learning.js";

export interface HypothesisScore {
  hypothesisKey: string;
  observations: number;
  successRate?: number;
  lowerConfidenceBound?: number;
  netEvidence: number;
  strength: "INSUFFICIENT" | "EARLY" | "REPEATED";
  eligibleForRecommendationBias: boolean;
}

export function scoreHypothesis(evidence: LearningEvidence): HypothesisScore {
  const decisive = evidence.improved + evidence.worsened;
  const successRate = decisive > 0 ? evidence.improved / decisive : undefined;
  const lowerConfidenceBound = decisive > 0 && successRate !== undefined
    ? (() => {
        const z = 1.96;
        const n = decisive;
        const p = successRate;
        const denominator = 1 + (z * z) / n;
        const centre = p + (z * z) / (2 * n);
        const margin = z * Math.sqrt((p * (1 - p) + (z * z) / (4 * n)) / n);
        return (centre - margin) / denominator;
      })()
    : undefined;
  const strength = evidenceStrength(evidence);
  return {
    hypothesisKey: evidence.hypothesisKey,
    observations: evidence.observations,
    successRate,
    lowerConfidenceBound,
    netEvidence: evidence.improved - evidence.worsened,
    strength,
    eligibleForRecommendationBias:
      strength === "REPEATED" &&
      decisive >= 5 &&
      successRate !== undefined &&
      successRate >= 0.7,
  };
}
