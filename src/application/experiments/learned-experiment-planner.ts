import type { Decision, Property } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import { planExperiment, type ExperimentPlan, type ExperimentFactor } from "./experiment-planner.js";
import { selectLearnedFactor, type LearnedFactorChoice } from "./learned-factor-selector.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";

const defaults: Record<FunnelStage, ExperimentFactor> = {
  IMPRESSION_TO_VIEW:"COVER",
  VIEW_TO_CONTACT:"DESCRIPTION",
  CONTACT_TO_QUALIFIED:"OFFER",
  QUALIFIED_TO_VIEWING:"CRM_PROCESS",
  VIEWING_TO_RESERVATION:"CRM_PROCESS",
  RESERVATION_TO_DEAL:"CRM_PROCESS",
};

export interface LearnedExperimentPlan {
  plan: ExperimentPlan;
  choice: LearnedFactorChoice;
}

export async function planExperimentWithLearning(input: {
  store: LearningStore;
  decision: Decision;
  property: Property;
  baselineFrom: string;
  baselineTo: string;
  testFrom: string;
  testTo: string;
}): Promise<LearnedExperimentPlan> {
  const stage = input.decision.expectedEffect.stage;
  if (typeof stage !== "string" || !(stage in defaults)) throw new Error("Decision has no supported funnel stage");
  const typedStage = stage as FunnelStage;
  const choice = await selectLearnedFactor({
    store:input.store,
    stage:typedStage,
    property:input.property,
    defaultFactor:defaults[typedStage],
  });
  const plan = planExperiment({
    decision:input.decision,
    baselineFrom:input.baselineFrom,
    baselineTo:input.baselineTo,
    testFrom:input.testFrom,
    testTo:input.testTo,
    factor:choice.factor,
  });
  return {plan, choice};
}
