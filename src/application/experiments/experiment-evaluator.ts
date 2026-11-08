import { randomUUID } from "node:crypto";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { funnelRates, type FunnelStage } from "../analytics/bottlenecks.js";
import { evaluateOutcome, type DecisionOutcome, type MeasurementPoint } from "../learning/outcome-evaluator.js";
import type { ExperimentPlan, ControlledExperimentEvidence } from "./experiment-planner.js";
import { controlledEvidenceEligible } from "./experiment-planner.js";
import { requiredSamplePerArm, powerRequirementMet } from "./experiment-power.js";

function denominator(f: FunnelSnapshot, stage: FunnelStage): number | undefined {
  switch (stage) {
    case "IMPRESSION_TO_VIEW": return f.impressions;
    case "VIEW_TO_CONTACT": return f.views;
    case "CONTACT_TO_QUALIFIED": return f.contacts;
    case "QUALIFIED_TO_VIEWING": return f.qualifiedLeads;
    case "VIEWING_TO_RESERVATION": return f.viewings;
    case "RESERVATION_TO_DEAL": return f.reservations;
  }
}

function controlledInterval(control: MeasurementPoint, treatment: MeasurementPoint): { low: number; high: number } | undefined {
  if (control.value === undefined || control.denominator === undefined ||
      treatment.value === undefined || treatment.denominator === undefined ||
      !Number.isFinite(control.value) || !Number.isFinite(treatment.value) ||
      !Number.isSafeInteger(control.denominator) || !Number.isSafeInteger(treatment.denominator) ||
      control.denominator <= 0 || treatment.denominator <= 0) return undefined;
  const pControl = control.value;
  const pTreatment = treatment.value;
  if (pControl < 0 || pControl > 1 || pTreatment < 0 || pTreatment > 1) return undefined;
  const delta = pTreatment - pControl;
  const se = Math.sqrt(
    (pControl * (1 - pControl)) / control.denominator +
    (pTreatment * (1 - pTreatment)) / treatment.denominator,
  );
  const margin = 1.96 * se;
  return { low: delta - margin, high: delta + margin };
}

export function evaluateExperiment(input: {
  plan: ExperimentPlan;
  baseline: FunnelSnapshot;
  observed: FunnelSnapshot;
  evaluatedAt: string;
}): DecisionOutcome {
  if (input.baseline.listingId !== input.plan.listingId || input.observed.listingId !== input.plan.listingId) {
    return {
      id: randomUUID(), decisionId: input.plan.decisionId, metric: input.plan.primaryMetric,
      baseline: {}, observed: {}, verdict: "INSUFFICIENT_DATA",
      causalClaimAllowed: false, learningEligible: false, evaluatedAt: input.evaluatedAt,
    };
  }
  const ratesBefore = funnelRates(input.baseline);
  const ratesAfter = funnelRates(input.observed);
  return evaluateOutcome({
    id: randomUUID(),
    decisionId: input.plan.decisionId,
    metric: input.plan.primaryMetric,
    baseline: { value: ratesBefore[input.plan.primaryMetric], denominator: denominator(input.baseline, input.plan.primaryMetric) },
    observed: { value: ratesAfter[input.plan.primaryMetric], denominator: denominator(input.observed, input.plan.primaryMetric) },
    evaluatedAt: input.evaluatedAt,
    minimumDenominator: input.plan.minimumDenominator,
    materialChange: input.plan.materialChange,
  });
}

export function evaluateControlledExperiment(input: {
  plan: ExperimentPlan;
  control: FunnelSnapshot;
  treatment: FunnelSnapshot;
  evidence: ControlledExperimentEvidence;
  evaluatedAt: string;
}): DecisionOutcome {
  if (input.control.listingId !== input.plan.listingId || input.treatment.listingId !== input.plan.listingId) {
    return {
      id: randomUUID(), decisionId: input.plan.decisionId, metric: input.plan.primaryMetric,
      baseline: {}, observed: {}, verdict: "INSUFFICIENT_DATA",
      causalClaimAllowed: false, learningEligible: false, evaluatedAt: input.evaluatedAt,
    };
  }
  const controlDenominator = denominator(input.control, input.plan.primaryMetric);
  const treatmentDenominator = denominator(input.treatment, input.plan.primaryMetric);
  const ratesControl = funnelRates(input.control);
  const ratesTreatment = funnelRates(input.treatment);
  const control: MeasurementPoint = {
    value: ratesControl[input.plan.primaryMetric],
    denominator: controlDenominator,
  };
  const treatment: MeasurementPoint = {
    value: ratesTreatment[input.plan.primaryMetric],
    denominator: treatmentDenominator,
  };

  const denominatorIntegrity =
    controlDenominator !== undefined && treatmentDenominator !== undefined &&
    Number.isSafeInteger(controlDenominator) && Number.isSafeInteger(treatmentDenominator) &&
    controlDenominator > 0 && treatmentDenominator > 0 &&
    controlDenominator === input.evidence.controlDenominator &&
    treatmentDenominator === input.evidence.treatmentDenominator;
  const eligibleEvidence = controlledEvidenceEligible(
    input.evidence,
    input.plan.minimumDenominator,
  ) && denominatorIntegrity;
  const controlRate = ratesControl[input.plan.primaryMetric];
  const powerPlan = controlRate !== undefined && controlRate > 0 && controlRate < 1
    ? requiredSamplePerArm({ baselineRate: controlRate, relativeEffect: input.plan.materialChange })
    : undefined;
  const adequatelyPowered = powerPlan !== undefined &&
    controlDenominator !== undefined && treatmentDenominator !== undefined &&
    powerRequirementMet(powerPlan, controlDenominator, treatmentDenominator);

  if (!eligibleEvidence || !adequatelyPowered || control.value === undefined || treatment.value === undefined) {
    return {
      id: randomUUID(),
      decisionId: input.plan.decisionId,
      metric: input.plan.primaryMetric,
      baseline: control,
      observed: treatment,
      verdict: "INSUFFICIENT_DATA",
      causalClaimAllowed: false,
      learningEligible: false,
      evaluatedAt: input.evaluatedAt,
    };
  }

  const absoluteChange = treatment.value - control.value;
  const relativeChange = control.value > 0 ? absoluteChange / control.value : undefined;
  const interval = controlledInterval(control, treatment);
  const relativeLow = interval && control.value > 0 ? interval.low / control.value : undefined;
  const relativeHigh = interval && control.value > 0 ? interval.high / control.value : undefined;
  const threshold = input.plan.materialChange;

  let verdict: DecisionOutcome["verdict"] = "NO_CLEAR_CHANGE";
  if (relativeLow !== undefined && relativeLow >= threshold) verdict = "IMPROVED";
  if (relativeHigh !== undefined && relativeHigh <= -threshold) verdict = "WORSENED";

  const statisticallyDecisive = verdict === "IMPROVED" || verdict === "WORSENED";
  return {
    id: randomUUID(),
    decisionId: input.plan.decisionId,
    metric: input.plan.primaryMetric,
    baseline: control,
    observed: treatment,
    absoluteChange,
    relativeChange,
    verdict,
    causalClaimAllowed: statisticallyDecisive,
    learningEligible: statisticallyDecisive,
    evaluatedAt: input.evaluatedAt,
  };
}
