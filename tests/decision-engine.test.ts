import assert from "node:assert/strict";
import test from "node:test";
import { decisionFromBottleneck } from "../src/application/decisions/decision-engine.js";

test("L1 decision is recommendation-only and cannot mutate Avito", () => {
  const decision = decisionFromBottleneck({
    listingId: "listing-1",
    createdAt: "2026-10-29T12:00:00Z",
    policyVersion: "l1-v1",
    signal: {
      stage: "VIEW_TO_CONTACT",
      listingRate: 0.02,
      cohortRate: 0.1,
      relativeGap: -0.8,
      confidence: "HIGH",
    },
  });

  assert.ok(decision);
  assert.equal(decision.autonomyLevel, "L1");
  assert.equal(decision.recommendedAction.mutationAllowed, false);
  assert.equal(decision.expectedEffect.magnitude, "unknown_until_experiment");
  assert.equal(decision.evidence[0]?.kind, "cohort_funnel_gap");
});

test("insufficient data produces no decision", () => {
  const decision = decisionFromBottleneck({
    listingId: "listing-1",
    createdAt: "2026-10-29T12:00:00Z",
    policyVersion: "l1-v1",
    signal: {
      stage: "VIEW_TO_CONTACT",
      listingRate: 0,
      cohortRate: 0.1,
      relativeGap: -1,
      confidence: "INSUFFICIENT_DATA",
    },
  });

  assert.equal(decision, undefined);
});


test("non-negative cohort gap produces no optimization decision", () => {
  const decision = decisionFromBottleneck({
    listingId: "listing-1",
    createdAt: "2026-10-29T12:00:00Z",
    policyVersion: "l1-v1",
    signal: {
      stage: "VIEW_TO_CONTACT",
      listingRate: 0.12,
      cohortRate: 0.1,
      relativeGap: 0.2,
      confidence: "HIGH",
    },
  });
  assert.equal(decision, undefined);
});
