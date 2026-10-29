import assert from "node:assert/strict";
import test from "node:test";
import { evaluateExecutionGate } from "../src/application/execution/guardrails.js";

const plan = {
  id: "plan1", decisionId: "d1", actionType: "PROMOTE", target: { listingId: "l1" },
  payload: { service: "x" }, payloadHash: "hash", preconditions: {},
  maxCommitmentKopecks: 1000, idempotencyKey: "idem-1", requiresApproval: true,
  expiresAt: "2026-10-30T00:00:00Z", createdAt: "2026-10-29T00:00:00Z",
};

const policy = {
  executionEnabled: true,
  allowedAutonomyLevels: ["L2" as const],
  dailyFinancialCapKopecks: 10000,
  perActionFinancialCapKopecks: 5000,
  requireApprovalForFinancialActions: true,
};

test("L2 paid action requires matching live approval", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2",
    committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z",
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("approval_missing"));
});

test("changed payload hash invalidates approval", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: "different", maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("approval_payload_mismatch"));
});

test("daily cap blocks otherwise approved action", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 9500,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: "hash", maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("daily_cap_exceeded"));
});
