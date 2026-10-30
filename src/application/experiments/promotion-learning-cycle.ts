import { randomUUID } from "node:crypto";
import type { ISODateTime, UUID } from "../../domain/model.js";
import type { PromotionPattern } from "./pattern-knowledge.js";
import { patternFromPromotionEvaluation, refreshPatternStatus } from "./pattern-knowledge.js";
import {
  buildPromotionExperiment,
  evaluatePromotionExperiment,
  type ExperimentEvaluation,
  type PromotionEconomicObservation,
  type PromotionExperiment,
} from "./promotion-experiment.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";

export interface RegisterPromotionExperimentInput {
  actionPlanId: UUID;
  decisionId: UUID;
  treatmentListingIds: readonly UUID[];
  controlListingIds: readonly UUID[];
  scopeKey?: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  createdAt: ISODateTime;
  minimumRelativeLift?: number;
}

export async function registerPromotionExperiment(
  store: LearningStore,
  input: RegisterPromotionExperimentInput,
): Promise<PromotionExperiment> {
  const experiment = buildPromotionExperiment(input);
  await store.savePromotionExperiment(experiment);
  return experiment;
}

export async function recordPromotionObservation(
  store: LearningStore,
  experimentId: UUID,
  observation: PromotionEconomicObservation,
): Promise<void> {
  const experiment = await store.getPromotionExperiment(experimentId);
  if (!experiment) throw new Error("Promotion experiment is not registered");
  if (observation.observedAt < experiment.measurementWindow.startsAt || observation.observedAt > experiment.measurementWindow.endsAt) {
    throw new Error("Promotion observation is outside the registered measurement window");
  }
  const expectedGroup = experiment.treatmentListingIds.includes(observation.listingId)
    ? "TREATMENT"
    : experiment.controlListingIds.includes(observation.listingId)
      ? "CONTROL"
      : undefined;
  if (!expectedGroup || expectedGroup !== observation.group) {
    throw new Error("Promotion observation does not match the registered experiment arm");
  }
  await store.savePromotionObservation(experimentId, observation);
}

export async function evaluateAndPersistPromotionExperiment(input: {
  store: LearningStore;
  experimentId: UUID;
  now: ISODateTime;
}): Promise<{ evaluation: ExperimentEvaluation; pattern: PromotionPattern }> {
  const experiment = await input.store.getPromotionExperiment(input.experimentId);
  if (!experiment) throw new Error("Promotion experiment is not registered");

  const observations = await input.store.getPromotionObservations(input.experimentId);
  const evaluation = evaluatePromotionExperiment(experiment, observations, input.now);
  await input.store.savePromotionEvaluation(evaluation, input.now);

  const existing = await input.store.getPromotionPattern(experiment.id);
  const pattern = patternFromPromotionEvaluation(
    evaluation,
    input.now,
    existing?.id ?? randomUUID(),
    30,
    experiment.scopeKey,
  );
  const refreshed = refreshPatternStatus(pattern, input.now);
  await input.store.savePromotionPattern(refreshed);

  if (evaluation.status !== experiment.status) {
    await input.store.savePromotionExperiment({ ...experiment, status: evaluation.status });
  }

  return { evaluation, pattern: refreshed };
}
