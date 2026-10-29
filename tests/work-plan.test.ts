import assert from "node:assert/strict";
import test from "node:test";
import { buildAgentWorkPlan } from "../src/application/agent/work-plan.js";
import type { Listing, Property } from "../src/domain/model.js";

const property: Property = {
  id: "p1",
  propertyType: "apartment",
  status: "AVAILABLE",
  features: [],
  advantages: [],
  disadvantages: [],
  infrastructureFacts: [],
  transportFacts: [],
  targetAudiences: [],
  provenance: {},
  createdAt: "2026-10-29T00:00:00Z",
  updatedAt: "2026-10-29T00:00:00Z",
};

const listing: Listing = {
  id: "l1",
  propertyId: "p1",
  platform: "avito",
  state: "ACTIVE",
  autonomyLevel: "L1",
  createdAt: "2026-10-29T00:00:00Z",
  updatedAt: "2026-10-29T00:00:00Z",
};

test("agent work plan connects portfolio decisions to queue and preflight", () => {
  const plan = buildAgentWorkPlan({
    cycleId: "cycle-1",
    listings: [listing],
    properties: [property],
    windows: [],
    leads: [],
    now: "2026-10-29T01:00:00Z",
  });

  assert.equal(plan.portfolio.listingsAnalyzed, 1);
  assert.ok(Array.isArray(plan.queue));
  assert.equal(plan.cycle.state, "PREFLIGHT");
  assert.match(plan.cycle.reason ?? "", /no actionable decisions|queued=/);
});

test("empty portfolio still reaches preflight safely", () => {
  const plan = buildAgentWorkPlan({
    cycleId: "cycle-empty",
    listings: [],
    properties: [],
    windows: [],
    leads: [],
    now: "2026-10-29T01:00:00Z",
  });

  assert.equal(plan.portfolio.listingsAnalyzed, 0);
  assert.deepEqual(plan.queue, []);
  assert.equal(plan.cycle.state, "PREFLIGHT");
});
