import type { Decision, ISODateTime } from "../../domain/model.js";
import type { StrategyCopyVariant } from "../content/strategy-copywriter.js";
import { planExperiment, type ExperimentPlan } from "./experiment-planner.js";

export interface ContentExperimentPackage {
  plan: ExperimentPlan;
  treatment: StrategyCopyVariant;
  controlContentVersionId: string;
  mutationAllowed: false;
}

export function packageContentExperiment(input: {
  decision: Decision;
  treatment: StrategyCopyVariant;
  controlContentVersionId: string;
  baselineFrom: ISODateTime;
  baselineTo: ISODateTime;
  testFrom: ISODateTime;
  testTo: ISODateTime;
}): ContentExperimentPackage {
  const factor = input.treatment.factor === "OFFER" ? "OFFER" : input.treatment.factor;
  const plan = planExperiment({
    decision: input.decision,
    baselineFrom: input.baselineFrom,
    baselineTo: input.baselineTo,
    testFrom: input.testFrom,
    testTo: input.testTo,
    factor,
  });
  return { plan, treatment: input.treatment, controlContentVersionId: input.controlContentVersionId, mutationAllowed: false };
}
