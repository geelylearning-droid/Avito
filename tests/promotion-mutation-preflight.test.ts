import test from "node:test";
import assert from "node:assert/strict";
import { preflightPromotionMutation } from "../src/application/promotion/promotion-mutation-preflight.js";

const base = {
  itemId: "123456",
  currentMode: "manual" as const,
  currentBidKopecks: 500,
  currentLimitKopecks: 50000,
  minBidKopecks: 100,
  maxBidKopecks: 5000,
  minLimitKopecks: 1000,
  maxLimitKopecks: 100000,
  observedAt: "2026-10-30T10:00:00.000Z",
};

test("promotion preflight accepts a bounded manual mutation", () => {
  const result = preflightPromotionMutation(
    base,
    { itemId: "123456", targetMode: "manual", targetBidKopecks: 700, targetLimitKopecks: 50000 },
    "2026-10-30T10:05:00.000Z",
  );
  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
});

test("promotion preflight blocks a bid outside the observed platform bounds", () => {
  const result = preflightPromotionMutation(
    base,
    { itemId: "123456", targetMode: "manual", targetBidKopecks: 6000, targetLimitKopecks: 50000 },
    "2026-10-30T10:05:00.000Z",
  );
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("manual_bid_above_platform_maximum"));
});

test("promotion preflight blocks unknown current state", () => {
  const result = preflightPromotionMutation(
    { ...base, currentMode: "unknown" },
    { itemId: "123456", targetMode: "manual", targetBidKopecks: 700 },
    "2026-10-30T10:05:00.000Z",
  );
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("current_promotion_state_unknown"));
});

test("promotion preflight blocks a no-op instead of spending a mutation", () => {
  const result = preflightPromotionMutation(
    base,
    { itemId: "123456", targetMode: "manual", targetBidKopecks: 500, targetLimitKopecks: 50000 },
    "2026-10-30T10:05:00.000Z",
  );
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("promotion_mutation_is_noop"));
});

test("promotion preflight blocks stale state instead of treating a warning as permission", () => {
  const result = preflightPromotionMutation(
    base,
    { itemId: "123456", targetMode: "manual", targetBidKopecks: 700 },
    "2026-10-30T11:00:01.000Z",
  );
  assert.equal(result.ready, false);
  assert.ok(result.blockers.includes("promotion_state_observation_is_stale"));
});


test("auto promotion preflight validates budget range and period", () => {
  const state = { ...base, currentMode: "manual" as const, minBudgetKopecks: 1000, maxBudgetKopecks: 100000 };
  const valid = preflightPromotionMutation(state, {
    itemId: "123456", targetMode: "auto", targetBudgetKopecks: 50000, targetBudgetType: "7d",
  }, "2026-10-30T10:05:00.000Z");
  assert.equal(valid.ready, true);
  const invalid = preflightPromotionMutation(state, {
    itemId: "123456", targetMode: "auto", targetBudgetKopecks: 500, targetBudgetType: "forever",
  }, "2026-10-30T10:05:00.000Z");
  assert.ok(invalid.blockers.includes("auto_budget_below_platform_minimum"));
  assert.ok(invalid.blockers.includes("auto_budget_period_invalid"));
});

test("auto promotion no-op is blocked when budget and period already match", () => {
  const result = preflightPromotionMutation({
    ...base, currentMode: "auto", currentBudgetKopecks: 50000, currentBudgetType: "7d",
  }, { itemId: "123456", targetMode: "auto", targetBudgetKopecks: 50000, targetBudgetType: "7d" },
  "2026-10-30T10:05:00.000Z");
  assert.ok(result.blockers.includes("promotion_mutation_is_noop"));
});
