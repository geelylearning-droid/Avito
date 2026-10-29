import assert from "node:assert/strict";
import test from "node:test";
import { evaluateOutcome } from "../src/application/learning/outcome-evaluator.js";

test("before-after improvement never becomes a causal claim", () => {
  const outcome = evaluateOutcome({
    id: "o1",
    decisionId: "d1",
    metric: "VIEW_TO_CONTACT",
    baseline: { value: 0.05, denominator: 200 },
    observed: { value: 0.08, denominator: 220 },
    evaluatedAt: "2026-10-29T13:00:00Z",
  });

  assert.equal(outcome.verdict, "IMPROVED");
  assert.equal(outcome.causalClaimAllowed, false);
});

test("small samples remain insufficient", () => {
  const outcome = evaluateOutcome({
    id: "o2",
    decisionId: "d2",
    metric: "VIEW_TO_CONTACT",
    baseline: { value: 0.05, denominator: 10 },
    observed: { value: 0.2, denominator: 10 },
    evaluatedAt: "2026-10-29T13:00:00Z",
  });

  assert.equal(outcome.verdict, "INSUFFICIENT_DATA");
  assert.equal(outcome.relativeChange, undefined);
});
