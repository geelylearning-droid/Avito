import test from "node:test";
import assert from "node:assert/strict";
import { compareShadowMeasurements } from "../src/application/agent/shadow-measurement-history.js";

const point=(x:Partial<any>={})=>({runId:"r",generatedAt:"2026-10-30T00:00:00Z",portfolioRomi:1,knownSpendKopecks:100,knownMarginKopecks:200,moneyAtRiskKopecks:50,provenLossKopecks:20,dataReadinessScore:60,...x});

test("shadow trend never makes a causal claim from before-after movement",()=>{
 const trend=compareShadowMeasurements(point({portfolioRomi:1.5,moneyAtRiskKopecks:30,provenLossKopecks:10,dataReadinessScore:80}),point());
 assert.equal(trend.verdict,"IMPROVED");
 assert.equal(trend.causalClaimAllowed,false);
 assert.equal(trend.delta.portfolioRomi,0.5);
});

test("shadow trend reports mixed movement instead of forcing success",()=>{
 const trend=compareShadowMeasurements(point({portfolioRomi:1.5,moneyAtRiskKopecks:80,dataReadinessScore:80}),point());
 assert.equal(trend.verdict,"MIXED");
 assert.equal(trend.causalClaimAllowed,false);
});

test("first shadow run establishes baseline without inventing uplift",()=>{
 const trend=compareShadowMeasurements(point(),undefined);
 assert.equal(trend.verdict,"NO_BASELINE");
 assert.equal(trend.baseline,undefined);
 assert.equal(trend.causalClaimAllowed,false);
});
