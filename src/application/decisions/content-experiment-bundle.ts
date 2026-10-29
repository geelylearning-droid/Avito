import type { Decision, ISODateTime } from "../../domain/model.js";
import { planExperiment, type ExperimentDesign, type ExperimentPlan } from "../experiments/experiment-planner.js";
import type { StrategyContentProposal } from "./strategy-content-proposal.js";

export interface ContentExperimentBundle {
  plan: ExperimentPlan;
  controlContentVersionId: string;
  treatmentContentVersionId: string;
  changedFactor: StrategyContentProposal["experimentFactor"];
}

export function buildContentExperimentBundle(input: {
  decision: Decision;
  proposal: StrategyContentProposal;
  baselineFrom: ISODateTime;
  baselineTo: ISODateTime;
  testFrom: ISODateTime;
  testTo: ISODateTime;
  design?: ExperimentDesign;
}): ContentExperimentBundle {
  const plan = planExperiment({
    decision: input.decision,
    baselineFrom: input.baselineFrom,
    baselineTo: input.baselineTo,
    testFrom: input.testFrom,
    testTo: input.testTo,
    factor: input.proposal.experimentFactor,
    ...(input.design ? { design: input.design } : {}),
  });
  return {
    plan,
    controlContentVersionId: input.proposal.control.id,
    treatmentContentVersionId: input.proposal.treatment.id,
    changedFactor: input.proposal.experimentFactor,
  };
}
