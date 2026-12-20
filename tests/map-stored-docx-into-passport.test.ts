import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { mapStoredDocxIntoPassport } from "../src/application/property/map-stored-docx-into-passport.js";

const bytes = Buffer.from(
  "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",
  "base64",
);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const uploadedAt = "2026-12-18T13:00:00.000Z";

const passport: PropertyPassportDraft = {
  schemaVersion: "1.0",
  passportId: "passport-docx-map-1",
  createdAt: "2026-12-18T12:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
  buildings: [],
  lots: [],
  sources: [{
    id: "source-1",
    kind: "OPERATOR",
    authority: "OPERATOR_CONFIRMATION",
    evidenceClass: "C",
    title: "Загруженный менеджером документ",
    accessStatus: "ALLOWED",
    registeredAt: "2026-12-18T12:00:00.000Z",
  }],
  artifacts: [{
    id: "artifact-1",
    sourceId: "source-1",
    storageRef: "artifact:artifact-1",
    mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    sha256,
    byteSize: bytes.byteLength,
    capturedAt: uploadedAt,
  }],
  evidence: [],
  facts: [],
  media: [],
};

test("maps an already stored DOCX into a new DRAFT without duplicating its binary artifact", async () => {
  let id = 0;
  let saved: { version: { version: number }; rawArtifacts: readonly unknown[] } | undefined;
  const store = {
    async getUploadArtifact() {
      return {
        artifactId: "artifact-1",
        passportId: passport.passportId,
        sourceId: "source-1",
        fileName: "passport.docx",
        mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        byteSize: bytes.byteLength,
        sha256,
        uploadedBy: "manager-1",
        uploadedAt,
        content: bytes,
      };
    },
    async saveVersion(input: { version: { version: number }; rawArtifacts: readonly unknown[] }) {
      saved = input;
      return {
        versionId: "version-2",
        passportId: passport.passportId,
        version: 2,
        artifactCount: 0,
        validation: { status: "NEEDS_REVIEW" as const, issues: [] },
      };
    },
  };
  const result = await mapStoredDocxIntoPassport({
    passport,
    artifactId: "artifact-1",
    versionNumber: 2,
    uploadedBy: "manager-2",
    mappings: [{
      locator: "block[0]",
      fieldKey: "property.name",
      scope: "COMPLEX",
      subjectId: "complex-1",
    }],
    createdAt: "2026-12-18T14:00:00.000Z",
    createId: (kind) => `${kind}-${++id}`,
  }, store);

  assert.equal(result.version.status, "DRAFT");
  assert.equal(result.mapping.factCandidates.length, 1);
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.mapping.factCandidates[0]?.observedAt, uploadedAt);
  assert.equal(saved?.version.version, 2);
  assert.equal(saved?.rawArtifacts.length, 0);
  await assert.rejects(() => mapStoredDocxIntoPassport({
    passport: result.passport,
    artifactId: "artifact-1",
    versionNumber: 3,
    uploadedBy: "manager-2",
    mappings: [{
      locator: "block[0]",
      fieldKey: "property.name",
      scope: "COMPLEX",
      subjectId: "complex-1",
    }],
    createdAt: "2026-12-18T15:00:00.000Z",
    createId: (kind) => `${kind}-repeat`,
  }, store), /No new valid document mappings/i);
});

test("rejects a passport snapshot whose artifact metadata does not match the stored DOCX", async () => {
  const store = {
    async getUploadArtifact() {
      return {
        artifactId: "artifact-1",
        passportId: passport.passportId,
        sourceId: "source-1",
        fileName: "passport.docx",
        mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        byteSize: bytes.byteLength,
        sha256,
        uploadedBy: "manager-1",
        uploadedAt,
        content: bytes,
      };
    },
    async saveVersion() { throw new Error("must not save"); },
  };
  const invalid = {
    ...passport,
    artifacts: passport.artifacts.map((artifact) => ({ ...artifact, sha256: "0".repeat(64) })),
  };
  await assert.rejects(() => mapStoredDocxIntoPassport({
    passport: invalid,
    artifactId: "artifact-1",
    versionNumber: 2,
    uploadedBy: "manager-2",
    mappings: [{ locator: "block[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" }],
    createdAt: "2026-12-18T14:00:00.000Z",
    createId: (kind) => kind,
  }, store), /does not match the stored document bytes/i);
});

test("re-extracts a stored RTF artifact and maps a CANDIDATE fact without duplicating its bytes", async () => {
  const rtf = Buffer.from("{\\rtf1\\ansi ЖК Пример}", "utf8");
  const rtfHash = createHash("sha256").update(rtf).digest("hex");
  const rtfPassport = {
    ...passport,
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-1",
      storageRef: "artifact:artifact-1",
      mediaType: "application/rtf",
      sha256: rtfHash,
      byteSize: rtf.byteLength,
      capturedAt: uploadedAt,
    }],
  };
  let saved: { version: { version: number }; rawArtifacts: readonly unknown[] } | undefined;
  const store = {
    async getUploadArtifact() {
      return {
        artifactId: "artifact-1",
        passportId: rtfPassport.passportId,
        sourceId: "source-1",
        fileName: "passport.rtf",
        mediaType: "application/rtf",
        byteSize: rtf.byteLength,
        sha256: rtfHash,
        uploadedBy: "manager-1",
        uploadedAt,
        content: rtf,
      };
    },
    async saveVersion(input: { version: { version: number }; rawArtifacts: readonly unknown[] }) {
      saved = input;
      return {
        versionId: "version-2",
        passportId: rtfPassport.passportId,
        version: 2,
        artifactCount: 0,
        validation: { status: "NEEDS_REVIEW" as const, issues: [] },
      };
    },
  };
  const result = await mapStoredDocxIntoPassport({
    passport: rtfPassport,
    artifactId: "artifact-1",
    versionNumber: 2,
    uploadedBy: "manager-2",
    mappings: [{ locator: "paragraph[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" }],
    createdAt: "2026-12-18T14:00:00.000Z",
    createId: (kind) => kind + "-rtf",
  }, store);

  assert.equal(result.extraction.format, "RTF");
  assert.equal(result.mapping.factCandidates[0]?.rawValue, "ЖК Пример");
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(saved?.rawArtifacts.length, 0);
});
