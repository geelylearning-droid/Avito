import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionExperimentForBudgetPlan } from "../src/application/experiments/promotion-experiment-planner.js";

test("budget action plan automatically defines experiment treatment from allocations", () => {
  const experiment = buildPromotionExperimentForBudgetPlan({
    actionPlan: {
      id: "plan-1",
      decisionId: "decision-1",
      actionType: "AVITO_REALLOCATE_PROMOTION_BUDGET",
      target: { scope: "listings" },
      payload: { allocations: [{ listingId: "t-1", additionalSpendKopecks: 50000 }] },
      payloadHash: "hash",
      preconditions: {},
      requiresApproval: true,
      expiresAt: "2026-11-01T00:00:00Z",
      createdAt: "2026-10-30T00:00:00Z",
    },
    controlListingIds: ["c-1", "c-2"],
    startsAt: "2026-10-30T00:00:00Z",
    endsAt: "2026-11-06T00:00:00Z",
    createdAt: "2026-10-30T00:00:00Z",
  });
  assert.deepEqual(experiment.treatmentListingIds, ["t-1"]);
  assert.deepEqual(experiment.controlListingIds, ["c-1", "c-2"]);
  assert.equal(experiment.actionPlanId, "plan-1");
});

test("budget experiment refuses non-budget action plans", () => {
  assert.throws(() => buildPromotionExperimentForBudgetPlan({
    actionPlan: {
      id: "plan-2", decisionId: "decision-2", actionType: "AVITO_UPDATE_PRICE", target: { scope: "listing" },
      payload: { allocations: [{ listingId: "t-1" }] }, payloadHash: "hash", preconditions: {},
      requiresApproval: true, expiresAt: "2026-11-01T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
    },
    controlListingIds: ["c-1"], startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z",
    createdAt: "2026-10-30T00:00:00Z",
  }));
});
