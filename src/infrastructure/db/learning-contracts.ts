import type { Decision, ISODateTime, UUID } from "../../domain/model.js";
import type { DecisionJournalEntry } from "../../application/learning/decision-journal.js";
import type { DecisionOutcome } from "../../application/learning/outcome-evaluator.js";
import type { LearningEvidence } from "../../application/learning/evidence-learning.js";
import type { ControlledAssignment } from "../../application/experiments/experiment-planner.js";
import type { ControlledExposure, ControlledUnitContext } from "../../application/experiments/controlled-evidence.js";
import type { PromotionEconomicObservation, ExperimentEvaluation, PromotionExperiment } from "../../application/experiments/promotion-experiment.js";
import type { PromotionPattern } from "../../application/experiments/pattern-knowledge.js";
import type { PromotionDoseExperiment, PromotionDoseObservation, CausalDoseResponseCurve } from "../../application/experiments/promotion-dose-response.js";

export interface ExperimentRecord {
  id: UUID;
  decisionId: UUID;
  listingId: UUID;
  hypothesisKey: string;
  status: "PLANNED" | "RUNNING" | "COMPLETED" | "CANCELLED";
  changedFactor: string;
  design?: "BEFORE_AFTER" | "CONTROLLED";
  primaryMetric?: string;
  minimumDenominator?: number;
  materialChange?: number;
  controls?: readonly string[];
  baselineFrom?: ISODateTime;
  baselineTo?: ISODateTime;
  experimentFrom?: ISODateTime;
  experimentTo?: ISODateTime;
  controlNotes: Record<string, unknown>;
}

export interface LearningStore {
  saveDecision(decision: Decision): Promise<void>;
  appendJournal(entry: DecisionJournalEntry): Promise<void>;
  saveOutcome(outcome: DecisionOutcome): Promise<void>;
  getLearningEvidence(hypothesisKey: string): Promise<LearningEvidence | undefined>;
  saveLearningEvidence(evidence: LearningEvidence): Promise<void>;
  saveExperiment(experiment: ExperimentRecord): Promise<void>;
  getExperiment(experimentId: UUID): Promise<ExperimentRecord | undefined>;
  saveControlledAssignment(assignment: ControlledAssignment): Promise<void>;
  saveControlledExposure(exposure: ControlledExposure): Promise<void>;
  getControlledAssignments(experimentId: UUID): Promise<ControlledAssignment[]>;
  getControlledExposures(experimentId: UUID): Promise<ControlledExposure[]>;
  saveControlledUnitContext(context: ControlledUnitContext): Promise<void>;
  getControlledUnitContexts(experimentId: UUID): Promise<ControlledUnitContext[]>;
  savePromotionExperiment(experiment: PromotionExperiment): Promise<void>;
  getPromotionExperiment(experimentId: UUID): Promise<PromotionExperiment | undefined>;
  savePromotionObservation(experimentId: UUID, observation: PromotionEconomicObservation): Promise<void>;
  getPromotionObservations(experimentId: UUID): Promise<PromotionEconomicObservation[]>;
  savePromotionEvaluation(evaluation: ExperimentEvaluation, evaluatedAt: ISODateTime): Promise<void>;
  getPromotionEvaluation(experimentId: UUID): Promise<{ evaluation: ExperimentEvaluation; evaluatedAt: ISODateTime } | undefined>;
  savePromotionPattern(pattern: PromotionPattern): Promise<void>;
  getPromotionPattern(experimentId: UUID): Promise<PromotionPattern | undefined>;
  listValidatedPromotionPatterns(now: ISODateTime): Promise<PromotionPattern[]>;
  savePromotionDoseExperiment(experiment: PromotionDoseExperiment): Promise<void>;
  markPromotionDoseExperimentRunning(experimentId: UUID, startedAt: ISODateTime): Promise<boolean>;
  getPromotionDoseExperiment(experimentId: UUID): Promise<PromotionDoseExperiment | undefined>;
  listPromotionDoseExperiments(scopeKey?: string, statuses?: readonly PromotionDoseExperiment["status"][]): Promise<PromotionDoseExperiment[]>;
  savePromotionDoseObservation(experimentId: UUID, observation: PromotionDoseObservation): Promise<void>;
  getPromotionDoseObservations(experimentId: UUID): Promise<PromotionDoseObservation[]>;
  savePromotionDoseEvaluation(experimentId: UUID, evaluation: CausalDoseResponseCurve, evaluatedAt: ISODateTime): Promise<void>;
  getPromotionDoseEvaluation(experimentId: UUID): Promise<{ evaluation: CausalDoseResponseCurve; evaluatedAt: ISODateTime } | undefined>;
  listValidatedPromotionDoseCurves(now: ISODateTime): Promise<CausalDoseResponseCurve[]>;
  listPromotionDoseEvaluationHistory(): Promise<Array<{ experimentId: UUID; evaluation: CausalDoseResponseCurve; evaluatedAt: ISODateTime }>>;
}
