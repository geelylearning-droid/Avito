import assert from "node:assert/strict";
import test from "node:test";
import { planExperiment, assignControlledUnit, controlledEvidenceEligible } from "../src/application/experiments/experiment-planner.js";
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
    baseline:{listingId:"l1",impressions:5000,views:500},
    observed:{listingId:"l1",impressions:5000,views:700},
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


test("controlled design assigns the same unit deterministically", () => {
  const a = assignControlledUnit({
    experimentId:"e1", unitId:"u1", controlVariantId:"c1", treatmentVariantId:"t1", assignedAt:"2026-10-29",
  });
  const b = assignControlledUnit({
    experimentId:"e1", unitId:"u1", controlVariantId:"c1", treatmentVariantId:"t1", assignedAt:"2026-10-30",
  });
  assert.equal(a.arm, b.arm);
  assert.equal(a.variantId, b.variantId);
});

test("controlled evidence requires both arms, exposure, balance and no contamination", () => {
  const base = {
    design:"CONTROLLED" as const,
    assignmentIntegrity:true,
    exposureVerified:true,
    contaminationDetected:false,
    balanceVerified:true,
    controlDenominator:100,
    treatmentDenominator:100,
  };
  assert.equal(controlledEvidenceEligible(base, 50), true);
  assert.equal(controlledEvidenceEligible({...base, contaminationDetected:true}, 50), false);
  assert.equal(controlledEvidenceEligible({...base, treatmentDenominator:49}, 50), false);
});
