import type { PassportFactApplicability, PropertyPassportVersion } from "../../domain/property-passport.js";
import {
  updatePassportFactApplicability,
  type ApplicabilityDecision,
} from "./update-passport-fact-applicability.js";

export interface PassportApplicabilityVersionStore {
  getLatestVersion(passportId: string): Promise<PropertyPassportVersion | undefined>;
  saveVersion(input: { version: PropertyPassportVersion; rawArtifacts: readonly [] }): Promise<unknown>;
}

export type PersistApplicabilityDecisionResult =
  | { status: "NOT_FOUND" }
  | { status: "CONFLICT"; latestVersion: number }
  | {
      status: "CREATED";
      version: { id: string; version: number; status: "DRAFT" };
      passport: PropertyPassportVersion["snapshot"];
      applicability?: PassportFactApplicability;
      persistence: unknown;
    };

export async function persistPassportApplicabilityDecision(input: {
  store: PassportApplicabilityVersionStore;
  passportId: string;
  expectedVersion: number;
  decision: ApplicabilityDecision;
  reviewerId: string;
  reviewedAt: string;
  createId: () => string;
}): Promise<PersistApplicabilityDecisionResult> {
  const latest = await input.store.getLatestVersion(input.passportId);
  if (!latest) return { status: "NOT_FOUND" };
  if (latest.version !== input.expectedVersion) return { status: "CONFLICT", latestVersion: latest.version };

  const result = updatePassportFactApplicability({
    passport: latest.snapshot,
    decision: input.decision,
    reviewerId: input.reviewerId,
    reviewedAt: input.reviewedAt,
    createId: input.createId,
  });
  const version: PropertyPassportVersion = {
    id: input.createId(),
    passportId: latest.passportId,
    version: latest.version + 1,
    status: "DRAFT" as const,
    snapshot: result.passport,
    createdAt: input.reviewedAt,
    createdBy: input.reviewerId,
  };
  const persistence = await input.store.saveVersion({ version, rawArtifacts: [] });
  return {
    status: "CREATED",
    version: { id: version.id, version: version.version, status: version.status },
    passport: result.passport,
    ...(result.applicability ? { applicability: result.applicability } : {}),
    persistence,
  };
}
