import test from "node:test";
import assert from "node:assert/strict";
import { patternFromPromotionEvaluation, refreshPatternStatus } from "../src/application/experiments/pattern-knowledge.js";
import type { ExperimentEvaluation } from "../src/application/experiments/promotion-experiment.js";

test("validated experiment becomes a validated pattern with expiry", () => {
  const evaluation: ExperimentEvaluation = {
    experimentId: "exp-1",
    status: "VALIDATED",
    confidence: "HIGH",
    treatmentMeanMarginPerRuble: 1.2,
    controlMeanMarginPerRuble: 1,
    relativeLift: 0.2,
    actualTreatmentRomI: 0.2,
    actualControlRomI: 0,
    pValue: 0.01,
    sampleSize: { treatment: 30, control: 30 },
    evidence: ["ok"],
    patternCandidate: {
      status: "VALIDATED",
      statement: "Тестовая закономерность",
      effect: 0.2,
      confidence: "HIGH",
      limitations: ["Нужна повторная проверка"],
    },
  };
  const pattern = patternFromPromotionEvaluation(evaluation, "2026-11-06T00:00:00Z", "pattern-1", 30);
  assert.equal(pattern.status, "VALIDATED");
  assert.equal(pattern.causalEligible, false);
  assert.equal(pattern.effect, 0.2);
  assert.equal(pattern.sample.treatment, 30);
  assert.ok(pattern.staleAfter);
  assert.equal(refreshPatternStatus(pattern, "2026-12-07T00:00:00Z").status, "STALE");
});

test("insufficient evidence never becomes validated", () => {
  const evaluation: ExperimentEvaluation = {
    experimentId: "exp-2",
    status: "INSUFFICIENT_DATA",
    confidence: "INSUFFICIENT_DATA",
    sampleSize: { treatment: 2, control: 2 },
    evidence: [],
  };
  const pattern = patternFromPromotionEvaluation(evaluation, "2026-11-06T00:00:00Z", "pattern-2");
  assert.equal(pattern.status, "INSUFFICIENT_DATA");
});
