import assert from "node:assert/strict";
import test from "node:test";
import {
  assessPropertyFactGroup,
  isFactEligibleForListingClaim,
  type PropertyFactRecord,
} from "../src/domain/property-knowledge.js";

const asOf = new Date("2026-12-16T12:00:00.000Z");

function fact(overrides: Partial<PropertyFactRecord> = {}): PropertyFactRecord {
  return {
    id: "fact-1",
    propertyId: "property-1",
    scope: "unit",
    fieldKey: "area_m2",
    value: 47.15,
    normalizedValue: "47.15",
    status: "pending_review",
    ...overrides,
  };
}

test("conflicting values are marked conflict instead of selecting one", () => {
  const result = assessPropertyFactGroup([
    fact({ id: "a", normalizedValue: "47.15" }),
    fact({ id: "b", normalizedValue: "47.5" }),
  ], asOf);

  assert.deepEqual(result.map((item) => item.status), ["conflict", "conflict"]);
  assert.ok(result.every((item) => item.reason === "competing_values"));
});

test("matching facts do not become confirmed automatically", () => {
  const result = assessPropertyFactGroup([
    fact({ id: "a", status: "pending_review" }),
    fact({ id: "b", status: "pending_review" }),
  ], asOf);

  assert.deepEqual(result.map((item) => item.status), ["pending_review", "pending_review"]);
});

test("expired confirmed fact becomes stale", () => {
  const result = assessPropertyFactGroup([
    fact({ status: "confirmed", validUntil: "2026-12-15T00:00:00.000Z" }),
  ], asOf);

  assert.equal(result[0]?.status, "stale");
  assert.equal(result[0]?.reason, "expired");
});

test("rejected facts are not revived by reconciliation", () => {
  const result = assessPropertyFactGroup([
    fact({ status: "rejected" }),
  ], asOf);

  assert.equal(result[0]?.status, "rejected");
  assert.equal(result[0]?.reason, "not_a_candidate");
});

test("mixed property or field groups are rejected", () => {
  assert.throws(() => assessPropertyFactGroup([
    fact(),
    fact({ id: "other", fieldKey: "floor" }),
  ], asOf), /one property, scope and field/);
});

test("claim eligibility requires confirmation, evidence and freshness", () => {
  assert.equal(isFactEligibleForListingClaim({
    status: "confirmed", evidenceCount: 1,
  }, asOf), true);

  assert.equal(isFactEligibleForListingClaim({
    status: "confirmed", evidenceCount: 0,
  }, asOf), false);

  assert.equal(isFactEligibleForListingClaim({
    status: "pending_review", evidenceCount: 1,
  }, asOf), false);

  assert.equal(isFactEligibleForListingClaim({
    status: "confirmed", evidenceCount: 1,
    validUntil: "2026-12-16T11:59:59.000Z",
  }, asOf), false);
});
