import { randomUUID } from "node:crypto";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { evidenceStrength, updateLearningEvidence, type LearningEvidence } from "../learning/evidence-learning.js";
import type { LearningStore, ExperimentRecord } from "../../infrastructure/db/learning-contracts.js";
import { evaluateControlledExperiment, evaluateExperiment } from "./experiment-evaluator.js";
import type { ExperimentPlan, ControlledExperimentEvidence, ControlledAssignment } from "./experiment-planner.js";
import { deriveControlledEvidence, type ControlledExposure } from "./controlled-evidence.js";
import type { Property } from "../../domain/model.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../learning/contextual-hypothesis.js";

function funnelDenominator(snapshot: FunnelSnapshot, stage: ExperimentPlan["primaryMetric"]): number {
  switch (stage) {
    case "IMPRESSION_TO_VIEW": return snapshot.impressions ?? 0;
    case "VIEW_TO_CONTACT": return snapshot.views ?? 0;
    case "CONTACT_TO_QUALIFIED": return snapshot.contacts ?? 0;
    case "QUALIFIED_TO_VIEWING": return snapshot.qualifiedLeads ?? 0;
    case "VIEWING_TO_RESERVATION": return snapshot.viewings ?? 0;
    case "RESERVATION_TO_DEAL": return snapshot.reservations ?? 0;
  }
}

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
  const stored = await input.store.getExperiment(input.plan.id);
  const callerMatchesRegistration = stored !== undefined && input.plan.decisionId === stored.decisionId && input.plan.listingId === stored.listingId;
  const trustedPlan: ExperimentPlan | undefined = stored && callerMatchesRegistration &&
    stored.design && stored.primaryMetric && stored.minimumDenominator && stored.materialChange &&
    stored.baselineFrom && stored.baselineTo && stored.experimentFrom && stored.experimentTo
    ? {
        ...input.plan,
        decisionId: stored.decisionId,
        listingId: stored.listingId,
        hypothesisKey: stored.hypothesisKey,
        factor: stored.changedFactor as ExperimentPlan["factor"],
        stage: stored.primaryMetric as ExperimentPlan["stage"],
        primaryMetric: stored.primaryMetric as ExperimentPlan["primaryMetric"],
        design: stored.design,
        minimumDenominator: stored.minimumDenominator,
        materialChange: stored.materialChange,
        controls: [...(stored.controls ?? [])],
        baselineFrom: stored.baselineFrom,
        baselineTo: stored.baselineTo,
        testFrom: stored.experimentFrom,
        testTo: stored.experimentTo,
        mutationAllowed: false,
      }
    : undefined;
  const plan = trustedPlan ?? input.plan;
  const trustedRegistration = trustedPlan !== undefined;
  const isControlled = plan.design === "CONTROLLED";
  const evaluatedAtMs = Date.parse(input.evaluatedAt);
  const testToMs = Date.parse(plan.testTo);
  const evaluationWindowClosed = Number.isFinite(evaluatedAtMs) && Number.isFinite(testToMs) && evaluatedAtMs >= testToMs;
  const controlledEvidence = isControlled
    ? deriveControlledEvidence({
        experimentId: plan.id,
        assignments: await input.store.getControlledAssignments(plan.id),
        exposures: await input.store.getControlledExposures(plan.id),
        contexts: await input.store.getControlledUnitContexts(plan.id),
        testFrom: plan.testFrom,
        testTo: plan.testTo,
        controlDenominator: input.control ? funnelDenominator(input.control, plan.primaryMetric) : 0,
        treatmentDenominator: input.treatment ? funnelDenominator(input.treatment, plan.primaryMetric) : 0,
      }).evidence
    : undefined;

  const outcome = !trustedRegistration || !evaluationWindowClosed
    ? {
        id: randomUUID(),
        decisionId: plan.decisionId,
        metric: plan.primaryMetric,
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
          plan,
          control: input.control,
          treatment: input.treatment,
          evidence: controlledEvidence,
          evaluatedAt: input.evaluatedAt,
        })
      : {
          id: randomUUID(),
          decisionId: plan.decisionId,
          metric: plan.primaryMetric,
          baseline: {},
          observed: {},
          verdict: "INSUFFICIENT_DATA" as const,
          causalClaimAllowed: false,
          learningEligible: false,
          evaluatedAt: input.evaluatedAt,
        }
    : evaluateExperiment({
        plan,
        baseline: input.baseline,
        observed: input.observed,
        evaluatedAt: input.evaluatedAt,
      });

  await input.store.saveOutcome(outcome);
  await input.store.saveExperiment(experimentRecord(
    plan,
    trustedRegistration && evaluationWindowClosed ? "COMPLETED" : "RUNNING",
    controlledEvidence,
  ));

  if (outcome.verdict === "INSUFFICIENT_DATA" || !outcome.learningEligible) return { verdict: outcome.verdict };

  const globalKey = globalHypothesisKey(plan.stage, plan.factor);
  const previousGlobal = await input.store.getLearningEvidence(globalKey);
  const nextGlobal = updateLearningEvidence(previousGlobal, globalKey, outcome);
  await input.store.saveLearningEvidence(nextGlobal);

  let primary = nextGlobal;
  if (input.property) {
    const contextKey = contextualHypothesisKey(plan.stage, plan.factor, input.property);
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
