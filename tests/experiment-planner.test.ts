import assert from "node:assert/strict";
import test from "node:test";
import { planExperiment } from "../src/application/experiments/experiment-planner.js";
import { evaluateExperiment } from "../src/application/experiments/experiment-evaluator.js";

const decision:any = {
  id:"d1", listingId:"l1", expectedEffect:{stage:"IMPRESSION_TO_VIEW"}, createdAt:"2026-10-29T00:00:00Z",
};

test("impression-to-view defaults to a cover-only experiment", () => {
  const plan = planExperiment({
    decision,
    baselineFrom:"2026-10-01T00:00:00Z", baselineTo:"2026-10-08T00:00:00Z",
    testFrom:"2026-10-08T00:00:00Z", testTo:"2026-10-15T00:00:00Z",
  });
  assert.equal(plan.factor,"COVER");
  assert.equal(plan.mutationAllowed,false);
});

test("experiment outcome remains non-causal", () => {
  const plan = planExperiment({
    decision,
    baselineFrom:"2026-10-01T00:00:00Z", baselineTo:"2026-10-08T00:00:00Z",
    testFrom:"2026-10-08T00:00:00Z", testTo:"2026-10-15T00:00:00Z",
  });
  const outcome = evaluateExperiment({
    plan,
    baseline:{listingId:"l1",impressions:1000,views:100},
    observed:{listingId:"l1",impressions:1000,views:120},
    evaluatedAt:"2026-10-16T00:00:00Z",
  });
  assert.equal(outcome.verdict,"IMPROVED");
  assert.equal(outcome.causalClaimAllowed,false);
});

test("overlapping experiment periods are rejected", () => {
  assert.throws(() => planExperiment({
    decision,
    baselineFrom:"2026-10-01", baselineTo:"2026-10-10",
    testFrom:"2026-10-09", testTo:"2026-10-15",
  }), /must not overlap/);
});
