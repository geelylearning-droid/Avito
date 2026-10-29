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
  assert.equal(work.states[0]?.experimentId,"experiment-1");
  assert.equal(work.ready.length,1);
});

test("listing analysis failures are persisted as an explicit work state", () => {
  const work = reconcilePortfolioWork({
    optimization: {
      analyzed: 0, failed: 1, failures: [{
        listingId: "listing-failed", propertyId: "property-failed", reason: "Target property not found",
      }], actionable: 0, queue: [], observing: [],
    },
    previousStates: [{
      listingId: "listing-failed", status: "ACTION_REQUIRED",
      experimentId: "experiment-1", updatedAt: "2026-10-28T00:00:00.000Z",
    }],
    now: "2026-10-29T00:00:00.000Z",
  });

  assert.equal(work.states.length, 1);
  assert.deepEqual(work.states[0], {
    listingId: "listing-failed", status: "ANALYSIS_FAILED",
    experimentId: "experiment-1", updatedAt: "2026-10-29T00:00:00.000Z",
    note: "Target property not found",
  });
  assert.equal(work.ready.length, 0);
  assert.equal(work.suppressed.length, 0);
});

test("an existing planned experiment suppresses duplicate plans across daily runs", () => {
  const item = {
    listingId:"listing-1",propertyId:"property-1",priorityScore:1,
    result:{decision:{id:"decision-2"},coverExperiment:{plan:{id:"new-experiment"}},status:"READY_FOR_REVIEW"},
    card:{status:"REVIEW_EXPERIMENT"},
  } as unknown as PortfolioOptimizationItem;
  const work = reconcilePortfolioWork({
    optimization:{analyzed:1,failed:0,failures:[],actionable:1,queue:[item],observing:[]},
    previousStates:[{
      listingId:"listing-1",status:"EXPERIMENT_PLANNED",
      experimentId:"existing-experiment",updatedAt:"2026-10-28T00:00:00.000Z",
    }],
    now:"2026-10-29T00:00:00.000Z",
  });

  assert.equal(work.ready.length,0);
  assert.equal(work.suppressed.length,1);
  assert.equal(work.states[0]?.status,"EXPERIMENT_PLANNED");
  assert.equal(work.states[0]?.experimentId,"existing-experiment");
});


test("a cancelled experiment does not block a replacement proposal", () => {
  const item = {
    listingId:"listing-cancelled",propertyId:"property-cancelled",priorityScore:1,
    result:{decision:{id:"decision-new"},coverExperiment:{plan:{id:"replacement-experiment"}},status:"READY_FOR_REVIEW"},
    card:{status:"REVIEW_EXPERIMENT"},
  } as unknown as PortfolioOptimizationItem;
  const work = reconcilePortfolioWork({
    optimization:{analyzed:1,failed:0,failures:[],actionable:1,queue:[item],observing:[]},
    previousStates:[{
      listingId:"listing-cancelled",status:"EXPERIMENT_PLANNED",
      experimentId:"cancelled-experiment",updatedAt:"2026-10-28T00:00:00.000Z",
    }],
    experiments:[{
      listingId:"listing-cancelled",experimentId:"cancelled-experiment",status:"CANCELLED",
    }],
    now:"2026-10-29T00:00:00.000Z",
  });

  assert.equal(work.ready.length,1);
  assert.equal(work.suppressed.length,0);
  assert.equal(work.states[0]?.status,"EXPERIMENT_PLANNED");
  assert.equal(work.states[0]?.experimentId,"replacement-experiment");
});
