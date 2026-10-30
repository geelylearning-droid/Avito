import test from "node:test";
import assert from "node:assert/strict";
import { assessShadowRecommendation } from "../src/application/agent/shadow-recommendation-outcome.js";

test("rejected recommendation cannot receive credit or blame",()=>{
 const x=assessShadowRecommendation({decisionId:"d",state:{disposition:"REJECTED",actor:"operator",reason:"no",decidedAt:"2026-10-30T00:00:00Z"}});
 assert.equal(x.verdict,"NOT_APPLIED"); assert.equal(x.applied,false); assert.equal(x.learningEligible,false);
});
test("accepted recommendation is pending until measurement starts",()=>{
 const x=assessShadowRecommendation({decisionId:"d",state:{disposition:"ACCEPTED",actor:"operator",decidedAt:"2026-10-30T00:00:00Z"}});
 assert.equal(x.verdict,"PENDING"); assert.equal(x.measurable,false);
});
test("before-after outcome stays non-causal and cannot train agent",()=>{
 const x=assessShadowRecommendation({decisionId:"d",state:{disposition:"EVALUATED",measurementStartedAt:"2026-10-30T00:00:00Z",evaluatedAt:"2026-10-31T00:00:00Z"},outcome:{id:"o",decisionId:"d",metric:"romi",baseline:{value:1,denominator:100},observed:{value:2,denominator:100},absoluteChange:1,relativeChange:1,verdict:"IMPROVED",causalClaimAllowed:false,learningEligible:false,evaluatedAt:"2026-10-31T00:00:00Z"}});
 assert.equal(x.verdict,"IMPROVED"); assert.equal(x.causalClaimAllowed,false); assert.equal(x.learningEligible,false);
});
test("outcome from another decision fails closed",()=>{
 assert.throws(()=>assessShadowRecommendation({decisionId:"d1",state:{disposition:"EVALUATED"},outcome:{id:"o",decisionId:"d2",metric:"romi",baseline:{},observed:{},verdict:"INSUFFICIENT_DATA",causalClaimAllowed:false,learningEligible:false,evaluatedAt:"2026-10-31T00:00:00Z"}}));
});
