import assert from "node:assert/strict";
import test from "node:test";
import { completeExperimentLearning } from "../src/application/experiments/learning-cycle.js";
import { scoreHypothesis } from "../src/application/learning/hypothesis-ranking.js";

function storedPlan(plan:any) {
  return {
    id:plan.id,decisionId:plan.decisionId,listingId:plan.listingId,hypothesisKey:plan.hypothesisKey,
    status:"RUNNING",changedFactor:plan.factor,design:plan.design,primaryMetric:plan.primaryMetric,
    minimumDenominator:plan.minimumDenominator,materialChange:plan.materialChange,controls:plan.controls,
    baselineFrom:plan.baselineFrom,baselineTo:plan.baselineTo,experimentFrom:plan.testFrom,experimentTo:plan.testTo,controlNotes:{},
  };
}

function trustedEvents(experimentId:string, count:number, contaminate=false) {
  const assignments = Array.from({length:count}, (_, index) => ({
    experimentId, unitId:"u"+index,
    arm:(index % 2 === 0 ? "CONTROL" : "TREATMENT") as "CONTROL" | "TREATMENT",
    variantId:index % 2 === 0 ? "c1" : "t1", assignedAt:"2026-10-08T00:00:00Z",
  }));
  const exposures = assignments.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  if (contaminate && exposures.length) exposures[0] = {...exposures[0]!,variantId:"wrong"};
  const contexts = assignments.map((assignment) => ({experimentId,unitId:assignment.unitId,priceKopecks:10_000_000,promoted:false,listingAgeDays:10,propertyType:"APARTMENT",capturedAt:"2026-10-08T00:00:00Z"}));
  return {assignments,exposures,contexts};
}

test("observational experiment persists outcome but does not update evidence", async () => {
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
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"BEFORE_AFTER",createdAt:"2026-10-01",
  };
  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store, plan,
    baseline:{listingId:"l1",impressions:5000,views:500},
    observed:{listingId:"l1",impressions:5000,views:700},
    evaluatedAt:"2026-10-16",
  });
  assert.equal(result.verdict,"IMPROVED");
  assert.equal(evidence,undefined);
  assert.equal(outcomes,1);
  assert.equal(experiments,1);
});

test("only repeated strong evidence can bias recommendations", () => {
  assert.equal(scoreHypothesis({hypothesisKey:"x",observations:10,improved:8,worsened:2,unclear:0}).eligibleForRecommendationBias,true);
  assert.equal(scoreHypothesis({hypothesisKey:"x",observations:3,improved:3,worsened:0,unclear:0}).eligibleForRecommendationBias,false);
});


test("learning evidence rejects observational outcomes", async () => {
  const { updateLearningEvidence } = await import("../src/application/learning/evidence-learning.js");
  const base = { hypothesisKey:"IMPRESSION_TO_VIEW:COVER", observations:0, improved:0, worsened:0, unclear:0 };
  const outcome = {
    id:"o5", decisionId:"d5", metric:"IMPRESSION_TO_VIEW",
    baseline:{value:0.10,denominator:5000}, observed:{value:0.14,denominator:5000},
    verdict:"IMPROVED" as const, causalClaimAllowed:false as const, learningEligible:false,
    evaluatedAt:"2026-10-29T13:00:00Z",
  };
  assert.deepEqual(updateLearningEvidence(base, base.hypothesisKey, outcome), base);
});


test("internally consistent controlled exposure does not prove channel delivery or update causal learning", async () => {
  let evidence:any;
  const trusted = trustedEvents("e2", 130000);
  let savedOutcome:any;
  let savedExperiment:any;
  const store:any = {
    saveOutcome: async (outcome:any) => { savedOutcome = outcome; },
    saveExperiment: async (experiment:any) => { savedExperiment = experiment; },
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence = next; },
    getControlledAssignments: async () => trusted.assignments,
    getControlledExposures: async () => trusted.exposures,
    getControlledUnitContexts: async () => trusted.contexts,
  };
  const plan:any = {
    id:"e2",decisionId:"d2",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01",baselineTo:"2026-10-08",testFrom:"2026-10-08",testTo:"2026-10-15",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"CONTROLLED",createdAt:"2026-10-01",
  };
  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store,
    plan,
    baseline:{listingId:"l1",impressions:1,views:1},
    observed:{listingId:"l1",impressions:1,views:1},
    control:{listingId:"l1",impressions:65000,views:6500},
    treatment:{listingId:"l1",impressions:65000,views:9100},
    controlledEvidence:{
      design:"CONTROLLED",
      assignmentIntegrity:true,
      exposureVerified:true,
      deliveryVerified:true,
      contaminationDetected:false,
      balanceVerified:true,
      controlExposedUnits:50,
      treatmentExposedUnits:50,
      controlDenominator:5000,
      treatmentDenominator:5000,
    },
    evaluatedAt:"2026-10-16T00:00:00Z",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedOutcome.causalClaimAllowed,false);
  assert.equal(savedOutcome.learningEligible,false);
  assert.equal(evidence,undefined);
  assert.equal(savedExperiment.controlNotes.controlledEvidence.controlDenominator,65000);
  assert.equal(savedExperiment.controlNotes.controlledEvidence.treatmentDenominator,65000);
  assert.ok(savedExperiment.controlNotes.controlledEvidence.controlExposedUnits > 0);
  assert.ok(savedExperiment.controlNotes.controlledEvidence.treatmentExposedUnits > 0);
  assert.equal(savedExperiment.controlNotes.controlledEvidence.deliveryVerified,false);
});

