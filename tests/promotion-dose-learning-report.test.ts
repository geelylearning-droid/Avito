import test from "node:test";
import assert from "node:assert/strict";
import type { PromotionDoseExperiment, CausalDoseResponseCurve } from "../src/application/experiments/promotion-dose-response.js";
import { buildPromotionDoseLearningReport } from "../src/application/experiments/promotion-dose-learning-report.js";

const experiment:PromotionDoseExperiment={
 id:"00000000-0000-4000-8000-000000000001",decisionId:"00000000-0000-4000-8000-000000000002",
 scopeKey:"COMPARABLE_PROPERTY:APARTMENT:COMPLEX_A",createdAt:"2026-01-01T00:00:00Z",
 measurementWindow:{startsAt:"2026-01-01T00:00:00Z",endsAt:"2026-01-08T00:00:00Z"},
 minimumListingsPerArm:10,status:"VALIDATED",
 assignments:[
  ...Array.from({length:10},(_,i)=>({experimentId:"00000000-0000-4000-8000-000000000001",listingId:`00000000-0000-4000-8000-${String(i+10).padStart(12,"0")}`,arm:"CONTROL" as const,targetSpendKopecks:0,assignedAt:"2026-01-01T00:00:00Z"})),
  ...Array.from({length:10},(_,i)=>({experimentId:"00000000-0000-4000-8000-000000000001",listingId:`00000000-0000-4000-8000-${String(i+20).padStart(12,"0")}`,arm:"LOW" as const,targetSpendKopecks:100,assignedAt:"2026-01-01T00:00:00Z"})),
  ...Array.from({length:10},(_,i)=>({experimentId:"00000000-0000-4000-8000-000000000001",listingId:`00000000-0000-4000-8000-${String(i+30).padStart(12,"0")}`,arm:"MEDIUM" as const,targetSpendKopecks:200,assignedAt:"2026-01-01T00:00:00Z"})),
  ...Array.from({length:10},(_,i)=>({experimentId:"00000000-0000-4000-8000-${String(i+40).padStart(12,"0")}",listingId:`00000000-0000-4000-8000-${String(i+40).padStart(12,"0")}`,arm:"HIGH" as const,targetSpendKopecks:300,assignedAt:"2026-01-01T00:00:00Z"})),
 ],
};
const curve=(overrides:Partial<CausalDoseResponseCurve>={}):CausalDoseResponseCurve=>({
 experimentId:experiment.id,scopeKey:experiment.scopeKey,status:"VALIDATED",confidence:"HIGH",
 validatedAt:"2026-05-01T00:00:00Z",staleAfter:"2026-06-01T00:00:00Z",
 segments:[],arms:{CONTROL:{listings:10,meanSpendKopecks:0,meanImpressions:100,meanMarginKopecks:1000},
 LOW:{listings:10,meanSpendKopecks:100,meanImpressions:250,meanMarginKopecks:2000},
 MEDIUM:{listings:10,meanSpendKopecks:200,meanImpressions:320,meanMarginKopecks:3000},
 HIGH:{listings:10,meanSpendKopecks:300,meanImpressions:350,meanMarginKopecks:4000}},
 diminishingReturns:true,causalEligible:true,limitations:[],...overrides,
});

test("report keeps every evaluation snapshot and surfaces only fresh high-confidence causal findings",()=>{
 const report=buildPromotionDoseLearningReport({experiments:[experiment],history:[
  {experimentId:experiment.id,evaluation:curve({status:"INSUFFICIENT_DATA",confidence:"INSUFFICIENT_DATA",causalEligible:false,staleAfter:undefined}),evaluatedAt:"2026-02-01T00:00:00Z"},
  {experimentId:experiment.id,evaluation:curve(),evaluatedAt:"2026-05-01T00:00:00Z"},
 ],now:"2026-05-15T00:00:00Z"});
 assert.equal(report.experimentCount,1);
 assert.equal(report.experiments[0]?.history.length,2);
 assert.equal(report.experiments[0]?.latestEvaluation?.status,"VALIDATED");
 assert.equal(report.freshCausalCurveCount,1);
 assert.equal(report.confirmedFindings[0]?.finding,"DIMINISHING_RETURNS");
});

test("stale, rejected, or non-causal evaluations never become confirmed findings",()=>{
 const report=buildPromotionDoseLearningReport({experiments:[experiment],history:[
  {experimentId:experiment.id,evaluation:curve({staleAfter:"2026-05-01T00:00:00Z"}),evaluatedAt:"2026-05-01T00:00:00Z"},
 ],now:"2026-05-15T00:00:00Z"});
 assert.equal(report.freshCausalCurveCount,0);
 assert.equal(report.confirmedFindings.length,0);
});

test("report preserves arm sample counts and distinguishes experiment status from evaluation history",()=>{
 const planned={...experiment,status:"RUNNING" as const};
 const report=buildPromotionDoseLearningReport({experiments:[planned],history:[
  {experimentId:experiment.id,evaluation:curve(),evaluatedAt:"2026-05-01T00:00:00Z"},
 ],now:"2026-05-15T00:00:00Z"});
 assert.equal(report.experiments[0]?.status,"RUNNING");
 assert.deepEqual(report.experiments[0]?.armCounts,{CONTROL:10,LOW:10,MEDIUM:10,HIGH:10});
});
