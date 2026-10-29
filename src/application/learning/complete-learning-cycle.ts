import type { ISODateTime, UUID } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import { evaluateOutcome, type MeasurementPoint } from "./outcome-evaluator.js";
import { updateLearningEvidence } from "./evidence-learning.js";

export async function completeLearningCycle(input: {
  store: LearningStore;
  outcomeId: UUID;
  decisionId: UUID;
  hypothesisKey: string;
  metric: string;
  baseline: MeasurementPoint;
  observed: MeasurementPoint;
  evaluatedAt: ISODateTime;
  learningEligible?: boolean;
}): Promise<void> {
  const outcome = evaluateOutcome({
    id: input.outcomeId,
    decisionId: input.decisionId,
    metric: input.metric,
    baseline: input.baseline,
    observed: input.observed,
    evaluatedAt: input.evaluatedAt,
    learningEligible: false,
  });

  await input.store.saveOutcome(outcome);

  if (outcome.verdict === "INSUFFICIENT_DATA" || !outcome.learningEligible) return;

  const previous = await input.store.getLearningEvidence(input.hypothesisKey);
  const next = updateLearningEvidence(previous, input.hypothesisKey, outcome);
  await input.store.saveLearningEvidence(next);
}
