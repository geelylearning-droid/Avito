import test from "node:test";
import assert from "node:assert/strict";
import { transitionShadowRecommendation } from "../src/application/agent/shadow-recommendation-lifecycle.js";

test("shadow recommendation requires explicit acceptance before measurement",()=>{
 const proposed={disposition:"PROPOSED" as const};
 assert.throws(()=>transitionShadowRecommendation(proposed,"MEASURING",{at:"2026-10-30T10:00:00Z"}));
 const accepted=transitionShadowRecommendation(proposed,"ACCEPTED",{actor:"operator",at:"2026-10-30T10:00:00Z"});
 const measuring=transitionShadowRecommendation(accepted,"MEASURING",{at:"2026-10-30T10:05:00Z"});
 assert.equal(measuring.measurementStartedAt,"2026-10-30T10:05:00Z");
});

test("rejection requires actor and reason and is terminal",()=>{
 assert.throws(()=>transitionShadowRecommendation({disposition:"PROPOSED"},"REJECTED",{actor:"operator",at:"2026-10-30T10:00:00Z"}));
 const rejected=transitionShadowRecommendation({disposition:"PROPOSED"},"REJECTED",{actor:"operator",reason:"not applicable",at:"2026-10-30T10:00:00Z"});
 assert.throws(()=>transitionShadowRecommendation(rejected,"ACCEPTED",{actor:"operator",at:"2026-10-30T11:00:00Z"}));
});

test("evaluated requires measuring state",()=>{
 assert.throws(()=>transitionShadowRecommendation({disposition:"ACCEPTED"},"EVALUATED",{at:"2026-10-30T12:00:00Z"}));
 const evaluated=transitionShadowRecommendation({disposition:"MEASURING",measurementStartedAt:"2026-10-30T10:00:00Z"},"EVALUATED",{at:"2026-10-30T12:00:00Z"});
 assert.equal(evaluated.disposition,"EVALUATED");
});
