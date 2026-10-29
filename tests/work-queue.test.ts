import assert from "node:assert/strict";
import test from "node:test";
import { buildWorkQueue } from "../src/application/agent/work-queue.js";
import type { Decision } from "../src/domain/model.js";

function decision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: "d1",
    listingId: "l1",
    problem: "test",
    evidence: [{ kind: "test", reference: "funnel" }],
    hypothesis: "test",
    recommendedAction: { mutationAllowed: false },
    expectedEffect: { direction: "improve" },
    confidence: 0.85,
    risk: "LOW",
    autonomyLevel: "L1",
    measurementPlan: { method: "experiment", changeOneFactorAtATime: true },
    rollbackCondition: { rule: "revert" },
    policyVersion: "test-v1",
    createdAt: "2026-10-29T00:00:00Z",
    ...overrides,
  };
}

test("work queue orders decisions by confidence, evidence and risk", () => {
  const queue = buildWorkQueue([
    decision({ id: "low", confidence: 0.4, risk: "MEDIUM", evidence: [] }),
    decision({ id: "high", confidence: 0.9, risk: "LOW", evidence: [{ kind: "a", reference: "1" }, { kind: "b", reference: "2" }] }),
  ]);
  assert.ok(queue[0]);
  assert.equal(queue[0].decision.id, "high");
  assert.equal(queue[0].priority, "CRITICAL");
});

test("non-L3 decisions require approval before execution", () => {
  const queue = buildWorkQueue([decision({ autonomyLevel: "L1", recommendedAction: { mutationAllowed: true } })]);
  assert.ok(queue[0]);
  assert.equal(queue[0].requiresApproval, true);
});

test("L3 read-only recommendation does not require approval", () => {
  const queue = buildWorkQueue([decision({ autonomyLevel: "L3", recommendedAction: { mutationAllowed: false } })]);
  assert.ok(queue[0]);
  assert.equal(queue[0].requiresApproval, false);
});
