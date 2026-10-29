import type { Decision, ISODateTime, UUID } from "../../domain/model.js";
import type { DecisionJournalEntry } from "../../application/learning/decision-journal.js";
import type { DecisionOutcome } from "../../application/learning/outcome-evaluator.js";
import type { LearningEvidence } from "../../application/learning/evidence-learning.js";

export interface ExperimentRecord {
  id: UUID;
  decisionId: UUID;
  listingId: UUID;
  hypothesisKey: string;
  status: "PLANNED" | "RUNNING" | "COMPLETED" | "CANCELLED";
  changedFactor: string;
  design?: "BEFORE_AFTER" | "CONTROLLED";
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
}
