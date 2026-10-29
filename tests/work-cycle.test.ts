import assert from "node:assert/strict";
import test from "node:test";
import { nextAfterPreflight, canTransition, nextAfterExecution, transitionCycle, type WorkCycle } from "../src/application/agent/work-cycle.js";

test("autonomous cycle follows observe to execution and learning", () => {
  let cycle: WorkCycle = { id: "c1", state: "OBSERVE", updatedAt: "2026-10-29T12:00:00Z" };
  for (const state of ["ANALYZE","DECIDE","PREFLIGHT","EXECUTE","MEASURE","LEARN","REPORT","OBSERVE"] as const) {
    cycle = transitionCycle(cycle, state, "2026-10-29T12:01:00Z");
  }
  assert.equal(cycle.state, "OBSERVE");
});

test("financial execution can require an explicit approval state", () => {
  assert.equal(canTransition("PREFLIGHT", "AWAIT_APPROVAL"), true);
  assert.equal(canTransition("AWAIT_APPROVAL", "EXECUTE"), true);
  assert.equal(canTransition("PREFLIGHT", "EXECUTE"), true);
});

test("uncertain execution always enters reconciliation", () => {
  assert.equal(nextAfterExecution("UNCERTAIN"), "RECONCILE");
  assert.equal(nextAfterExecution("SUCCEEDED"), "MEASURE");
  assert.equal(nextAfterExecution("FAILED"), "MEASURE");
});

test("illegal transitions fail closed", () => {
  assert.throws(
    () => transitionCycle(
      { id: "c1", state: "OBSERVE", updatedAt: "2026-10-29T12:00:00Z" },
      "EXECUTE",
      "2026-10-29T12:01:00Z",
    ),
    /Invalid work-cycle transition/,
  );
});