test("controlled experiment with contamination never updates learning", async () => {
  let evidence:any;
  const trusted = trustedEvents("e3", 10000, true);
  const store:any = {
    saveOutcome: async () => {},
    saveExperiment: async () => {},
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence = next; },
    getControlledAssignments: async () => trusted.assignments,
    getControlledExposures: async () => trusted.exposures,
    getControlledUnitContexts: async () => trusted.contexts,
  };
  const plan:any = {
    id:"e3",decisionId:"d3",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01",baselineTo:"2026-10-08",testFrom:"2026-10-08",testTo:"2026-10-15",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"CONTROLLED",createdAt:"2026-10-01",
  };
  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store,
    plan,
    baseline:{listingId:"l1",impressions:1,views:1},
    observed:{listingId:"l1",impressions:1,views:1},
    control:{listingId:"l1",impressions:5000,views:500},
    treatment:{listingId:"l1",impressions:5000,views:700},
    controlledEvidence:{
      design:"CONTROLLED",
      assignmentIntegrity:true,
      exposureVerified:true,
      deliveryVerified:true,
      contaminationDetected:true,
      balanceVerified:true,
      controlExposedUnits:50,
      treatmentExposedUnits:50,
      controlDenominator:5000,
      treatmentDenominator:5000,
    },
    evaluatedAt:"2026-10-16T00:00:00Z",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(evidence,undefined);
});


test("derived assignment evidence overrides forged caller flags", async () => {
  let evidence:any;
  const trusted = trustedEvents("e4", 100, true);
  let savedOutcome:any;
  const store:any = {
    saveOutcome: async (outcome:any) => { savedOutcome = outcome; },
    saveExperiment: async () => {},
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence = next; },
    getControlledAssignments: async () => trusted.assignments,
    getControlledExposures: async () => trusted.exposures,
    getControlledUnitContexts: async () => trusted.contexts,
  };
  const plan:any = {
    id:"e4",decisionId:"d4",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01",baselineTo:"2026-10-08",testFrom:"2026-10-08",testTo:"2026-10-15",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"CONTROLLED",createdAt:"2026-10-01",
  };
  const assignments = Array.from({length:100}, (_, index) => ({
    experimentId:"e4", unitId:"u"+index,
    arm:(index % 2 === 0 ? "CONTROL" : "TREATMENT") as "CONTROL" | "TREATMENT",
    variantId:index % 2 === 0 ? "c1" : "t1", assignedAt:"2026-10-08",
  }));
  const exposures = assignments.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  exposures[0] = {...exposures[0]!,variantId:"wrong"};

  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store,plan,
    baseline:{listingId:"l1",impressions:1,views:1},
    observed:{listingId:"l1",impressions:1,views:1},
    control:{listingId:"l1",impressions:50,views:5},
    treatment:{listingId:"l1",impressions:50,views:10},
    controlledEvidence:{
      design:"CONTROLLED",assignmentIntegrity:true,exposureVerified:true,
      deliveryVerified:true,
      contaminationDetected:false,balanceVerified:true,controlExposedUnits:50,treatmentExposedUnits:50,controlDenominator:50,treatmentDenominator:50,
    },
    assignments,exposures,evaluatedAt:"2026-10-16",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedOutcome.learningEligible,false);
  assert.equal(evidence,undefined);
});


test("experiment cannot complete or learn before test window closes", async () => {
  let evidence:any;
  let savedExperiment:any;
  let savedOutcome:any;
  const trusted = trustedEvents("e5", 100);
  const store:any = {
    saveOutcome: async (outcome:any) => { savedOutcome = outcome; },
    saveExperiment: async (experiment:any) => { savedExperiment = experiment; },
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence = next; },
    getControlledAssignments: async () => trusted.assignments,
    getControlledExposures: async () => trusted.exposures,
    getControlledUnitContexts: async () => trusted.contexts,
  };
  const plan:any = {
    id:"e5",decisionId:"d5",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01T00:00:00Z",baselineTo:"2026-10-08T00:00:00Z",
    testFrom:"2026-10-08T00:00:00Z",testTo:"2026-10-15T00:00:00Z",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"CONTROLLED",createdAt:"2026-10-01T00:00:00Z",
  };
  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store,plan,
    baseline:{listingId:"l1",impressions:1,views:1},
    observed:{listingId:"l1",impressions:1,views:1},
    control:{listingId:"l1",impressions:5000,views:500},
    treatment:{listingId:"l1",impressions:5000,views:700},
    evaluatedAt:"2026-10-14T23:59:59Z",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedOutcome.learningEligible,false);
  assert.equal(savedExperiment.status,"RUNNING");
  assert.equal(evidence,undefined);
});

