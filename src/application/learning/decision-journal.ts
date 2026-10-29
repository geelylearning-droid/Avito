import type { Decision, ISODateTime, UUID } from "../../domain/model.js";

export type DecisionDisposition =
  | "PROPOSED"
  | "ACCEPTED"
  | "REJECTED"
  | "EXPIRED"
  | "MEASURING"
  | "EVALUATED";

export interface DecisionJournalEntry {
  id: UUID;
  decision: Decision;
  disposition: DecisionDisposition;
  actor?: string;
  reason?: string;
  decidedAt?: ISODateTime;
  measurementStartedAt?: ISODateTime;
  evaluatedAt?: ISODateTime;
}

export function acceptDecision(
  entry: DecisionJournalEntry,
  actor: string,
  decidedAt: ISODateTime,
): DecisionJournalEntry {
  if (entry.disposition !== "PROPOSED") {
    throw new Error("Only proposed decisions can be accepted");
  }
  return { ...entry, disposition: "ACCEPTED", actor, decidedAt };
}

export function rejectDecision(
  entry: DecisionJournalEntry,
  actor: string,
  reason: string,
  decidedAt: ISODateTime,
): DecisionJournalEntry {
  if (entry.disposition !== "PROPOSED") {
    throw new Error("Only proposed decisions can be rejected");
  }
  return { ...entry, disposition: "REJECTED", actor, reason, decidedAt };
}

export function startMeasurement(
  entry: DecisionJournalEntry,
  startedAt: ISODateTime,
): DecisionJournalEntry {
  if (entry.disposition !== "ACCEPTED") {
    throw new Error("Measurement requires an accepted decision");
  }
  return { ...entry, disposition: "MEASURING", measurementStartedAt: startedAt };
}
