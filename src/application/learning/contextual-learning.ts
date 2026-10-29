import type { Property } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import type { ExperimentPlan } from "../experiments/experiment-planner.js";
import { scoreHypothesis, type HypothesisScore } from "./hypothesis-ranking.js";
import { contextualHypothesisKey, globalHypothesisKey } from "./contextual-hypothesis.js";

export interface ContextualLearningProfile {
  contextual?: HypothesisScore;
  global?: HypothesisScore;
  preferred?: "CONTEXTUAL" | "GLOBAL";
}

export async function readContextualLearning(
  store: LearningStore,
  plan: ExperimentPlan,
  property: Property,
): Promise<ContextualLearningProfile> {
  const contextKey = contextualHypothesisKey(plan.stage, plan.factor, property);
  const globalKey = globalHypothesisKey(plan.stage, plan.factor);
  const contextEvidence = await store.getLearningEvidence(contextKey);
  const globalEvidence = await store.getLearningEvidence(globalKey);
  const contextual = contextEvidence ? scoreHypothesis(contextEvidence) : undefined;
  const global = globalEvidence ? scoreHypothesis(globalEvidence) : undefined;

  return {
    contextual,
    global,
    preferred: contextual?.eligibleForRecommendationBias
      ? "CONTEXTUAL"
      : global?.eligibleForRecommendationBias ? "GLOBAL" : undefined,
  };
}
