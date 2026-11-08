import test from "node:test";
import assert from "node:assert/strict";
import { forecastPromotionDoseBudget } from "../src/application/experiments/promotion-dose-budget-forecast.js";
import type { CausalDoseResponseCurve } from "../src/application/experiments/promotion-dose-response.js";

const curve=(overrides:Partial<CausalDoseResponseCurve>={}):CausalDoseResponseCurve=>({
 experimentId:"exp-forecast",scopeKey:"COMPLEX_A:APARTMENT:2",status:"VALIDATED",
 confidence:"HIGH",causalEligible:true,validatedAt:"2026-05-01T00:00:00Z",staleAfter:"2026-06-01T00:00:00Z",
 arms:{
  CONTROL:{listings:10,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},
  LOW:{listings:10,meanSpendKopecks:10000,meanImpressions:100,meanMarginKopecks:50000},
  MEDIUM:{listings:10,meanSpendKopecks:20000,meanImpressions:180,meanMarginKopecks:60000},
  HIGH:{listings:10,meanSpendKopecks:30000,meanImpressions:240,meanMarginKopecks:65000},
 },
 segments:[
  {fromSpendKopecks:0,toSpendKopecks:10000,incrementalSpendKopecks:10000,incrementalImpressions:100,impressionsPerRuble:1,impressionsLowerBound:0.8,incrementalMarginKopecks:50000,marginPerRuble:5,incrementalMarginLowerBoundKopecks:30000,incrementalMarginUpperBoundKopecks:70000,economicallyPositive:true},
  {fromSpendKopecks:10000,toSpendKopecks:20000,incrementalSpendKopecks:10000,incrementalImpressions:80,impressionsPerRuble:0.8,impressionsLowerBound:0.6,incrementalMarginKopecks:10000,marginPerRuble:1,incrementalMarginLowerBoundKopecks:5000,incrementalMarginUpperBoundKopecks:15000,economicallyPositive:false},
  {fromSpendKopecks:20000,toSpendKopecks:30000,incrementalSpendKopecks:10000,incrementalImpressions:60,impressionsPerRuble:0.6,impressionsLowerBound:0.4,incrementalMarginKopecks:5000,marginPerRuble:0.5,incrementalMarginLowerBoundKopecks:-5000,incrementalMarginUpperBoundKopecks:15000,economicallyPositive:false},
 ],
 diminishingReturns:true,limitations:[],...overrides,
});

test("forecasts the highest sequentially profitable tested dose and stops before an unprofitable tier",()=>{
 const result=forecastPromotionDoseBudget({curve:curve(),now:"2026-05-15T00:00:00Z",currentSpendKopecks:0});
 assert.equal(result.status,"RECOMMEND_TESTED_LEVEL");
 assert.equal(result.recommendedSpendKopecks,10000);
 assert.equal(result.recommendedSpendRub,100);
 assert.equal(result.profitableTranches,1);
 assert.equal(result.steps[0]?.decision,"FUNDABLE");
 assert.equal(result.steps[1]?.decision,"NOT_PROVEN_PROFITABLE");
 assert.equal(result.steps[2]?.decision,"ECONOMICALLY_UNATTRACTIVE");
});

test("does not skip a loss-making intermediate tranche to reach a later tier",()=>{
 const c=curve({segments:[
  curve().segments[0]!,
  {...curve().segments[1]!,incrementalMarginLowerBoundKopecks:0,incrementalMarginUpperBoundKopecks:5000},
  {...curve().segments[2]!,incrementalMarginLowerBoundKopecks:50000,incrementalMarginUpperBoundKopecks:70000},
 ]});
 const result=forecastPromotionDoseBudget({curve:c,now:"2026-05-15T00:00:00Z"});
 assert.equal(result.recommendedSpendKopecks,10000);
 assert.equal(result.profitableTranches,1);
});

test("stale or legacy curves without confidence bounds never produce a spend recommendation",()=>{
 const stale=forecastPromotionDoseBudget({curve:curve({staleAfter:"2026-05-10T00:00:00Z"}),now:"2026-05-15T00:00:00Z"});
 assert.equal(stale.status,"COLLECT_DATA");
 assert.equal(stale.recommendedSpendKopecks,null);
 const legacy=curve();
 legacy.segments[0]!.incrementalMarginLowerBoundKopecks=undefined;
 const missing=forecastPromotionDoseBudget({curve:legacy,now:"2026-05-15T00:00:00Z"});
 assert.equal(missing.status,"COLLECT_DATA");
 assert.equal(missing.recommendedSpendKopecks,null);
});
