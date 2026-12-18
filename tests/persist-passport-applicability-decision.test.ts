import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { persistPassportApplicabilityDecision } from "../src/application/property/persist-passport-applicability-decision.js";

const at = "2026-12-18T16:00:00.000Z";
const latest: PropertyPassportVersion = {
  id: "version-1", passportId: "passport-1", version: 1, status: "DRAFT",
  createdAt: at, createdBy: "manager-1",
  snapshot: {
    schemaVersion: "1.1", passportId: "passport-1", createdAt: at,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "1-1204" }],
    sources: [{ id: "source-1", kind: "PROJECT_DOCUMENT", authority: "OFFICIAL_PROJECT_DOCUMENT", evidenceClass: "A", title: "Проектная декларация", url: "https://developer.example/declaration", accessStatus: "ALLOWED", registeredAt: at }],
    artifacts: [],
    evidence: [{ id: "evidence-1", sourceId: "source-1", locatorKind: "TEXT_EXCERPT", locator: "paragraph:1", excerpt: "Двор без машин" }],
    facts: [{ id: "fact-1", factKey: "complex.courtyard", scope: "COMPLEX", subjectId: "complex-1", rawValue: "Двор без машин", normalizedValue: "Двор без машин", sourceId: "source-1", evidenceId: "evidence-1", status: "VERIFIED", extractionMethod: "DOCUMENT_PARSE", confidence: 1, observedAt: at, reviewedBy: "manager-1", reviewedAt: at }],
    applicability: [], media: [],
  },
};
function storeHarness(current: PropertyPassportVersion | null = latest) {
  const saved: PropertyPassportVersion[] = [];
  return {
    saved,
    store: {
      async getLatestVersion() { return current ?? undefined; },
      async saveVersion(input: { version: PropertyPassportVersion; rawArtifacts: readonly [] }) {
        saved.push(input.version);
        return { version: input.version.version };
      },
    },
  };
}
test("returns 404 outcome without writing when passport is missing", async () => {
  const h = storeHarness(null);
  const result = await persistPassportApplicabilityDecision({
    store: h.store, passportId: "missing", expectedVersion: 1,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Причина." },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "unused",
  });
  assert.deepEqual(result, { status: "NOT_FOUND" });
  assert.equal(h.saved.length, 0);
});
test("returns optimistic version conflict without writing", async () => {
  const h = storeHarness();
  const result = await persistPassportApplicabilityDecision({
    store: h.store, passportId: "passport-1", expectedVersion: 0,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Причина." },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "unused",
  });
  assert.deepEqual(result, { status: "CONFLICT", latestVersion: 1 });
  assert.equal(h.saved.length, 0);
});
test("persists a new immutable DRAFT version and never mutates the previous snapshot", async () => {
  const h = storeHarness();
  let next = 0;
  const result = await persistPassportApplicabilityDecision({
    store: h.store, passportId: "passport-1", expectedVersion: 1,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Подтверждено для корпуса 1." },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "generated-" + ++next,
  });
  assert.equal(result.status, "CREATED");
  if (result.status !== "CREATED") return;
  assert.equal(result.version.version, 2);
  assert.equal(result.version.status, "DRAFT");
  assert.equal(h.saved.length, 1);
  assert.equal(h.saved[0]?.version, 2);
  assert.equal(h.saved[0]?.snapshot.applicability?.length, 1);
  assert.equal(latest.snapshot.applicability?.length, 0);
});
