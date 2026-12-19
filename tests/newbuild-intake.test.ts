import assert from "node:assert/strict";
import test from "node:test";
import { shouldUseNewBuildWorkflow, validateNewBuildIntake, type NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";

const timestamp = new Date(Date.now() - 60 * 60 * 1000).toISOString();

const base: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "LOT",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [{ id: "lot-1", facts: [
    { key: "area", value: 54, scope: "LOT", verified: true },
    { key: "lot.availability", value: "AVAILABLE", scope: "LOT", verified: true, checkedAt: timestamp, checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" },
  ] }],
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
  assert.equal(validateNewBuildIntake(base, timestamp).status, "READY");
});

test("specific-lot publication blocks missing, stale, future-dated or unavailable inventory status", () => {
  const missing = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [{ key: "area", value: 54, scope: "LOT", verified: true }] }],
  }, timestamp);
  assert.equal(missing.status, "BLOCKED");
  assert.ok(missing.issues.some((issue) => issue.code === "lot_availability_unconfirmed"));

  const stale = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [
      ...base.lots[0]!.facts.filter((fact) => fact.key !== "lot.availability"),
      { key: "lot.availability", value: "AVAILABLE", scope: "LOT", verified: true, checkedAt: new Date(Date.parse(timestamp) - 2 * 86_400_000).toISOString(), checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" },
    ] }],
  }, timestamp);
  assert.ok(stale.issues.some((issue) => issue.code === "lot_availability_unconfirmed"));

  const unavailable = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [
      ...base.lots[0]!.facts.filter((fact) => fact.key !== "lot.availability"),
      { key: "lot.availability", value: "RESERVED", scope: "LOT", verified: true, checkedAt: timestamp, checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" },
    ] }],
  }, timestamp);
  assert.ok(unavailable.issues.some((issue) => issue.code === "lot_not_available"));

  const future = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [
      ...base.lots[0]!.facts.filter((fact) => fact.key !== "lot.availability"),
      { key: "lot.availability", value: "AVAILABLE", scope: "LOT", verified: true, checkedAt: new Date(Date.parse(timestamp) + 60 * 60 * 1000).toISOString(), checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" },
    ] }],
  }, timestamp);
  assert.ok(future.issues.some((issue) => issue.code === "lot_availability_unconfirmed"));
});

test("availability without reviewer or evidence reference remains blocked", () => {
  const report = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", facts: [{
      key: "lot.availability", value: "AVAILABLE", scope: "LOT", verified: true, checkedAt: timestamp,
    }] }],
  }, timestamp);
  assert.ok(report.issues.some((issue) => issue.code === "lot_availability_unconfirmed"));
});

test("unit scope rejects missing or multiple lots", () => {
  assert.ok(validateNewBuildIntake({ ...base, lots: [] }).issues.some((x) => x.code === "lot_scope_requires_one_lot"));
  assert.ok(validateNewBuildIntake({ ...base, lots: [...base.lots, { id: "lot-2", facts: [] }] }).issues.some((x) => x.code === "lot_scope_requires_one_lot"));
});

test("multi-lot series requires two lots and requests each missing unit plan", () => {
  const profile = { ...base, listingScope: "MULTI_LOT_SERIES" as const, lots: [...base.lots, { id: "lot-2", facts: [] }] };
  const report = validateNewBuildIntake(profile);
  assert.equal(report.status, "BLOCKED");
  assert.deepEqual(report.requestedMedia.map((x) => x.lotId), ["lot-2"]);
  assert.ok(report.issues.some((issue) => issue.code === "lot_availability_unconfirmed" && issue.lotId === "lot-2"));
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

test("duplicate lot IDs are blocked to prevent cross-lot fact contamination", () => {
  const report = validateNewBuildIntake({
    ...base,
    listingScope: "MULTI_LOT_SERIES",
    lots: [
      base.lots[0]!,
      { id: "lot-1", facts: [{ key: "area", value: 61, scope: "LOT", verified: true }] },
    ],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "lot_id_duplicate"));
});

test("duplicate media IDs are blocked because assessments would be ambiguous", () => {
  const report = validateNewBuildIntake({
    ...base,
    media: [
      base.media[0]!,
      { ...base.media[0]!, name: "Второй файл с тем же ID" },
    ],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "media_id_duplicate"));
});

test("duplicate fact keys inside one lot are blocked", () => {
  const report = validateNewBuildIntake({
    ...base,
    lots: [{
      id: "lot-1",
      facts: [
        { key: "area", value: 54, scope: "LOT", verified: true },
        { key: "area", value: 61, scope: "LOT", verified: true },
      ],
    }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "lot_fact_key_duplicate"));
});

test("empty fact values are blocked instead of being treated as evidence", () => {
  const report = validateNewBuildIntake({
    ...base,
    complexFacts: [{ key: "courtyard", value: "  ", scope: "COMPLEX", verified: true }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "complex_fact_value_invalid"));
});

test("building facts retain their own scope and reject cross-building assignment", () => {
  const valid = validateNewBuildIntake({
    ...base,
    lots: [{ id: "lot-1", buildingId: "building-1", facts: base.lots[0]!.facts }],
    buildingFacts: [{
      buildingId: "building-1",
      facts: [{ key: "handover", value: "IV квартал 2027", scope: "BUILDING", buildingId: "building-1", verified: true }],
    }],
  });
  assert.equal(valid.status, "READY");

  const invalid = validateNewBuildIntake({
    ...base,
    buildingFacts: [{
      buildingId: "building-1",
      facts: [{ key: "handover", value: "IV квартал 2027", scope: "COMPLEX", buildingId: "another-building", verified: true }],
    }],
  });
  assert.equal(invalid.status, "BLOCKED");
  assert.ok(invalid.issues.some((issue) => issue.code === "building_fact_scope_mismatch"));
});
