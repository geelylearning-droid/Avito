import type { ISODateTime, UUID } from "../../domain/model.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import {
  buildPromotionDoseExperiment,
  evaluatePromotionDoseExperiment,
  type PromotionDoseExperiment,
  type PromotionDoseObservation,
} from "./promotion-dose-response.js";

export interface RegisterPromotionDoseExperimentInput {
  decisionId: UUID;
  listingIds: readonly UUID[];
  targetSpendsKopecks: { CONTROL: number; LOW: number; MEDIUM: number; HIGH: number };
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  createdAt: ISODateTime;
  scopeKey?: string;
  minimumListingsPerArm?: number;
}

export async function registerPromotionDoseExperiment(
  store: LearningStore,
  input: RegisterPromotionDoseExperimentInput,
): Promise<PromotionDoseExperiment> {
  const experiment = buildPromotionDoseExperiment(input);
  await store.savePromotionDoseExperiment(experiment);
  return experiment;
}

export async function recordPromotionDoseObservation(
  store: LearningStore,
  experimentId: UUID,
  observation: PromotionDoseObservation,
): Promise<void> {
  const experiment = await store.getPromotionDoseExperiment(experimentId);
  if (!experiment) throw new Error("Promotion dose experiment is not registered");
  if (observation.observedAt < experiment.measurementWindow.startsAt || observation.observedAt > experiment.measurementWindow.endsAt) {
    throw new Error("Promotion dose observation is outside the registered measurement window");
  }
  const assignment = experiment.assignments.find((a) => a.listingId === observation.listingId);
  if (!assignment) throw new Error("Promotion dose observation listing is not assigned to the experiment");
  if (assignment.arm !== observation.arm) throw new Error("Promotion dose observation does not match randomized assignment");
  if (assignment.targetSpendKopecks !== observation.spendKopecks) throw new Error("Promotion dose observation spend does not match randomized assignment");
  await store.savePromotionDoseObservation(experimentId, observation);
}

export async function evaluateAndPersistPromotionDoseExperiment(input: {
  store: LearningStore;
  experimentId: UUID;
  now: ISODateTime;
}) {
  const experiment = await input.store.getPromotionDoseExperiment(input.experimentId);
  if (!experiment) throw new Error("Promotion dose experiment is not registered");
  const observations = await input.store.getPromotionDoseObservations(input.experimentId);
  const evaluation = evaluatePromotionDoseExperiment(experiment, observations, input.now);
  await input.store.savePromotionDoseEvaluation(experiment.id, evaluation, input.now);
  if (evaluation.status !== experiment.status) {
    await input.store.savePromotionDoseExperiment({ ...experiment, status: evaluation.status });
  }
  return evaluation;
}
