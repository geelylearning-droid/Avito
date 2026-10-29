import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePortfolioWork } from "../src/application/agent/portfolio-work-state.js";
import type { PortfolioOptimizationItem } from "../src/application/agent/portfolio-optimizer.js";

test("COVER proposals are represented as planned experiments in listing work state", () => {
  const item = {
    listingId:"listing-1",propertyId:"property-1",priorityScore:1,
    result:{decision:{id:"decision-1"},coverExperiment:{plan:{id:"experiment-1"}},status:"READY_FOR_REVIEW"},
    card:{status:"REVIEW_EXPERIMENT"},
  } as unknown as PortfolioOptimizationItem;
  const work = reconcilePortfolioWork({
    optimization:{analyzed:1,failed:0,failures:[],actionable:1,queue:[item],observing:[]},
    now:"2026-10-29T00:00:00.000Z",
  });
  assert.equal(work.states.length,1);
  assert.equal(work.states[0]?.status,"EXPERIMENT_PLANNED");
  assert.equal(work.ready.length,1);
});
