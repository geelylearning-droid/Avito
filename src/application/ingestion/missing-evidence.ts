import type { ISODateTime } from "../../domain/model.js";

export interface MissingEvidence {
  externalItemId: string;
  consecutiveCompleteMisses: number;
  firstMissedAt: ISODateTime;
  lastMissedAt: ISODateTime;
}

export function registerCompleteMiss(
  previous: MissingEvidence | undefined,
  externalItemId: string,
  observedAt: ISODateTime,
): MissingEvidence {
  if (!previous) {
    return {
      externalItemId,
      consecutiveCompleteMisses: 1,
      firstMissedAt: observedAt,
      lastMissedAt: observedAt,
    };
  }

  return {
    ...previous,
    consecutiveCompleteMisses: previous.consecutiveCompleteMisses + 1,
    lastMissedAt: observedAt,
  };
}

export function absenceIsConfirmed(
  evidence: MissingEvidence,
  requiredCompleteMisses = 2,
): boolean {
  return evidence.consecutiveCompleteMisses >= requiredCompleteMisses;
}
