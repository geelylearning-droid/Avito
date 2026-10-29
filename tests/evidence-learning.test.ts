import assert from "node:assert/strict";
import test from "node:test";
import { evidenceStrength, updateLearningEvidence } from "../src/application/learning/evidence-learning.js";

const outcome = {
  id: "o1",
  decisionId: "d1",
  metric: "VIEW_TO_CONTACT",
  baseline: { value: 0.05, denominator: 200 },
  observed: { value: 0.08, denominator: 200 },
  absoluteChange: 0.03,
  relativeChange: 0.6,
  verdict: "IMPROVED" as const,
  causalClaimAllowed: false as const,
  learningEligible: true,
  evaluatedAt: "2026-10-29T13:00:00Z",
};

test("repeated outcomes accumulate evidence without becoming causal proof", () => {
  let evidence = updateLearningEvidence(undefined, "cover-test", outcome);
  evidence = updateLearningEvidence(evidence, "cover-test", outcome);
  assert.equal(evidenceStrength(evidence), "INSUFFICIENT");

  evidence = updateLearningEvidence(evidence, "cover-test", outcome);
  assert.equal(evidenceStrength(evidence), "EARLY");
  assert.equal(evidence.improved, 3);
});

test("insufficient outcome is not learned", () => {
  const evidence = updateLearningEvidence(undefined, "x", {
    ...outcome,
    verdict: "INSUFFICIENT_DATA",
  });
  assert.equal(evidence.observations, 0);
});


test("observational outcome is not learned", () => {
  const evidence = updateLearningEvidence(undefined, "cover-test", {
    ...outcome,
    learningEligible: false,
  });
  assert.equal(evidence.observations, 0);
});
