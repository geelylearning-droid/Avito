import type { PropertyPassportDraft, PropertyPassportVersion, PassportSource, PassportValidationReport } from "../../domain/property-passport.js";
import {
  collectDeveloperSiteCandidates,
  type DeveloperCollectorOptions,
} from "../../integrations/property-collector/collect-developer-site.js";
import { mergeDeveloperCollectionIntoPassport } from "../../integrations/property-collector/merge-collection-into-passport.js";
export interface PropertyPassportVersionStore {
  saveVersion(input: {
    version: PropertyPassportVersion;
    rawArtifacts: readonly { artifactId: string; content: Uint8Array }[];
  }): Promise<{
    versionId: string;
    passportId: string;
    version: number;
    artifactCount: number;
    validation: PassportValidationReport;
  }>;
}

export interface IngestDeveloperSiteInput {
  seedUrl: string;
  passport: PropertyPassportDraft;
  source: PassportSource;
  observedAt: string;
  versionId: string;
  versionNumber: number;
  createdBy: string;
  assignPage: DeveloperCollectorOptions["assignPage"];
  createId: DeveloperCollectorOptions["createId"];
  maxHtmlPages?: number;
  fetchOptions?: DeveloperCollectorOptions["fetchOptions"];
}

export interface IngestDeveloperSiteResult {
  passport: PropertyPassportDraft;
  collection: Awaited<ReturnType<typeof collectDeveloperSiteCandidates>>;
  passportValidation: ReturnType<typeof mergeDeveloperCollectionIntoPassport>["validation"];
  persistence: Awaited<ReturnType<PropertyPassportVersionStore["saveVersion"]>>;
}

/**
 * Application workflow: collect from an approved source, merge sourced
 * candidates into the existing passport draft, then persist an immutable DRAFT
 * version and raw HTML evidence. It never approves or publishes a listing.
 */
export async function ingestDeveloperSiteIntoPassport(
  input: IngestDeveloperSiteInput,
  store: PropertyPassportVersionStore,
): Promise<IngestDeveloperSiteResult> {
  if (!input.versionId.trim() || !Number.isSafeInteger(input.versionNumber) ||
      input.versionNumber < 1 || !input.createdBy.trim()) {
    throw new Error("A version ID, positive version number and creator are required.");
  }

  const collection = await collectDeveloperSiteCandidates(input.seedUrl, {
    source: input.source,
    observedAt: input.observedAt,
    assignPage: input.assignPage,
    createId: input.createId,
    ...(input.maxHtmlPages !== undefined ? { maxHtmlPages: input.maxHtmlPages } : {}),
    ...(input.fetchOptions ? { fetchOptions: input.fetchOptions } : {}),
  });
  const merged = mergeDeveloperCollectionIntoPassport(input.passport, collection);
  const version: PropertyPassportVersion = {
    id: input.versionId,
    passportId: merged.passport.passportId,
    version: input.versionNumber,
    status: "DRAFT",
    snapshot: merged.passport,
    createdAt: input.observedAt,
    createdBy: input.createdBy,
  };
  const persistence = await store.saveVersion({
    version,
    rawArtifacts: collection.rawArtifacts,
  });

  return {
    passport: merged.passport,
    collection,
    passportValidation: merged.validation,
    persistence,
  };
}
