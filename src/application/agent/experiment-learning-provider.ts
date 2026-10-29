import type { Property } from "../../domain/model.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../learning/contextual-hypothesis.js";
import { experimentFactorCandidatesByStage, type FactorEvidence } from "../learning/experiment-factor-policy.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";

export interface ExperimentLearningProvider {
  loadFactorEvidence(stage: FunnelStage, property: Property): Promise<readonly FactorEvidence[]>;
}

export class StoreExperimentLearningProvider implements ExperimentLearningProvider {
  constructor(private readonly store: Pick<LearningStore, "getLearningEvidence">) {}

  async loadFactorEvidence(stage: FunnelStage, property: Property): Promise<readonly FactorEvidence[]> {
    return Promise.all(experimentFactorCandidatesByStage[stage].map(async (factor) => {
      const [contextual, global] = await Promise.all([
        this.store.getLearningEvidence(contextualHypothesisKey(stage, factor, property)),
        this.store.getLearningEvidence(globalHypothesisKey(stage, factor)),
      ]);
      return {
        factor,
        ...(contextual ? { contextual } : {}),
        ...(global ? { global } : {}),
      };
    }));
  }
}
