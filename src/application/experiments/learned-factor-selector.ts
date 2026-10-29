import type { Property } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";
import type { ExperimentFactor } from "./experiment-planner.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../learning/contextual-hypothesis.js";
import { scoreHypothesis, type HypothesisScore } from "../learning/hypothesis-ranking.js";

const candidates: Record<FunnelStage, ExperimentFactor[]> = {
  IMPRESSION_TO_VIEW: ["COVER", "TITLE"],
  VIEW_TO_CONTACT: ["DESCRIPTION", "OFFER"],
  CONTACT_TO_QUALIFIED: ["OFFER"],
  QUALIFIED_TO_VIEWING: ["CRM_PROCESS"],
  VIEWING_TO_RESERVATION: ["CRM_PROCESS"],
  RESERVATION_TO_DEAL: ["CRM_PROCESS"],
};

export interface LearnedFactorChoice {
  factor: ExperimentFactor;
  source: "CONTEXTUAL" | "GLOBAL" | "DEFAULT";
  score?: HypothesisScore;
}

export async function selectLearnedFactor(input: {
  store: LearningStore;
  stage: FunnelStage;
  property: Property;
  defaultFactor: ExperimentFactor;
}): Promise<LearnedFactorChoice> {
  const choices: Array<LearnedFactorChoice & { rank: number }> = [];
  for (const factor of candidates[input.stage]) {
    const context = await input.store.getLearningEvidence(contextualHypothesisKey(input.stage, factor, input.property));
    const global = await input.store.getLearningEvidence(globalHypothesisKey(input.stage, factor));
    const contextScore = context ? scoreHypothesis(context) : undefined;
    const globalScore = global ? scoreHypothesis(global) : undefined;
    if (contextScore?.eligibleForRecommendationBias) {
      choices.push({factor, source:"CONTEXTUAL", score:contextScore, rank:2 + (contextScore.lowerConfidenceBound ?? 0)});
    } else if (globalScore?.eligibleForRecommendationBias) {
      choices.push({factor, source:"GLOBAL", score:globalScore, rank:1 + (globalScore.lowerConfidenceBound ?? 0)});
    }
  }
  choices.sort((a,b) => b.rank - a.rank);
  const best = choices[0];
  return best ? {factor:best.factor, source:best.source, score:best.score} : {factor:input.defaultFactor, source:"DEFAULT"};
}
