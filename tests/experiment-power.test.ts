import assert from "node:assert/strict";
import test from "node:test";
import { requiredSamplePerArm, powerRequirementMet } from "../src/application/experiments/experiment-power.js";

test("power plan requires realistic sample for a 10% baseline and 5% relative lift", () => {
  const plan = requiredSamplePerArm({baselineRate:0.10,relativeEffect:0.05});
  assert.ok(plan.requiredPerArm > 5000);
  assert.equal(powerRequirementMet(plan,5000,5000),false);
  assert.equal(powerRequirementMet(plan,plan.requiredPerArm,plan.requiredPerArm),true);
});

test("power planning rejects invalid baseline rates", () => {
  assert.throws(() => requiredSamplePerArm({baselineRate:0,relativeEffect:0.05}));
  assert.throws(() => requiredSamplePerArm({baselineRate:1,relativeEffect:0.05}));
});
