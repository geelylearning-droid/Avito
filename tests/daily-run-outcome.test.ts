import assert from "node:assert/strict";
import test from "node:test";
import { classifyDailyAgentRunOutcome } from "../src/application/agent/daily-run-outcome.js";

test("marks a run failed when every attempted listing analysis failed", () => {
  assert.equal(classifyDailyAgentRunOutcome({ analyzed: 0, failed: 4 }), "FAILED");
});

test("keeps partially successful runs successful while exposing per-listing failures", () => {
  assert.equal(classifyDailyAgentRunOutcome({ analyzed: 3, failed: 1 }), "SUCCEEDED");
});

test("an empty portfolio is a successful no-op", () => {
  assert.equal(classifyDailyAgentRunOutcome({ analyzed: 0, failed: 0 }), "SUCCEEDED");
});
