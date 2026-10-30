import test from "node:test";
import assert from "node:assert/strict";
import { buildDecisionQualityScorecard } from "../src/application/agent/decision-quality-scorecard.js";

test("scorecard measures adoption and observed outcomes without calling them causal",()=>{
 const s=buildDecisionQualityScorecard([
  {disposition:"PROPOSED"},
  {disposition:"REJECTED"},
  {disposition:"MEASURING"},
  {disposition:"EVALUATED",verdict:"IMPROVED",causalClaimAllowed:false,learningEligible:false},
  {disposition:"EVALUATED",verdict:"WORSENED",causalClaimAllowed:false,learningEligible:false},
 ]);
 assert.equal(s.total,5); assert.equal(s.acceptanceRate,3/5); assert.equal(s.evaluationRate,2/3);
 assert.equal(s.observedImprovementRate,0.5); assert.equal(s.causalValidated,0); assert.equal(s.learningEligible,0);
 assert.ok(s.limitations.includes("before_after_outcomes_are_not_causal"));
});
test("empty scorecard does not invent rates",()=>{
 const s=buildDecisionQualityScorecard([]);
 assert.equal(s.qualityStatus,"NO_DATA"); assert.equal(s.acceptanceRate,undefined); assert.equal(s.observedImprovementRate,undefined);
});
test("accepted but unevaluated recommendations remain collecting",()=>{
 const s=buildDecisionQualityScorecard([{disposition:"ACCEPTED"}]);
 assert.equal(s.qualityStatus,"COLLECTING"); assert.equal(s.evaluationRate,0);
});
