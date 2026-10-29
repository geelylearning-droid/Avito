import { randomUUID } from "node:crypto";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { evidenceStrength, updateLearningEvidence, type LearningEvidence } from "../learning/evidence-learning.js";
import type { LearningStore, ExperimentRecord } from "../../infrastructure/db/learning-contracts.js";
import { evaluateControlledExperiment, evaluateExperiment } from "./experiment-evaluator.js";
import type { ExperimentPlan, ControlledExperimentEvidence, ControlledAssignment } from "./experiment-planner.js";
import { deriveControlledEvidence, type ControlledExposure } from "./controlled-evidence.js";
import type { Property } from "../../domain/model.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../learning/contextual-hypothesis.js";

export interface ExperimentLearningResult {
  verdict: "IMPROVED" | "WORSENED" | "NO_CLEAR_CHANGE" | "INSUFFICIENT_DATA";
  evidence?: LearningEvidence;
  evidenceStrength?: "INSUFFICIENT" | "EARLY" | "REPEATED";
}

export function experimentRecord(
  plan: ExperimentPlan,
  status: ExperimentRecord["status"],
  controlledEvidence?: ControlledExperimentEvidence,
): ExperimentRecord {
  return {
    id: plan.id,
    decisionId: plan.decisionId,
    listingId: plan.listingId,
    hypothesisKey: plan.hypothesisKey,
    status,
    changedFactor: plan.factor,
    design: plan.design,
    primaryMetric: plan.primaryMetric,
    minimumDenominator: plan.minimumDenominator,
    materialChange: plan.materialChange,
    controls: plan.controls,
    baselineFrom: plan.baselineFrom,
    baselineTo: plan.baselineTo,
    experimentFrom: plan.testFrom,
    experimentTo: plan.testTo,
    controlNotes: {
      stage: plan.stage,
      primaryMetric: plan.primaryMetric,
      minimumDenominator: plan.minimumDenominator,
      materialChange: plan.materialChange,
      controls: plan.controls,
      mutationAllowed: plan.mutationAllowed,
      design: plan.design,
      ...(controlledEvidence ? { controlledEvidence } : {}),
    },
  };
}

export async function registerExperiment(store: LearningStore, plan: ExperimentPlan): Promise<void> {
  await store.saveExperiment(experimentRecord(plan, "PLANNED"));
}

export async function completeExperimentLearning(input: {
  store: LearningStore;
  plan: ExperimentPlan;
  baseline: FunnelSnapshot;
  observed: FunnelSnapshot;
  evaluatedAt: string;
  property?: Property;
  control?: FunnelSnapshot;
  treatment?: FunnelSnapshot;
  controlledEvidence?: ControlledExperimentEvidence;
  assignments?: readonly ControlledAssignment[];
  exposures?: readonly ControlledExposure[];
}): Promise<ExperimentLearningResult> {
  const isControlled = input.plan.design === "CONTROLLED";
  const evaluatedAtMs = Date.parse(input.evaluatedAt);
  const testToMs = Date.parse(input.plan.testTo);
  const evaluationWindowClosed = Number.isFinite(evaluatedAtMs) && Number.isFinite(testToMs) && evaluatedAtMs >= testToMs;
  const controlledEvidence = isControlled
    ? deriveControlledEvidence({
        experimentId: input.plan.id,
        assignments: await input.store.getControlledAssignments(input.plan.id),
        exposures: await input.store.getControlledExposures(input.plan.id),
        contexts: await input.store.getControlledUnitContexts(input.plan.id),
        testFrom: input.plan.testFrom,
        testTo: input.plan.testTo,
      }).evidence
    : undefined;

  const outcome = !evaluationWindowClosed
    ? {
        id: randomUUID(),
        decisionId: input.plan.decisionId,
        metric: input.plan.primaryMetric,
        baseline: {},
        observed: {},
        verdict: "INSUFFICIENT_DATA" as const,
        causalClaimAllowed: false,
        learningEligible: false,
        evaluatedAt: input.evaluatedAt,
      }
    : isControlled
    ? input.control && input.treatment && controlledEvidence
      ? evaluateControlledExperiment({
          plan: input.plan,
          control: input.control,
          treatment: input.treatment,
          evidence: controlledEvidence,
          evaluatedAt: input.evaluatedAt,
        })
      : {
          id: randomUUID(),
          decisionId: input.plan.decisionId,
          metric: input.plan.primaryMetric,
          baseline: {},
          observed: {},
          verdict: "INSUFFICIENT_DATA" as const,
          causalClaimAllowed: false,
          learningEligible: false,
          evaluatedAt: input.evaluatedAt,
        }
    : evaluateExperiment({
        plan: input.plan,
        baseline: input.baseline,
        observed: input.observed,
        evaluatedAt: input.evaluatedAt,
      });

  await input.store.saveOutcome(outcome);
  await input.store.saveExperiment(experimentRecord(
    input.plan,
    evaluationWindowClosed ? "COMPLETED" : "RUNNING",
    controlledEvidence,
  ));

  if (outcome.verdict === "INSUFFICIENT_DATA" || !outcome.learningEligible) return { verdict: outcome.verdict };

  const globalKey = globalHypothesisKey(input.plan.stage, input.plan.factor);
  const previousGlobal = await input.store.getLearningEvidence(globalKey);
  const nextGlobal = updateLearningEvidence(previousGlobal, globalKey, outcome);
  await input.store.saveLearningEvidence(nextGlobal);

  let primary = nextGlobal;
  if (input.property) {
    const contextKey = contextualHypothesisKey(input.plan.stage, input.plan.factor, input.property);
    const previousContext = await input.store.getLearningEvidence(contextKey);
    const nextContext = updateLearningEvidence(previousContext, contextKey, outcome);
    await input.store.saveLearningEvidence(nextContext);
    primary = nextContext;
  }

  return {
    verdict: outcome.verdict,
    evidence: primary,
    evidenceStrength: evidenceStrength(primary),
  };
}
