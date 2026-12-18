import {
  validatePropertyPassportDraft,
  type PropertyPassportDraft,
  type PassportValidationReport,
} from "../../domain/property-passport.js";
import type { DeveloperCollectionResult } from "./collect-developer-site.js";

export interface PassportCollectionMergeResult {
  passport: PropertyPassportDraft;
  validation: PassportValidationReport;
}

/**
 * Applies a collector result to a draft passport without promoting any fact.
 * Existing source registration and globally unique record IDs are required.
 */
export function mergeDeveloperCollectionIntoPassport(
  passport: PropertyPassportDraft,
  collection: DeveloperCollectionResult,
): PassportCollectionMergeResult {
  const sourceIds = new Set(passport.sources.map((source) => source.id));
  const collectionSourceIds = new Set([
    ...collection.artifacts.map((item) => item.sourceId),
    ...collection.evidence.map((item) => item.sourceId),
    ...collection.factCandidates.map((item) => item.sourceId),
  ]);
  if (collectionSourceIds.size > 1 || [...collectionSourceIds].some((id) => !sourceIds.has(id))) {
    throw new Error("Every collected artifact, evidence record and fact must use one source already registered in the passport.");
  }

  const assertNoCollision = (
    existing: readonly { id: string }[],
    incoming: readonly { id: string }[],
    label: string,
  ) => {
    const ids = new Set(existing.map((item) => item.id));
    for (const item of incoming) {
      if (!item.id.trim() || ids.has(item.id)) {
        throw new Error(`Collected ${label} ID is blank or already exists: ${item.id}`);
      }
      ids.add(item.id);
    }
  };

  assertNoCollision(passport.artifacts, collection.artifacts, "artifact");
  assertNoCollision(passport.evidence, collection.evidence, "evidence");
  assertNoCollision(passport.facts, collection.factCandidates, "fact");

  const merged: PropertyPassportDraft = {
    ...passport,
    artifacts: [...passport.artifacts, ...collection.artifacts],
    evidence: [...passport.evidence, ...collection.evidence],
    facts: [...passport.facts, ...collection.factCandidates],
  };
  return {
    passport: merged,
    validation: validatePropertyPassportDraft(merged),
  };
}
