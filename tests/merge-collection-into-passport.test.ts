import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import type { DeveloperCollectionResult } from "../src/integrations/property-collector/collect-developer-site.js";
import { mergeDeveloperCollectionIntoPassport } from "../src/integrations/property-collector/merge-collection-into-passport.js";

const passport: PropertyPassportDraft = {
  schemaVersion: "1.0",
  passportId: "passport-1",
  createdAt: "2026-12-18T12:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
  buildings: [],
  lots: [],
  sources: [{
    id: "source-1",
    kind: "DEVELOPER_WEBSITE",
    authority: "OFFICIAL_DEVELOPER",
    evidenceClass: "A",
    title: "Официальный сайт застройщика",
    url: "https://developer.example.org",
    accessStatus: "ALLOWED",
    registeredAt: "2026-12-18T12:00:00.000Z",
  }],
  artifacts: [],
  evidence: [],
  facts: [],
  media: [],
};

const collection: DeveloperCollectionResult = {
  pages: [],
  rawArtifacts: [],
  discoveredDocuments: [],
  downloadedDocuments: [],
  skipped: [],
  unassignedPages: [],
  artifacts: [{
    id: "artifact-1",
    sourceId: "source-1",
    url: "https://developer.example.org/",
    mediaType: "text/html",
    sha256: "a".repeat(64),
    byteSize: 128,
    capturedAt: "2026-12-18T12:00:00.000Z",
  }],
  evidence: [{
    id: "evidence-1",
    sourceId: "source-1",
    artifactId: "artifact-1",
    locatorKind: "JSON_PATH",
    locator: "script[type=application/ld+json]#1/name",
    excerpt: "ЖК Пример",
  }],
  factCandidates: [{
    id: "fact-1",
    factKey: "complex.name",
    scope: "COMPLEX",
    subjectId: "complex-1",
    rawValue: "ЖК Пример",
    normalizedValue: "ЖК Пример",
    sourceId: "source-1",
    evidenceId: "evidence-1",
    status: "CANDIDATE",
    extractionMethod: "STRUCTURED_DATA",
    confidence: 0.9,
    observedAt: "2026-12-18T12:00:00.000Z",
  }],
};

test("merges collected artifact, evidence and facts into the registered passport without verifying facts", () => {
  const result = mergeDeveloperCollectionIntoPassport(passport, collection);
  assert.equal(result.passport.artifacts.length, 1);
  assert.equal(result.passport.evidence.length, 1);
  assert.equal(result.passport.facts.length, 1);
  assert.equal(result.passport.facts[0]?.status, "CANDIDATE");
  assert.equal(result.validation.issues.some((issue) => issue.severity === "BLOCK"), false);
});

test("rejects collection records from a source not registered in the passport", () => {
  const invalid: DeveloperCollectionResult = {
    ...collection,
    factCandidates: collection.factCandidates.map((fact) => ({ ...fact, sourceId: "unknown-source" })),
  };
  assert.throws(() => mergeDeveloperCollectionIntoPassport(passport, invalid), /source already registered/i);
});

test("rejects duplicate IDs instead of silently corrupting passport provenance", () => {
  const duplicate: DeveloperCollectionResult = {
    ...collection,
    artifacts: [{ ...collection.artifacts[0]!, id: "existing-artifact" }],
  };
  const existing = { ...passport, artifacts: [{ ...collection.artifacts[0]!, id: "existing-artifact" }] };
  assert.throws(() => mergeDeveloperCollectionIntoPassport(existing, duplicate), /already exists/i);
});
