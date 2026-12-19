import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { approvePropertyPassportVersion } from "../src/application/property/approve-property-passport-version.js";

const timestamp = "2026-12-19T12:00:00.000Z";
const draft: PropertyPassportVersion = {
  id: "passport-v1",
  passportId: "passport-1",
  version: 1,
  status: "DRAFT",
  createdAt: timestamp,
  createdBy: "operator-1",
  snapshot: {
    schemaVersion: "1.1",
    passportId: "passport-1",
    createdAt: timestamp,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [],
    lots: [],
    sources: [],
    artifacts: [],
    evidence: [],
    facts: [],
    applicability: [],
    media: [],
  },
};

test("manager approval appends an immutable APPROVED version with exact reviewer metadata", () => {
  const result = approvePropertyPassportVersion({
    current: draft,
    reviewerId: "manager-1",
    approvedAt: timestamp,
    createId: () => "passport-v2",
  });
  assert.equal(result.validation.status, "VALID");
  assert.equal(result.version.id, "passport-v2");
  assert.equal(result.version.passportId, draft.passportId);
  assert.equal(result.version.version, 2);
  assert.equal(result.version.status, "APPROVED");
  assert.equal(result.version.approvedBy, "manager-1");
  assert.equal(result.version.approvedAt, timestamp);
  assert.equal(result.version.createdBy, "manager-1");
  assert.equal(result.version.snapshot, draft.snapshot);
  assert.equal(draft.status, "DRAFT");
  assert.equal(draft.version, 1);
});

test("manager approval fails closed when the snapshot still contains a candidate fact", () => {
  const candidate: PropertyPassportVersion = {
    ...draft,
    snapshot: {
      ...draft.snapshot,
      sources: [{
        id: "source-1",
        kind: "PROJECT_DOCUMENT",
        authority: "OFFICIAL_PROJECT_DOCUMENT",
        evidenceClass: "A",
        title: "Project document",
        url: "https://developer.example/project",
        accessStatus: "ALLOWED",
        registeredAt: timestamp,
      }],
      evidence: [{
        id: "evidence-1",
        sourceId: "source-1",
        locatorKind: "TEXT_EXCERPT",
        locator: "page:1",
      }],
      facts: [{
        id: "fact-1",
        factKey: "complex.name",
        scope: "COMPLEX",
        subjectId: "complex-1",
        rawValue: "ЖК Пример",
        normalizedValue: "ЖК Пример",
        sourceId: "source-1",
        evidenceId: "evidence-1",
        status: "CANDIDATE",
        extractionMethod: "DOCUMENT_PARSE",
        confidence: 0.9,
        observedAt: timestamp,
      }],
    },
  };
  assert.throws(() => approvePropertyPassportVersion({
    current: candidate,
    reviewerId: "manager-1",
    approvedAt: timestamp,
    createId: () => "passport-v2",
  }), /нельзя утвердить/i);
  assert.equal(candidate.status, "DRAFT");
  assert.equal(candidate.version, 1);
});

test("manager approval rejects stale or already approved passport versions", () => {
  assert.throws(() => approvePropertyPassportVersion({
    current: { ...draft, status: "APPROVED", approvedBy: "manager-1", approvedAt: timestamp },
    reviewerId: "manager-2",
    approvedAt: timestamp,
    createId: () => "passport-v2",
  }), /только текущую DRAFT/i);
});

test("manager approval requires an authenticated reviewer and valid timestamp", () => {
  assert.throws(() => approvePropertyPassportVersion({
    current: draft,
    reviewerId: " ",
    approvedAt: timestamp,
    createId: () => "passport-v2",
  }), /авторизованный менеджер/i);
});
