import assert from "node:assert/strict";
import test from "node:test";
import { confidenceAdjustedMarginalRomi, confidenceWeight, numericConfidenceBand } from "../src/application/budget/economic-score.js";

test("economic confidence weights are monotonic",()=>{
 assert.equal(confidenceWeight("INSUFFICIENT_DATA"),0);
 assert.ok(confidenceWeight("LOW")<confidenceWeight("MEDIUM"));
 assert.ok(confidenceWeight("MEDIUM")<confidenceWeight("HIGH"));
});

test("confidence adjusted marginal ROMI discounts uncertainty",()=>{
 assert.equal(confidenceAdjustedMarginalRomi(1,"HIGH"),1);
 assert.equal(confidenceAdjustedMarginalRomi(1,"MEDIUM"),0.6);
 assert.equal(confidenceAdjustedMarginalRomi(1,"LOW"),0.25);
 assert.equal(confidenceAdjustedMarginalRomi(1,"INSUFFICIENT_DATA"),0);
});

test("economic score rejects non finite marginal ROMI",()=>{
 assert.throws(()=>confidenceAdjustedMarginalRomi(Number.NaN,"HIGH"),/finite/);
});

test("numeric confidence maps to shared evidence bands",()=>{
 assert.equal(numericConfidenceBand(0),"INSUFFICIENT_DATA");
 assert.equal(numericConfidenceBand(0.5),"LOW");
 assert.equal(numericConfidenceBand(0.6),"MEDIUM");
 assert.equal(numericConfidenceBand(0.85),"HIGH");
 assert.throws(()=>numericConfidenceBand(1.1),/between zero and one/);
});
