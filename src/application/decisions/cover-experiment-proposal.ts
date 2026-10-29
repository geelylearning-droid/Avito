import type { Decision, ISODateTime } from "../../domain/model.js";
import { planExperiment, type ExperimentPlan } from "../experiments/experiment-planner.js";
import { recommendCover, type ListingMediaCandidate } from "../content/cover-intelligence.js";

export interface CoverExperimentProposal {
  recommendation: ReturnType<typeof recommendCover>;
  plan: ExperimentPlan;
  controlMediaId: string;
  treatmentMediaId: string;
}

export function proposeCoverExperiment(input: {
  decision: Decision;
  media: readonly ListingMediaCandidate[];
  baselineFrom: ISODateTime; baselineTo: ISODateTime; testFrom: ISODateTime; testTo: ISODateTime;
}): CoverExperimentProposal | undefined {
  const recommendation = recommendCover(input.media);
  if (!recommendation.shouldChange || !recommendation.currentCoverId || !recommendation.recommendedCoverId) return undefined;
  const plan = planExperiment({
    decision: input.decision, baselineFrom: input.baselineFrom, baselineTo: input.baselineTo,
    testFrom: input.testFrom, testTo: input.testTo, factor:"COVER",
  });
  return {
    recommendation, plan, controlMediaId:recommendation.currentCoverId,
    treatmentMediaId:recommendation.recommendedCoverId,
  };
}
