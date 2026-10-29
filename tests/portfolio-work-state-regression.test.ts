import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePortfolioWork } from "../src/application/agent/portfolio-work-state.js";

function item(decision?: boolean) {
  return {
    listingId: "l1",
    propertyId: "p1",
    priorityScore: 1,
    card: {} as any,
    result: {
      analysis: {} as any,
      strategy: { nextAction: "observe" } as any,
      ...(decision ? { decision: { id: "d1" } as any } : {}),
      status: decision ? "READY_FOR_REVIEW" as const : "OBSERVE" as const,
      summary: "test",
    },
  } as any;
}

test("worsened experiment is ready only when a fresh decision exists", () => {
  const withDecision = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 1, queue: [item(true)], observing: [] },
    experiments: [{ listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "WORSENED" }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(withDecision.ready.length, 1);
  assert.equal(withDecision.states[0]?.status, "NEXT_HYPOTHESIS");

  const withoutDecision = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 0, queue: [], observing: [item(false)] },
    experiments: [{ listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "WORSENED" }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(withoutDecision.ready.length, 0);
  assert.equal(withoutDecision.states[0]?.status, "NEXT_HYPOTHESIS");
  assert.match(withoutDecision.suppressed[0]?.reason ?? "", /не сформировал новую подтвержденную гипотезу/);
});

test("completed improved experiment remains suppressed for stability observation", () => {
  const result = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 1, queue: [item(true)], observing: [] },
    experiments: [{ listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "IMPROVED" }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(result.ready.length, 0);
  assert.equal(result.states[0]?.status, "RESOLVED");
});

test("completed experiment without a trustworthy verdict is fail-closed", () => {
  const result = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 1, queue: [item(true)], observing: [] },
    experiments: [{ listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "INSUFFICIENT_DATA" }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(result.ready.length, 0);
  assert.equal(result.states[0]?.status, "WAITING_FOR_DATA");
});


test("improved experiment can re-enter after three-day stability window when a fresh bottleneck remains", () => {
  const result = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 1, queue: [item(true)], observing: [] },
    experiments: [{
      listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "IMPROVED",
      evaluatedAt: "2026-10-25T00:00:00Z",
    }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(result.ready.length, 1);
  assert.notEqual(result.states[0]?.status, "RESOLVED");
});

test("unclear experiment can be reconsidered after three-day waiting window", () => {
  const result = reconcilePortfolioWork({
    optimization: { analyzed: 1, failed: 0, failures: [], actionable: 1, queue: [item(true)], observing: [] },
    experiments: [{
      listingId: "l1", experimentId: "e1", status: "COMPLETED", verdict: "NO_CLEAR_CHANGE",
      evaluatedAt: "2026-10-25T00:00:00Z",
    }],
    now: "2026-10-29T00:00:00Z",
  });
  assert.equal(result.ready.length, 1);
  assert.notEqual(result.states[0]?.status, "WAITING_FOR_DATA");
});
