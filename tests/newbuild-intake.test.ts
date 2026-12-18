import assert from "node:assert/strict";
import test from "node:test";
import { shouldUseNewBuildWorkflow, validateNewBuildIntake, type NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";

const base: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "LOT",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [{ id: "lot-1", facts: [{ key: "area", value: 54, scope: "LOT", verified: true }] }],
  complexFacts: [{ key: "courtyard", value: "closed", scope: "COMPLEX", verified: true }],
  media: [{
    id: "plan-1", name: "План квартиры", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-1",
    source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false,
  }],
};

test("new-build workflow is selected only by explicit market type", () => {
  assert.equal(shouldUseNewBuildWorkflow("NEW_BUILD"), true);
  assert.equal(shouldUseNewBuildWorkflow("RESALE"), false);
  assert.equal(shouldUseNewBuildWorkflow("RENTAL"), false);
  assert.equal(shouldUseNewBuildWorkflow(undefined), false);
});

test("complete individual-lot intake can pass", () => {
  assert.equal(validateNewBuildIntake(base).status, "READY");
});

test("unit scope rejects missing or multiple lots", () => {
  assert.ok(validateNewBuildIntake({ ...base, lots: [] }).issues.some((x) => x.code === "lot_scope_requires_one_lot"));
  assert.ok(validateNewBuildIntake({ ...base, lots: [...base.lots, { id: "lot-2", facts: [] }] }).issues.some((x) => x.code === "lot_scope_requires_one_lot"));
});

test("multi-lot series requires two lots and requests each missing unit plan", () => {
  const profile = { ...base, listingScope: "MULTI_LOT_SERIES" as const, lots: [...base.lots, { id: "lot-2", facts: [] }] };
  const report = validateNewBuildIntake(profile);
  assert.equal(report.status, "NEEDS_HUMAN_REVIEW");
  assert.deepEqual(report.requestedMedia.map((x) => x.lotId), ["lot-2"]);
});

test("lot and complex fact scopes cannot be mixed", () => {
  const report = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [{ key: "yard", value: "closed", scope: "COMPLEX", verified: true }] }],
    complexFacts: [{ key: "floor", value: 7, scope: "LOT", verified: true }],
  });
  assert.ok(report.issues.some((x) => x.code === "lot_fact_scope_mismatch" && x.severity === "BLOCK"));
  assert.ok(report.issues.some((x) => x.code === "complex_fact_scope_mismatch" && x.severity === "BLOCK"));
});

test("unverified rights and unlabeled visualizations require review and are not eligible", () => {
  const report = validateNewBuildIntake({
    ...base,
    media: [
      { id: "unknown", name: "photo", kind: "REAL_INTERIOR", subjectScope: "LOT", lotId: "lot-1", source: "UNKNOWN", rights: "UNKNOWN", isVisualization: false },
      { id: "render", name: "render", kind: "VISUALIZATION", subjectScope: "COMPLEX", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: true },
    ],
  });
  assert.equal(report.status, "NEEDS_HUMAN_REVIEW");
  assert.deepEqual(report.eligibleMediaIds, []);
  assert.ok(report.issues.some((x) => x.code === "visualization_label_missing"));
});

test("denied media rights block use", () => {
  const report = validateNewBuildIntake({
    ...base,
    media: [{ id: "bad", name: "asset", kind: "REAL_FACADE", subjectScope: "COMPLEX", source: "AGENCY", rights: "DENIED", isVisualization: false }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(!report.eligibleMediaIds.includes("bad"));
});

test("complex card requests project-level plan rather than an individual lot plan", () => {
  const report = validateNewBuildIntake({ ...base, listingScope: "COMPLEX_CARD", lots: [] });
  assert.deepEqual(report.requestedMedia.map((x) => x.kind), ["MASTER_PLAN"]);
});
