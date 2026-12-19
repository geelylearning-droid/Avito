import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { registerPassportMedia } from "../src/application/property/register-passport-media.js";

const now = "2026-12-19T12:00:00.000Z";
const current = {
  id: "v1", passportId: "passport-1", version: 1, status: "DRAFT",
  createdAt: now, createdBy: "operator",
  snapshot: {
    schemaVersion: "1.1", passportId: "passport-1", createdAt: now,
    complex: { id: "complex-1", name: "ЖК Тест", city: "Воронеж" },
    buildings: [], lots: [],
    sources: [{ id: "source-1", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "C", title: "Загруженный файл", accessStatus: "ALLOWED", registeredAt: now }],
    artifacts: [{ id: "artifact-1", sourceId: "source-1", storageRef: "internal/presentation.pdf", mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: now }],
    evidence: [], facts: [], applicability: [], media: [],
  },
} as unknown as PropertyPassportVersion;

const input = {
  current, artifactId: "artifact-1", kind: "PRESENTATION" as const,
  subjectScope: "COMPLEX" as const, subjectId: "complex-1", displayLabel: "Презентация ЖК",
  confirmRights: true, reviewerId: "operator-1", reviewedAt: now, createId: (() => { let n = 0; return () => "new-" + (++n); })(),
};

test("registers an existing artifact as media in a new immutable DRAFT passport version", () => {
  const result = registerPassportMedia(input);
  assert.equal(result.version.version, 2);
  assert.equal(result.version.status, "DRAFT");
  assert.equal(result.version.snapshot.media.length, 1);
  assert.equal(result.version.snapshot.media[0]?.artifactId, "artifact-1");
  assert.equal(result.version.snapshot.media[0]?.rightsStatus, "CONFIRMED");
  assert.equal(result.version.snapshot.media[0]?.rightsConfirmedBy, "operator-1");
  assert.equal(current.snapshot.media.length, 0, "the prior passport snapshot must remain unchanged");
});

test("rejects unconfirmed rights, missing artifacts and incompatible file types", () => {
  assert.throws(() => registerPassportMedia({ ...input, confirmRights: false }), /явно подтвердить права/);
  assert.throws(() => registerPassportMedia({ ...input, artifactId: "missing" }), /отсутствует в текущей версии/);
  assert.throws(() => registerPassportMedia({
    ...input,
    current: { ...current, snapshot: { ...current.snapshot, artifacts: [{ ...current.snapshot.artifacts[0]!, mediaType: "text/plain" }] } } as unknown as PropertyPassportVersion,
  }), /не соответствует выбранному типу/);
});
