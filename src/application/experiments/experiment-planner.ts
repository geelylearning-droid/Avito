import { randomUUID } from "node:crypto";
import type { Decision, ISODateTime, UUID } from "../../domain/model.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";

export type ExperimentFactor = "TITLE" | "COVER" | "DESCRIPTION" | "OFFER" | "CRM_PROCESS";

export interface ExperimentPlan {
  id: UUID;
  decisionId: UUID;
  listingId: UUID;
  stage: FunnelStage;
  factor: ExperimentFactor;
  hypothesisKey: string;
  primaryMetric: FunnelStage;
  baselineFrom: ISODateTime;
  baselineTo: ISODateTime;
  testFrom: ISODateTime;
  testTo: ISODateTime;
  minimumDenominator: number;
  materialChange: number;
  controls: string[];
  mutationAllowed: false;
  design: "BEFORE_AFTER";
  createdAt: ISODateTime;
}

const factorByStage: Record<FunnelStage, ExperimentFactor> = {
  IMPRESSION_TO_VIEW: "COVER",
  VIEW_TO_CONTACT: "DESCRIPTION",
  CONTACT_TO_QUALIFIED: "OFFER",
  QUALIFIED_TO_VIEWING: "CRM_PROCESS",
  VIEWING_TO_RESERVATION: "CRM_PROCESS",
  RESERVATION_TO_DEAL: "CRM_PROCESS",
};

export function planExperiment(input: {
  decision: Decision;
  baselineFrom: ISODateTime;
  baselineTo: ISODateTime;
  testFrom: ISODateTime;
  testTo: ISODateTime;
  factor?: ExperimentFactor;
}): ExperimentPlan {
  if (!input.decision.listingId) throw new Error("Experiment requires listingId");
  const stage = input.decision.expectedEffect.stage;
  if (typeof stage !== "string" || !(stage in factorByStage)) throw new Error("Decision has no supported funnel stage");
  if (!(input.baselineFrom < input.baselineTo && input.testFrom < input.testTo)) throw new Error("Invalid experiment periods");
  if (input.baselineTo > input.testFrom) throw new Error("Baseline and test periods must not overlap");

  const typedStage = stage as FunnelStage;
  const factor = input.factor ?? factorByStage[typedStage];
  return {
    id: randomUUID(),
    decisionId: input.decision.id,
    listingId: input.decision.listingId,
    stage: typedStage,
    factor,
    hypothesisKey: typedStage + ":" + factor,
    primaryMetric: typedStage,
    baselineFrom: input.baselineFrom,
    baselineTo: input.baselineTo,
    testFrom: input.testFrom,
    testTo: input.testTo,
    minimumDenominator: 50,
    materialChange: 0.05,
    controls: ["price","promotion","listing_age","seasonality","weekday","property_changes"],
    mutationAllowed: false,
    design: "BEFORE_AFTER",
    createdAt: input.decision.createdAt,
  };
}
