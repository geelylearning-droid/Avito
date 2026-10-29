import type { ListingOptimizationCycleResult } from "./listing-optimization-cycle.js";

export interface OperatorActionCard {
  status: "OBSERVE" | "REVIEW_EXPERIMENT" | "REVIEW_ACTION";
  headline: string;
  diagnosis: string;
  recommendedAction: string;
  doNotDo: readonly string[];
  confidence?: number;
  mediaExperiment?: {
    factor: "COVER";
    controlMediaId: string;
    treatmentMediaId: string;
    testFrom: string;
    testTo: string;
  };
  experiment?: {
    factor: string;
    metric: string;
    controlContentVersionId: string;
    treatmentContentVersionId: string;
    testFrom: string;
    testTo: string;
  };
}

export function toOperatorActionCard(result: ListingOptimizationCycleResult): OperatorActionCard {
  if (!result.decision) {
    return {
      status: "OBSERVE", headline: "Пока не менять объявление",
      diagnosis: result.strategy.diagnosis, recommendedAction: result.strategy.nextAction,
      doNotDo: result.strategy.avoid,
    };
  }
  if (result.coverExperiment) {
    const cover = result.coverExperiment;
    return {
      status:"REVIEW_EXPERIMENT", headline:"Готов эксперимент: COVER",
      diagnosis:result.strategy.diagnosis,
      recommendedAction: cover.recommendation.improvementAdvice ?? cover.recommendation.reason,
      doNotDo:result.strategy.avoid, confidence:result.decision.confidence,
      mediaExperiment:{ factor:"COVER", controlMediaId:cover.controlMediaId, treatmentMediaId:cover.treatmentMediaId,
        testFrom:cover.plan.testFrom, testTo:cover.plan.testTo },
    };
  }
  if (!result.experiment) {
    return {
      status: "REVIEW_ACTION", headline: "Нужно проверить следующий рычаг",
      diagnosis: result.strategy.diagnosis, recommendedAction: result.strategy.nextAction,
      doNotDo: result.strategy.avoid, confidence: result.decision.confidence,
    };
  }
  return {
    status: "REVIEW_EXPERIMENT", headline: `Готов эксперимент: ${result.experiment.changedFactor}`,
    diagnosis: result.strategy.diagnosis, recommendedAction: result.strategy.nextAction,
    doNotDo: result.strategy.avoid, confidence: result.decision.confidence,
    experiment: {
      factor: result.experiment.changedFactor,
      metric: result.experiment.plan.primaryMetric,
      controlContentVersionId: result.experiment.controlContentVersionId,
      treatmentContentVersionId: result.experiment.treatmentContentVersionId,
      testFrom: result.experiment.plan.testFrom, testTo: result.experiment.plan.testTo,
    },
  };
}