test("invalid evaluation timestamp fails closed and leaves experiment running", async () => {
  let savedExperiment:any;
  const store:any = {
    saveOutcome: async () => {},
    saveExperiment: async (experiment:any) => { savedExperiment = experiment; },
    getLearningEvidence: async () => undefined,
    saveLearningEvidence: async () => {},
  };
  const plan:any = {
    id:"e6",decisionId:"d6",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01",baselineTo:"2026-10-08",testFrom:"2026-10-08",testTo:"2026-10-15",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"BEFORE_AFTER",createdAt:"2026-10-01",
  };
  store.getExperiment = async () => storedPlan(plan);
  const result = await completeExperimentLearning({
    store,plan,
    baseline:{listingId:"l1",impressions:5000,views:500},
    observed:{listingId:"l1",impressions:5000,views:700},
    evaluatedAt:"not-a-date",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedExperiment.status,"RUNNING");
});


test("forged caller plan cannot shorten stored window or change material threshold", async () => {
  let savedOutcome:any;
  let savedExperiment:any;
  let evidence:any;
  const trusted = trustedEvents("e7", 130000);
  const registered:any = {
    id:"e7",decisionId:"d7",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01T00:00:00Z",baselineTo:"2026-10-08T00:00:00Z",
    testFrom:"2026-10-08T00:00:00Z",testTo:"2026-10-20T00:00:00Z",
    minimumDenominator:50,materialChange:0.20,controls:[],mutationAllowed:false,design:"CONTROLLED",createdAt:"2026-10-01T00:00:00Z",
  };
  const forged = {...registered,testTo:"2026-10-15T00:00:00Z",materialChange:0.01};
  const store:any = {
    getExperiment: async () => storedPlan(registered),
    saveOutcome: async (outcome:any) => { savedOutcome=outcome; },
    saveExperiment: async (experiment:any) => { savedExperiment=experiment; },
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence=next; },
    getControlledAssignments: async () => trusted.assignments,
    getControlledExposures: async () => trusted.exposures,
    getControlledUnitContexts: async () => trusted.contexts,
  };
  const result = await completeExperimentLearning({
    store,plan:forged,
    baseline:{listingId:"l1",impressions:1,views:1},observed:{listingId:"l1",impressions:1,views:1},
    control:{listingId:"l1",impressions:65000,views:6500},treatment:{listingId:"l1",impressions:65000,views:7800},
    evaluatedAt:"2026-10-16T00:00:00Z",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedOutcome.learningEligible,false);
  assert.equal(savedExperiment.status,"RUNNING");
  assert.equal(savedExperiment.experimentTo,"2026-10-20T00:00:00Z");
  assert.equal(savedExperiment.materialChange,0.20);
  assert.equal(evidence,undefined);
});


test("caller cannot evaluate a stored experiment under another listing identity", async () => {
  let savedOutcome:any;
  let evidence:any;
  const registered:any = {
    id:"e8",decisionId:"d8",listingId:"l1",stage:"IMPRESSION_TO_VIEW",factor:"COVER",
    hypothesisKey:"IMPRESSION_TO_VIEW:COVER",primaryMetric:"IMPRESSION_TO_VIEW",
    baselineFrom:"2026-10-01T00:00:00Z",baselineTo:"2026-10-08T00:00:00Z",
    testFrom:"2026-10-08T00:00:00Z",testTo:"2026-10-15T00:00:00Z",
    minimumDenominator:50,materialChange:0.05,controls:[],mutationAllowed:false,design:"BEFORE_AFTER",createdAt:"2026-10-01T00:00:00Z",
  };
  const forged = {...registered,listingId:"l-other"};
  const store:any = {
    getExperiment: async () => storedPlan(registered),
    saveOutcome: async (outcome:any) => { savedOutcome=outcome; },
    saveExperiment: async () => {},
    getLearningEvidence: async () => evidence,
    saveLearningEvidence: async (next:any) => { evidence=next; },
  };
  const result = await completeExperimentLearning({
    store,plan:forged,
    baseline:{listingId:"l-other",impressions:5000,views:500},
    observed:{listingId:"l-other",impressions:5000,views:900},
    evaluatedAt:"2026-10-16T00:00:00Z",
  });
  assert.equal(result.verdict,"INSUFFICIENT_DATA");
  assert.equal(savedOutcome.learningEligible,false);
  assert.equal(evidence,undefined);
});
