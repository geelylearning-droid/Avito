import type { Property } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";
import { scoreHypothesis, type HypothesisScore } from "../learning/hypothesis-ranking.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../learning/contextual-hypothesis.js";
import type { ExperimentFactor } from "./experiment-planner.js";

const candidates: Record<FunnelStage, readonly ExperimentFactor[]> = {
  IMPRESSION_TO_VIEW: ["COVER", "TITLE"],
  VIEW_TO_CONTACT: ["DESCRIPTION", "OFFER"],
  CONTACT_TO_QUALIFIED: ["OFFER"],
  QUALIFIED_TO_VIEWING: ["CRM_PROCESS"],
  VIEWING_TO_RESERVATION: ["CRM_PROCESS"],
  RESERVATION_TO_DEAL: ["CRM_PROCESS"],
};

const fallback: Record<FunnelStage, ExperimentFactor> = {
  IMPRESSION_TO_VIEW: "COVER",
  VIEW_TO_CONTACT: "DESCRIPTION",
  CONTACT_TO_QUALIFIED: "OFFER",
  QUALIFIED_TO_VIEWING: "CRM_PROCESS",
  VIEWING_TO_RESERVATION: "CRM_PROCESS",
  RESERVATION_TO_DEAL: "CRM_PROCESS",
};

export interface FactorSelection {
  factor: ExperimentFactor;
  source: "CONTEXTUAL" | "GLOBAL" | "FALLBACK";
  score?: HypothesisScore;
}

function best(scores: Array<{ factor: ExperimentFactor; score: HypothesisScore }>) {
  return scores
    .filter((x) => x.score.eligibleForRecommendationBias)
    .sort((a, b) =>
      (b.score.lowerConfidenceBound ?? 0) - (a.score.lowerConfidenceBound ?? 0) ||
      b.score.observations - a.score.observations
    )[0];
}

export async function selectExperimentFactor(input: {
  store: LearningStore;
  stage: FunnelStage;
  property: Property;
}): Promise<FactorSelection> {
  const contextual = [];
  const global = [];

  for (const factor of candidates[input.stage]) {
    const contextEvidence = await input.store.getLearningEvidence(
      contextualHypothesisKey(input.stage, factor, input.property),
    );
    if (contextEvidence) contextual.push({ factor, score: scoreHypothesis(contextEvidence) });

    const globalEvidence = await input.store.getLearningEvidence(
      globalHypothesisKey(input.stage, factor),
    );
    if (globalEvidence) global.push({ factor, score: scoreHypothesis(globalEvidence) });
  }

  const contextWinner = best(contextual);
  if (contextWinner) return { ...contextWinner, source: "CONTEXTUAL" };

  const globalWinner = best(global);
  if (globalWinner) return { ...globalWinner, source: "GLOBAL" };

  return { factor: fallback[input.stage], source: "FALLBACK" };
}
