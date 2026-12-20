import {
  validatePropertyPassportDraft,
  type PassportScope,
  type PropertyPassportDraft,
  type PropertyPassportVersion,
} from "../../domain/property-passport.js";
import { extractDocxDocument, type EditableDocumentExtraction } from "../../integrations/property-collector/docx-document-extractor.js";
import { extractRtfDocument } from "../../integrations/property-collector/rtf-document-extractor.js";
import { mapPassportFactKey } from "../../integrations/property-collector/passport-candidate-adapter.js";
import {
  mapDocxToPassportCandidates,
  type DocxPassportMapping,
} from "../../integrations/property-collector/docx-passport-candidate-adapter.js";
import type {
  PostgresPropertyPassportStore,
  SavePropertyPassportVersionResult,
} from "../../infrastructure/db/postgres-property-passport-store.js";

export interface MapStoredDocxIntoPassportInput {
  passport: PropertyPassportDraft;
  artifactId: string;
  versionNumber: number;
  uploadedBy: string;
  mappings: readonly DocxPassportMapping[];
  createdAt: string;
  createId: (kind: "version" | "evidence" | "fact") => string;
}

export interface MapStoredDocxIntoPassportResult {
  passport: PropertyPassportDraft;
  version: PropertyPassportVersion;
  validation: ReturnType<typeof validatePropertyPassportDraft>;
  extraction: EditableDocumentExtraction;
  mapping: ReturnType<typeof mapDocxToPassportCandidates>;
  persistence: SavePropertyPassportVersionResult;
}

type PassportStorePort = Pick<PostgresPropertyPassportStore, "getUploadArtifact" | "saveVersion">;

function subjectExists(passport: PropertyPassportDraft, scope: PassportScope, subjectId: string): boolean {
  if (scope === "COMPLEX") return passport.complex.id === subjectId;
  if (scope === "BUILDING") return passport.buildings.some((building) => building.id === subjectId);
  return passport.lots.some((lot) => lot.id === subjectId);
}

/** Re-extracts an already stored editable document and persists a new DRAFT with explicit mappings. */
export async function mapStoredDocxIntoPassport(
  input: MapStoredDocxIntoPassportInput,
  store: PassportStorePort,
): Promise<MapStoredDocxIntoPassportResult> {
  if (!Number.isSafeInteger(input.versionNumber) || input.versionNumber < 1) {
    throw new Error("A positive passport version number is required.");
  }
  if (!input.uploadedBy.trim()) throw new Error("An authenticated reviewer is required.");
  if (input.mappings.length < 1 || input.mappings.length > 200) {
    throw new Error("Provide between 1 and 200 explicit document fact mappings.");
  }

  const stored = await store.getUploadArtifact(input.passport.passportId, input.artifactId);
  if (!stored) throw new Error("Stored editable-document artifact was not found for this passport.");
  const artifact = input.passport.artifacts.find((item) => item.id === input.artifactId);
  if (!artifact || artifact.sourceId !== stored.sourceId ||
      artifact.mediaType !== stored.mediaType || artifact.sha256 !== stored.sha256 ||
      artifact.byteSize !== stored.byteSize || artifact.storageRef !== `artifact:${stored.artifactId}`) {
    throw new Error("Passport snapshot artifact metadata does not match the stored document bytes.");
  }
  const source = input.passport.sources.find((item) => item.id === stored.sourceId);
  if (!source || source.kind !== "OPERATOR" || source.authority !== "OPERATOR_CONFIRMATION" ||
      source.accessStatus !== "ALLOWED") {
    throw new Error("Stored editable document must belong to an ALLOWED OPERATOR source.");
  }

  for (const mapping of input.mappings) {
    if (!mapping.locator.trim() || !mapping.fieldKey.trim() || !mapping.subjectId.trim() ||
        !["COMPLEX", "BUILDING", "LOT"].includes(mapping.scope) ||
        !subjectExists(input.passport, mapping.scope, mapping.subjectId)) {
      throw new Error("Every document mapping must point to a valid existing passport subject and locator.");
    }
  }

  const isRtf = stored.mediaType === "application/rtf" || stored.mediaType === "text/rtf";
  if (!isRtf && stored.mediaType !== "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    throw new Error("Stored artifact is not a supported editable document.");
  }
  const extraction = isRtf ? await extractRtfDocument(stored.content) : await extractDocxDocument(stored.content);
  const evidenceById = new Map(input.passport.evidence.map((item) => [item.id, item]));
  const existingMappings = new Set(input.passport.facts.flatMap((fact) => {
    const evidence = evidenceById.get(fact.evidenceId);
    return evidence?.artifactId === stored.artifactId
      ? [[evidence.locator, fact.factKey, fact.scope, fact.subjectId].join("|")]
      : [];
  }));
  const repeated: Array<{ locator: string; reason: string }> = [];
  const newMappings = input.mappings.filter((item) => {
    try {
      const factKey = mapPassportFactKey(item.fieldKey, item.scope);
      const identity = [item.locator, factKey, item.scope, item.subjectId].join("|");
      if (existingMappings.has(identity)) {
        repeated.push({ locator: item.locator, reason: "This document location is already mapped to the same passport fact in an earlier version." });
        return false;
      }
    } catch {
      // Preserve unsupported-key diagnostics from the canonical mapping adapter.
    }
    return true;
  });
  const mapping = mapDocxToPassportCandidates(extraction, newMappings, {
    sourceId: stored.sourceId,
    artifactId: stored.artifactId,
    observedAt: stored.uploadedAt,
    createId: (kind) => input.createId(kind),
  });
  mapping.skipped.unshift(...repeated);
  if (mapping.factCandidates.length === 0) {
    throw new Error("No new valid document mappings were produced. Check the selected locations and field keys.");
  }
  const passport: PropertyPassportDraft = {
    ...input.passport,
    evidence: [...input.passport.evidence, ...mapping.evidence],
    facts: [...input.passport.facts, ...mapping.factCandidates],
  };
  const validation = validatePropertyPassportDraft(passport);
  if (validation.status === "BLOCKED") {
    throw new Error("Document mapping produced a passport draft with blocking validation issues.");
  }

  const version: PropertyPassportVersion = {
    id: input.createId("version"),
    passportId: passport.passportId,
    version: input.versionNumber,
    status: "DRAFT",
    snapshot: passport,
    createdAt: input.createdAt,
    createdBy: input.uploadedBy,
  };
  const persistence = await store.saveVersion({ version, rawArtifacts: [] });
  return { passport, version, validation, extraction, mapping, persistence };
}

/** Generic editable-document mapping entry point; supports stored DOCX and RTF artifacts. */
export const mapStoredEditableDocumentIntoPassport = mapStoredDocxIntoPassport;
export type MapStoredEditableDocumentInput = MapStoredDocxIntoPassportInput;
export type MapStoredEditableDocumentResult = MapStoredDocxIntoPassportResult;
