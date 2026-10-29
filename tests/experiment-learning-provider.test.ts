import assert from "node:assert/strict";
import test from "node:test";
import { StoreExperimentLearningProvider } from "../src/application/agent/experiment-learning-provider.js";
import { contextualHypothesisKey, globalHypothesisKey } from "../src/application/learning/contextual-hypothesis.js";

const property:any = {
  id:"p1", propertyType:"apartment", complex:"River", rooms:2, areaM2:60,
  priceKopecks:1500000000, status:"AVAILABLE", createdAt:"2026-01-01", updatedAt:"2026-01-01",
};

test("learning provider loads contextual and global evidence for every allowed factor", async () => {
  const requested:string[] = [];
  const evidence = {
    observations:10, improved:7, worsened:2, unclear:1,
  };
  const store:any = {
    async getLearningEvidence(key:string) {
      requested.push(key);
      return key.includes("|COVER|") || key.endsWith("|COVER")
        ? { hypothesisKey:key, ...evidence }
        : undefined;
    },
  };
  const provider = new StoreExperimentLearningProvider(store);
  const result = await provider.loadFactorEvidence("IMPRESSION_TO_VIEW", property);

  assert.deepEqual(result.map((x) => x.factor), ["COVER","TITLE"]);
  assert.equal(result[0]?.contextual?.observations, 10);
  assert.equal(result[0]?.global?.improved, 7);
  assert.equal(result[1]?.contextual, undefined);
  assert.equal(result[1]?.global, undefined);
  assert.ok(requested.includes(contextualHypothesisKey("IMPRESSION_TO_VIEW","COVER",property)));
  assert.ok(requested.includes(globalHypothesisKey("IMPRESSION_TO_VIEW","COVER")));
  assert.equal(requested.length, 4);
});
