import { createHash } from "node:crypto";
import {
  validatePropertyPassportDraft,
  type PassportScope,
  type PropertyPassportDraft,
  type PropertyPassportVersion,
} from "../../domain/property-passport.js";
import { extractDocxDocument } from "../../integrations/property-collector/docx-document-extractor.js";
import {
  mapDocxToPassportCandidates,
  type DocxPassportMapping,
} from "../../integrations/property-collector/docx-passport-candidate-adapter.js";
import type {
  PostgresPropertyPassportStore,
  SavePropertyPassportVersionResult,
} from "../../infrastructure/db/postgres-property-passport-store.js";

export interface IngestDocxIntoPassportInput {
  passport: PropertyPassportDraft;
  sourceId: string;
  versionNumber: number;
  fileName: string;
  uploadedBy: string;
  bytes: Uint8Array;
  mappings: readonly DocxPassportMapping[];
  capturedAt: string;
  createId: (kind: "artifact" | "version" | "evidence" | "fact") => string;
}

export interface IngestDocxIntoPassportResult {
  passport: PropertyPassportDraft;
  version: PropertyPassportVersion;
  validation: ReturnType<typeof validatePropertyPassportDraft>;
  extraction: Awaited<ReturnType<typeof extractDocxDocument>>;
  mapping: ReturnType<typeof mapDocxToPassportCandidates>;
  persistence: SavePropertyPassportVersionResult;
}

type PassportStorePort = Pick<PostgresPropertyPassportStore, "saveVersion">;

function subjectExists(passport: PropertyPassportDraft, scope: PassportScope, subjectId: string): boolean {
  if (scope === "COMPLEX") return passport.complex.id === subjectId;
  if (scope === "BUILDING") return passport.buildings.some((building) => building.id === subjectId);
  return passport.lots.some((lot) => lot.id === subjectId);
}

/**
 * Ingests an operator-supplied DOCX into a new immutable DRAFT passport version.
 * The manager selects every fact locator and target scope; all mapped values
 * remain CANDIDATE until separately reviewed.
 */
export async function ingestDocxIntoPassport(
  input: IngestDocxIntoPassportInput,
  store: PassportStorePort,
): Promise<IngestDocxIntoPassportResult> {
  if (!Number.isSafeInteger(input.versionNumber) || input.versionNumber < 1) {
    throw new Error("A positive passport version number is required.");
  }
  if (!input.fileName.trim() || !input.fileName.toLowerCase().endsWith(".docx")) {
    throw new Error("Upload a DOCX file with a .docx filename.");
  }
  if (!input.uploadedBy.trim()) throw new Error("An authenticated uploader is required.");
  if (input.mappings.length > 200) throw new Error("No more than 200 explicit DOCX fact mappings are allowed.");

  const source = input.passport.sources.find((item) => item.id === input.sourceId);
  const approvedDocumentSource = source?.kind === "PROJECT_DOCUMENT" &&
    source.authority === "OFFICIAL_PROJECT_DOCUMENT";
  const operatorSource = source?.kind === "OPERATOR" &&
    source.authority === "OPERATOR_CONFIRMATION";
  if (!source || source.accessStatus !== "ALLOWED" || (!approvedDocumentSource && !operatorSource)) {
    throw new Error("DOCX uploads require an ALLOWED registered PROJECT_DOCUMENT or OPERATOR source with matching authority.");
  }

  for (const mapping of input.mappings) {
    if (!mapping.locator.trim() || !mapping.fieldKey.trim() || !mapping.subjectId.trim()) {
      throw new Error("Every DOCX mapping requires locator, field key and subject ID.");
    }
    if (!["COMPLEX", "BUILDING", "LOT"].includes(mapping.scope)) {
      throw new Error("DOCX mapping scope must be COMPLEX, BUILDING or LOT.");
    }
    if (!subjectExists(input.passport, mapping.scope, mapping.subjectId)) {
      throw new Error(`DOCX mapping subject ${mapping.subjectId} does not exist in scope ${mapping.scope}.`);
    }
  }

  const extraction = await extractDocxDocument(input.bytes);
  const artifactId = input.createId("artifact");
  if (input.passport.artifacts.some((artifact) => artifact.id === artifactId)) {
    throw new Error("Generated DOCX artifact ID already exists in the passport.");
  }
  const artifact = {
    id: artifactId,
    sourceId: input.sourceId,
    storageRef: `passport-upload:${artifactId}`,
    mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sha256: createHash("sha256").update(input.bytes).digest("hex"),
    byteSize: input.bytes.byteLength,
    capturedAt: input.capturedAt,
  };

  const mapping = mapDocxToPassportCandidates(
    extraction,
    input.mappings,
    {
      sourceId: input.sourceId,
      artifactId,
      observedAt: input.capturedAt,
      createId: (kind) => input.createId(kind),
    },
  );
  const passport: PropertyPassportDraft = {
    ...input.passport,
    artifacts: [...input.passport.artifacts, artifact],
    evidence: [...input.passport.evidence, ...mapping.evidence],
    facts: [...input.passport.facts, ...mapping.factCandidates],
  };
  const validation = validatePropertyPassportDraft(passport);
  if (validation.status === "BLOCKED") {
    throw new Error("DOCX ingestion produced a passport draft with blocking validation issues.");
  }

  const version: PropertyPassportVersion = {
    id: input.createId("version"),
    passportId: passport.passportId,
    version: input.versionNumber,
    status: "DRAFT",
    snapshot: passport,
    createdAt: input.capturedAt,
    createdBy: input.uploadedBy,
  };
  const persistence = await store.saveVersion({
    version,
    rawArtifacts: [{
      artifactId,
      content: input.bytes,
      fileName: input.fileName,
      uploadedBy: input.uploadedBy,
    }],
  });

  return { passport, version, validation, extraction, mapping, persistence };
}
