import assert from "node:assert/strict";
import test from "node:test";
import type { PortfolioOptimizationItem } from "../src/application/agent/portfolio-optimizer.js";

test("portfolio item contract separates optimization priority from financial scaling permission",()=>{
  const item={
    listingId:"l1",propertyId:"p1",priorityScore:0.9,budgetScalingEligible:false,
    result:{analysis:{} as never,strategy:{} as never,status:"READY_FOR_REVIEW",summary:"test"} as never,
    card:{} as never,
  } satisfies PortfolioOptimizationItem;
  assert.equal(item.priorityScore,0.9);
  assert.equal(item.budgetScalingEligible,false);
});
