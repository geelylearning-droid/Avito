import assert from "node:assert/strict";
import test from "node:test";
import { completeExperimentLearning } from "../src/application/experiments/learning-cycle.js";
import { scoreHypothesis } from "../src/application/learning/hypothesis-ranking.js";

test("completed experiment persists outcome and updates evidence", async () => {
  let evidence:any;
  let outcomes = 0;
  let experiments = 0;
  const store:any = {
    saveOutcome: async () => { outcomes += 1; },
    saveExperiment: async () => { experiments += 1; },
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence = next; },
  };
  const plan:any = {
    id:"e1",decisionId:"d1",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01",baselineTo:"2026-10-08",testFrom:"2026-10-08",testTo:"2026-10-15",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,createdAt:"2026-10-01",
  };
  const result = await completeExperimentLearning({
    store, plan,
    baseline:{listingId:"l1",impressions:5000,views:500},
    observed:{listingId:"l1",impressions:5000,views:700},
    evaluatedAt:"2026-10-16",
  });
  assert.equal(result.verdict,"IMPROVED");
  assert.equal(evidence.improved,1);
  assert.equal(outcomes,1);
  assert.equal(experiments,1);
});

test("only repeated strong evidence can bias recommendations", () => {
  assert.equal(scoreHypothesis({hypothesisKey:"x",observations:10,improved:8,worsened:2,unclear:0}).eligibleForRecommendationBias,true);
  assert.equal(scoreHypothesis({hypothesisKey:"x",observations:3,improved:3,worsened:0,unclear:0}).eligibleForRecommendationBias,false);
});
