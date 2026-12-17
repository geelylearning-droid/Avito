import assert from "node:assert/strict";
import test from "node:test";
import { validatePropertyInventorySnapshot, type PropertyInventorySourceSnapshot } from "../src/application/ingestion/property-inventory-contract.js";

const base = (): PropertyInventorySourceSnapshot => ({
  sourceKey: "agency-crm",
  scopeKey: "active-agency-portfolio",
  syncRunId: "run-1",
  status: "COMPLETE",
  startedAt: "2026-11-01T08:00:00.000Z",
  completedAt: "2026-11-01T08:05:00.000Z",
  completeThrough: "2026-11-01T08:00:00.000Z",
  pagesRead: 1,
  recordsSeen: 1,
  records: [{
    sourceRecordId: "property-row-1",
    sourceNamespace: "agency-main",
    externalPropertyKey: "property-key-1",
    propertyId: "00000000-0000-4000-8000-000000000001",
    sourceStatus: "На продаже",
    status: "AVAILABLE",
    agencyRelationship: "EXCLUSIVE_MANDATE",
    observedAt: "2026-11-01T08:04:00.000Z",
  }],
});

test("complete source snapshot with verified relationship and mapped status is eligible", () => {
  const result = validatePropertyInventorySnapshot(base());
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, true);
  assert.equal(result.sellableStatusCoverageComplete, true);
  assert.deepEqual(result.errors, []);
});

test("incomplete export cannot advance the source completeness watermark", () => {
  const snapshot = base();
  snapshot.status = "INCOMPLETE";
  snapshot.completeThrough = undefined;
  snapshot.recordsSeen = 2;
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, false);
  assert.equal(result.sellableStatusCoverageComplete, false);
});

test("incomplete export carrying a completeness watermark is rejected", () => {
  const snapshot = base();
  snapshot.status = "INCOMPLETE";
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("incomplete_snapshot_cannot_advance_watermark"));
});

test("a declared complete snapshot with missing pages or records is rejected", () => {
  const snapshot = base();
  snapshot.pagesRead = 0;
  snapshot.recordsSeen = 2;
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("complete_snapshot_has_no_pages"));
  assert.ok(result.errors.includes("complete_snapshot_record_count_mismatch"));
});

test("duplicate source identities are rejected rather than last-write-wins", () => {
  const snapshot = base();
  snapshot.records = [...snapshot.records, { ...snapshot.records[0]!, sourceRecordId: "property-row-2" }];
  snapshot.recordsSeen = 2;
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("record_1_duplicate_external_property_key"));
});

test("unknown property status keeps portfolio evidence but blocks complete sellable status coverage", () => {
  const snapshot = base();
  snapshot.records = [{ ...snapshot.records[0]!, status: "UNKNOWN" }];
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, true);
  assert.equal(result.sellableStatusCoverageComplete, false);
  assert.ok(result.warnings.includes("property_status_unknown"));
});

test("unverified agency relationship prevents claiming a complete agency portfolio", () => {
  const snapshot = base();
  snapshot.records = [{ ...snapshot.records[0]!, agencyRelationship: "UNVERIFIED" }];
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, false);
  assert.equal(result.sellableStatusCoverageComplete, false);
  assert.ok(result.warnings.includes("agency_relationship_unverified"));
});

test("failed snapshot cannot claim completeness even when records are present", () => {
  const snapshot = base();
  snapshot.status = "FAILED";
  snapshot.completeThrough = undefined;
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, false);
});


test("same external property key in separate business namespaces is not a duplicate", () => {
  const snapshot = base();
  snapshot.records = [
    snapshot.records[0]!,
    { ...snapshot.records[0]!, sourceRecordId: "property-row-2", sourceNamespace: "partner-main" },
  ];
  snapshot.recordsSeen = 2;
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, true);
  assert.equal(result.portfolioComplete, true);
});

test("source namespace is required for deterministic external identity", () => {
  const snapshot = base();
  snapshot.records = [{ ...snapshot.records[0]!, sourceNamespace: "" }];
  const result = validatePropertyInventorySnapshot(snapshot);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("record_0_source_namespace_missing"));
});
