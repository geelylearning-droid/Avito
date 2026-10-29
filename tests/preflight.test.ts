import assert from "node:assert/strict";
import test from "node:test";
import { runPreflight } from "../src/application/compliance/preflight.js";
import type { PreflightInput } from "../src/application/compliance/preflight.js";

const listing = {
  id: "l1", propertyId: "p1", platform: "avito", state: "DRAFT", autonomyLevel: "L1",
  createdAt: "2026-10-29T00:00:00Z", updatedAt: "2026-10-29T00:00:00Z",
} as const;
const property = {
  id: "p1", propertyType: "apartment", status: "AVAILABLE", available: true, priceKopecks: 10_000_000,
  features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
  targetAudiences: [], provenance: {}, createdAt: "2026-10-29T00:00:00Z", updatedAt: "2026-10-29T00:00:00Z",
} as const;

function base(): PreflightInput {
  return {
    listing, property,
    content: { status: "PASSED" as const, issues: [] },
    gallery: { id: "g1", propertyId: "p1", orderedPhotoIds: ["photo"], coverPhotoId: "photo", createdAt: "x", rationale: [] },
    photoAssessments: [],
    avitoFindings: [],
    duplicates: { exactDuplicateListingIds: [], possibleDuplicateListingIds: [] },
    budget: { paidActionRequested: false },
    checkedAt: "2026-10-29T14:00:00Z",
  };
}

test("clean preflight is ready", () => {
  assert.equal(runPreflight(base()).status, "READY");
});

test("exact duplicate blocks publication", () => {
  const input = base();
  input.duplicates.exactDuplicateListingIds.push("existing");
  assert.equal(runPreflight(input).status, "BLOCKED");
});

test("paid action without approved limits blocks", () => {
  const input = base();
  input.budget = { paidActionRequested: true };
  assert.equal(runPreflight(input).status, "BLOCKED");
});

test("possible duplicate requires human review", () => {
  const input = base();
  input.duplicates.possibleDuplicateListingIds.push("possible");
  assert.equal(runPreflight(input).status, "NEEDS_HUMAN_REVIEW");
});
