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

  assert.equal(outcome.verdict, "NO_CLEAR_CHANGE");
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


test("large rate lift without enough precision remains unclear", () => {
  const outcome = evaluateOutcome({
    id: "o3",
    decisionId: "d3",
    metric: "IMPRESSION_TO_VIEW",
    baseline: { value: 0.10, denominator: 50 },
    observed: { value: 0.20, denominator: 50 },
    evaluatedAt: "2026-10-29T13:00:00Z",
  });
  assert.equal(outcome.verdict, "NO_CLEAR_CHANGE");
});

test("large and precise lift is classified as improved", () => {
  const outcome = evaluateOutcome({
    id: "o4",
    decisionId: "d4",
    metric: "IMPRESSION_TO_VIEW",
    baseline: { value: 0.10, denominator: 5000 },
    observed: { value: 0.14, denominator: 5000 },
    evaluatedAt: "2026-10-29T13:00:00Z",
  });
  assert.equal(outcome.verdict, "IMPROVED");
});
