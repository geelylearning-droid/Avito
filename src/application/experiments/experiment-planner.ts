import { randomUUID } from "node:crypto";
import type { Decision, ISODateTime, UUID } from "../../domain/model.js";
import type { FunnelStage } from "../analytics/bottlenecks.js";

export type ExperimentFactor = "TITLE" | "COVER" | "DESCRIPTION" | "OFFER" | "CRM_PROCESS";
export type ExperimentDesign = "BEFORE_AFTER" | "CONTROLLED";
export type ExperimentArm = "CONTROL" | "TREATMENT";

export interface ControlledExperimentEvidence {
  design: "CONTROLLED";
  assignmentIntegrity: boolean;
  exposureVerified: boolean;
  /** Authoritative proof that the channel actually delivered the assigned variant. */
  deliveryVerified: boolean;
  contaminationDetected: boolean;
  balanceVerified: boolean;
  controlDenominator: number;
  treatmentDenominator: number;
  controlExposedUnits: number;
  treatmentExposedUnits: number;
}

export interface ControlledAssignment {
  experimentId: UUID;
  unitId: UUID;
  arm: ExperimentArm;
  variantId: UUID;
  assignedAt: ISODateTime;
}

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
  design: ExperimentDesign;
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
  design?: ExperimentDesign;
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
    design: input.design ?? "BEFORE_AFTER",
    createdAt: input.decision.createdAt,
  };
}


export function assignControlledUnit(input: {
  experimentId: UUID;
  unitId: UUID;
  controlVariantId: UUID;
  treatmentVariantId: UUID;
  assignedAt: ISODateTime;
}): ControlledAssignment {
  if (input.controlVariantId === input.treatmentVariantId) throw new Error("Control and treatment variants must differ");
  let hash = 0;
  for (const char of input.experimentId + ":" + input.unitId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  const arm: ExperimentArm = hash % 2 === 0 ? "CONTROL" : "TREATMENT";
  return {
    experimentId: input.experimentId,
    unitId: input.unitId,
    arm,
    variantId: arm === "CONTROL" ? input.controlVariantId : input.treatmentVariantId,
    assignedAt: input.assignedAt,
  };
}

export function controlledEvidenceEligible(evidence: ControlledExperimentEvidence, minimumDenominator: number): boolean {
  const validCount = (value: number) => Number.isSafeInteger(value) && value > 0;
  return Number.isSafeInteger(minimumDenominator) && minimumDenominator > 0 &&
    evidence.assignmentIntegrity &&
    evidence.exposureVerified &&
    evidence.deliveryVerified &&
    !evidence.contaminationDetected &&
    evidence.balanceVerified &&
    validCount(evidence.controlExposedUnits) &&
    validCount(evidence.treatmentExposedUnits) &&
    validCount(evidence.controlDenominator) &&
    validCount(evidence.treatmentDenominator) &&
    evidence.controlDenominator >= minimumDenominator &&
    evidence.treatmentDenominator >= minimumDenominator;
}
