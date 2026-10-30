import assert from "node:assert/strict";
import test from "node:test";
import { optimizePortfolioBudget } from "../src/application/budget/portfolio-optimizer.js";

const decision=(id:string):any=>({id});

test("allocates higher ROI first without exceeding total budget",()=>{
 const plan=optimizePortfolioBudget(1000,800,[
  {decision:decision("a"),requestedKopecks:600,economic:{decisionId:"a",expectedValueKopecks:1200,evidenceComplete:true,missing:[]}},
  {decision:decision("b"),requestedKopecks:400,economic:{decisionId:"b",expectedValueKopecks:1600,evidenceComplete:true,missing:[]}},
 ]);
 assert.equal(plan.allocations[0]?.decisionId,"b");
 assert.ok(plan.allocatedKopecks<=1000);
 assert.equal(plan.executionAllowed,false);
});

test("rejects incomplete economics and actions above cap",()=>{
 const plan=optimizePortfolioBudget(1000,500,[
  {decision:decision("a"),requestedKopecks:300,economic:{decisionId:"a",evidenceComplete:false,missing:["downstreamConversion"]}},
  {decision:decision("b"),requestedKopecks:700,economic:{decisionId:"b",expectedValueKopecks:2000,evidenceComplete:true,missing:[]}},
 ]);
 assert.equal(plan.allocations.length,0);
 assert.equal(plan.skipped.length,2);
});

test("does not allocate negative expected ROI",()=>{
 const plan=optimizePortfolioBudget(1000,1000,[
  {decision:decision("a"),requestedKopecks:500,economic:{decisionId:"a",expectedValueKopecks:400,evidenceComplete:true,missing:[]}},
 ]);
 assert.equal(plan.allocations.length,0);
 assert.equal(plan.skipped[0]?.reason,"non_positive_expected_roi");
});


test("rejects non-integer money and non-finite economic values",()=>{
 assert.throws(()=>optimizePortfolioBudget(Number.NaN,1000,[]),/Invalid budget cap/);
 assert.throws(()=>optimizePortfolioBudget(1000,10.5,[]),/Invalid budget cap/);
 const plan=optimizePortfolioBudget(1000,1000,[
  {decision:decision("fractional"),requestedKopecks:100.5,economic:{decisionId:"fractional",expectedValueKopecks:300,evidenceComplete:true,missing:[]}},
  {decision:decision("nan"),requestedKopecks:100,economic:{decisionId:"nan",expectedValueKopecks:Number.NaN,evidenceComplete:true,missing:[]}},
 ]);
 assert.equal(plan.allocations.length,0);
 assert.equal(plan.skipped.find(x=>x.decisionId==="fractional")?.reason,"budget_guardrail");
 assert.equal(plan.skipped.find(x=>x.decisionId==="nan")?.reason,"invalid_expected_value");
});


test("marginal ROMI evidence overrides historical average ROI for allocation order",()=>{
 const plan=optimizePortfolioBudget(1000,800,[
  {decision:decision("historically-strong"),requestedKopecks:500,economic:{decisionId:"historically-strong",expectedValueKopecks:1500,evidenceComplete:true,missing:[]},marginal:{listingId:"l1",additionalSpendKopecks:500,expectedIncrementalMarginKopecks:600,marginalRomi:0.2,confidence:0.9,eligible:true}},
  {decision:decision("next-ruble-strong"),requestedKopecks:500,economic:{decisionId:"next-ruble-strong",expectedValueKopecks:900,evidenceComplete:true,missing:[]},marginal:{listingId:"l2",additionalSpendKopecks:500,expectedIncrementalMarginKopecks:1000,marginalRomi:1,confidence:0.8,eligible:true}},
 ]);
 assert.equal(plan.allocations[0]?.decisionId,"next-ruble-strong");
});

test("portfolio refuses marginal scaling without full ROMI evidence",()=>{
 const plan=optimizePortfolioBudget(1000,800,[
  {decision:decision("a"),requestedKopecks:500,economic:{decisionId:"a",expectedValueKopecks:1500,evidenceComplete:true,missing:[]},marginal:{listingId:"l1",additionalSpendKopecks:500,confidence:0.8,eligible:false,reason:"full_romi_history_required"}},
 ]);
 assert.equal(plan.allocations.length,0);
 assert.equal(plan.skipped[0]?.reason,"full_romi_history_required");
});

test("portfolio refuses marginal estimate calculated for a different spend increment",()=>{
 const plan=optimizePortfolioBudget(1000,800,[
  {decision:decision("a"),requestedKopecks:500,economic:{decisionId:"a",expectedValueKopecks:1500,evidenceComplete:true,missing:[]},marginal:{listingId:"l1",additionalSpendKopecks:400,expectedIncrementalMarginKopecks:800,marginalRomi:1,confidence:0.8,eligible:true}},
 ]);
 assert.equal(plan.allocations.length,0);
 assert.equal(plan.skipped[0]?.reason,"marginal_spend_mismatch");
});


test("confidence adjusts marginal ROMI ranking",()=>{
 const plan=optimizePortfolioBudget(500,500,[
  {decision:decision("high-raw-low-confidence"),requestedKopecks:500,economic:{decisionId:"high-raw-low-confidence",expectedValueKopecks:1500,evidenceComplete:true,missing:[]},marginal:{listingId:"l1",additionalSpendKopecks:500,expectedIncrementalMarginKopecks:1250,marginalRomi:1.5,confidence:0.2,eligible:true}},
  {decision:decision("lower-raw-high-confidence"),requestedKopecks:500,economic:{decisionId:"lower-raw-high-confidence",expectedValueKopecks:1000,evidenceComplete:true,missing:[]},marginal:{listingId:"l2",additionalSpendKopecks:500,expectedIncrementalMarginKopecks:900,marginalRomi:0.8,confidence:0.9,eligible:true}},
 ]);
 assert.equal(plan.allocations[0]?.decisionId,"lower-raw-high-confidence");
 assert.equal(plan.skipped.find(x=>x.decisionId==="high-raw-low-confidence")?.reason,"insufficient_remaining_budget");
});
