import assert from "node:assert/strict";
import test from "node:test";
import { selectExperimentFactor } from "../src/application/learning/experiment-factor-policy.js";

const repeated = (factor: string, improved: number, worsened: number, unclear = 0) => ({
  hypothesisKey: factor,
  observations: improved + worsened + unclear,
  improved,
  worsened,
  unclear,
});

test("keeps the default factor without repeated evidence", () => {
  assert.deepEqual(selectExperimentFactor({
    stage: "IMPRESSION_TO_VIEW",
    defaultFactor: "COVER",
    evidence: [{ factor: "COVER", global: repeated("cover", 2, 1) }],
  }), { factor: "COVER", reason: "DEFAULT" });
});

test("keeps a factor with repeated positive evidence", () => {
  assert.deepEqual(selectExperimentFactor({
    stage: "IMPRESSION_TO_VIEW",
    defaultFactor: "COVER",
    evidence: [{ factor: "COVER", global: repeated("cover", 7, 3) }],
  }), { factor: "COVER", reason: "REPEATED_IMPROVEMENT" });
});

test("avoids a repeatedly worsening factor when a safe alternative exists", () => {
  assert.deepEqual(selectExperimentFactor({
    stage: "IMPRESSION_TO_VIEW",
    defaultFactor: "COVER",
    evidence: [
      { factor: "COVER", global: repeated("cover", 2, 8) },
      { factor: "TITLE", global: repeated("title", 6, 3, 1) },
    ],
  }), { factor: "TITLE", reason: "AVOID_REPEATED_WORSENING" });
});

test("contextual repeated evidence takes precedence over global evidence", () => {
  assert.deepEqual(selectExperimentFactor({
    stage: "VIEW_TO_CONTACT",
    defaultFactor: "DESCRIPTION",
    evidence: [
      {
        factor: "DESCRIPTION",
        global: repeated("description-global", 8, 2),
        contextual: repeated("description-context", 2, 8),
      },
    ],
  }), { factor: "TITLE", reason: "AVOID_REPEATED_WORSENING" });
});

test("does not escape to an alternative that also repeatedly worsens", () => {
  assert.deepEqual(selectExperimentFactor({
    stage: "CONTACT_TO_QUALIFIED",
    defaultFactor: "OFFER",
    evidence: [
      { factor: "OFFER", global: repeated("offer", 1, 9) },
      { factor: "DESCRIPTION", global: repeated("description", 2, 8) },
    ],
  }), { factor: "OFFER", reason: "DEFAULT" });
});
