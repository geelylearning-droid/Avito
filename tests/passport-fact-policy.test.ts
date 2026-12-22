import assert from "node:assert/strict";
import test from "node:test";
import type { PassportFactObservation, PassportSource } from "../src/domain/property-passport.js";
import { evaluatePassportFactPolicies, passportFactPolicyFor } from "../src/domain/passport-fact-policy.js";

const asOf = "2026-12-18T12:00:00.000Z";

function source(authority: PassportSource["authority"], id = "source-1"): PassportSource {
  return {
    id,
    kind: authority === "AUTHORIZED_INVENTORY" ? "AUTHORIZED_INVENTORY" : authority === "OPERATOR_CONFIRMATION" ? "OPERATOR" : "PROJECT_DOCUMENT",
    authority,
    evidenceClass: "A",
    title: "Test source",
    url: authority === "OPERATOR_CONFIRMATION" ? undefined : "https://developer.example/source",
    accessStatus: "ALLOWED",
    registeredAt: asOf,
  };
}

function fact(overrides: Partial<PassportFactObservation> = {}): PassportFactObservation {
  return {
    id: "fact-1",
    factKey: "lot.price",
    scope: "LOT",
    subjectId: "lot-1",
    rawValue: "8 950 000 ₽",
    normalizedValue: 8950000,
    sourceId: "source-1",
    evidenceId: "evidence-1",
    status: "VERIFIED",
    extractionMethod: "MANUAL",
    confidence: 1,
    observedAt: asOf,
    reviewedBy: "manager-1",
    reviewedAt: asOf,
    ...overrides,
  };
}

test("uses strict freshness and source rules for volatile price and availability facts", () => {
  const policy = passportFactPolicyFor("lot.price");
  assert.equal(policy.maxAgeDays, 1);
  assert.ok(policy.allowedAuthorities.includes("AUTHORIZED_INVENTORY"));

  const issues = evaluatePassportFactPolicies({
    sources: [source("OFFICIAL_PROJECT_DOCUMENT")],
    facts: [fact()],
  }, asOf);
  assert.ok(issues.some((issue) => issue.code === "fact_authority_not_allowed" && issue.severity === "BLOCK"));
});

test("flags stale price observations even when their source is authorized", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("AUTHORIZED_INVENTORY")],
    facts: [fact({ observedAt: "2026-12-15T12:00:00.000Z" })],
  }, asOf);
  assert.ok(issues.some((issue) => issue.code === "fact_stale_by_policy" && issue.severity === "REVIEW"));
});

test("blocks verified volatile facts without an explicit recheck evidence record", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("AUTHORIZED_INVENTORY")],
    facts: [fact({
      factKey: "lot.availability",
      rawValue: "В продаже",
      normalizedValue: "AVAILABLE",
    })],
  }, asOf);
  assert.ok(issues.some((issue) => issue.code === "fact_recheck_required" && issue.severity === "BLOCK"));
});

test("uses checkedAt rather than extraction time for volatile fact freshness", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("AUTHORIZED_INVENTORY")],
    facts: [fact({
      factKey: "lot.availability",
      rawValue: "В продаже",
      normalizedValue: "AVAILABLE",
      observedAt: asOf,
      checkedAt: "2026-12-15T12:00:00.000Z",
      checkedBy: "manager-1",
      checkEvidenceId: "evidence-2",
    })],
  }, asOf);
  assert.ok(issues.some((issue) => issue.code === "fact_stale_by_policy" && issue.severity === "REVIEW"));
});

test("allows a building handover fact from an official project document", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("OFFICIAL_PROJECT_DOCUMENT")],
    facts: [fact({
      factKey: "building.handover",
      scope: "BUILDING",
      subjectId: "building-1",
      rawValue: "IV квартал 2027",
      normalizedValue: "2027-Q4",
      observedAt: "2026-11-01T12:00:00.000Z",
    })],
  }, asOf);
  assert.deepEqual(issues, []);
});

test("detects conflicting confirmed values for the same subject and fact key", () => {
  const first = fact();
  const second = fact({
    id: "fact-2",
    rawValue: "9 100 000 ₽",
    normalizedValue: 9100000,
  });
  const issues = evaluatePassportFactPolicies({
    sources: [source("AUTHORIZED_INVENTORY")],
    facts: [first, second],
  }, asOf);
  assert.equal(issues.filter((issue) => issue.code === "fact_conflict_detected").length, 2);
  assert.ok(issues.every((issue) => issue.severity === "BLOCK"));
});

test("does not treat unknown or rejected values as factual claims", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("SECONDARY")],
    facts: [fact({ status: "UNKNOWN", rawValue: null, normalizedValue: null })],
  }, asOf);
  assert.deepEqual(issues, []);
});

test("allows an explicitly sourced building total-floor count from the official developer", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("OFFICIAL_DEVELOPER")],
    facts: [fact({
      factKey: "building.floors_total",
      scope: "BUILDING",
      subjectId: "building-1",
      rawValue: "25",
      normalizedValue: 25,
      observedAt: "2026-11-01T12:00:00.000Z",
    })],
  }, asOf);
  assert.deepEqual(issues, []);
});

test("keeps building commissioning and key handover eligible from official project documents", () => {
  const issues = evaluatePassportFactPolicies({
    sources: [source("OFFICIAL_PROJECT_DOCUMENT")],
    facts: [
      fact({
        id: "commissioning",
        factKey: "building.commissioning",
        scope: "BUILDING",
        subjectId: "building-1",
        rawValue: "IV квартал 2027",
        normalizedValue: "2027-Q4",
        observedAt: "2026-11-01T12:00:00.000Z",
      }),
      fact({
        id: "handover",
        factKey: "building.handover",
        scope: "BUILDING",
        subjectId: "building-1",
        rawValue: "II квартал 2028",
        normalizedValue: "2028-Q2",
        observedAt: "2026-11-01T12:00:00.000Z",
      }),
    ],
  }, asOf);
  assert.deepEqual(issues, []);
});
