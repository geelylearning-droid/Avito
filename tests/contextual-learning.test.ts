import assert from "node:assert/strict";
import test from "node:test";
import { contextualHypothesisKey } from "../src/application/learning/contextual-hypothesis.js";
import { readContextualLearning } from "../src/application/learning/contextual-learning.js";

const property:any = {
  id:"p1", complex:"complex-a", propertyType:"apartment", rooms:2, areaM2:61,
  priceKopecks:1_050_000_000, status:"AVAILABLE", features:[], advantages:[],
  disadvantages:[], infrastructureFacts:[], transportFacts:[], targetAudiences:[],
  provenance:{}, createdAt:"x", updatedAt:"x",
};
const plan:any = { stage:"IMPRESSION_TO_VIEW", factor:"COVER" };

test("context key contains cohort dimensions", () => {
  const key = contextualHypothesisKey(plan.stage, plan.factor, property);
  assert.match(key,/IMPRESSION_TO_VIEW/);
  assert.match(key,/COVER/);
  assert.match(key,/complex-a/);
  assert.match(key,/\|2\|10\|6\|/);
});

test("strong contextual evidence is preferred", async () => {
  const contextKey = contextualHypothesisKey(plan.stage, plan.factor, property);
  const store:any = {
    getLearningEvidence: async (key:string) => key === contextKey
      ? {hypothesisKey:key,observations:10,improved:8,worsened:2,unclear:0}
      : {hypothesisKey:key,observations:10,improved:5,worsened:5,unclear:0},
  };
  const result = await readContextualLearning(store, plan, property);
  assert.equal(result.preferred,"CONTEXTUAL");
});
