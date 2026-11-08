import assert from "node:assert/strict";
import test from "node:test";
import { deriveControlledEvidence } from "../src/application/experiments/controlled-evidence.js";

function contextsFor(assigned: ReturnType<typeof assignments>) {
  return assigned.map((assignment) => ({experimentId:"e1",unitId:assignment.unitId,priceKopecks:10_000_000,promoted:false,listingAgeDays:10,propertyType:"APARTMENT",capturedAt:"2026-10-08T00:00:00Z"}));
}

function assignments(count:number) {
  return Array.from({length:count}, (_, index) => ({
    experimentId:"e1",
    unitId:"u" + index,
    arm:(index % 2 === 0 ? "CONTROL" : "TREATMENT") as "CONTROL" | "TREATMENT",
    variantId:index % 2 === 0 ? "c1" : "t1",
    assignedAt:"2026-10-29T00:00:00Z",
  }));
}

test("controlled evidence is derived from matching assignments and exposures", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts:contextsFor(assigned),controlDenominator:1200,treatmentDenominator:1500});
  assert.equal(result.evidence.assignmentIntegrity,true);
  assert.equal(result.evidence.exposureVerified,true);
  assert.equal(result.evidence.deliveryVerified,false);
  assert.equal(result.evidence.contaminationDetected,false);
  assert.equal(result.evidence.balanceVerified,true);
  assert.equal(result.evidence.controlExposedUnits,50);
  assert.equal(result.evidence.treatmentExposedUnits,50);
  assert.equal(result.evidence.controlDenominator,1200);
  assert.equal(result.evidence.treatmentDenominator,1500);
});

test("mismatched variant marks contamination and blocks verified exposure", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  exposures[0] = {...exposures[0]!, variantId:"wrong"};
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures});
  assert.equal(result.evidence.contaminationDetected,true);
  assert.equal(result.evidence.exposureVerified,false);
});

test("conflicting assignment destroys assignment integrity", () => {
  const assigned = assignments(100);
  assigned.push({...assigned[0]!, arm:"TREATMENT", variantId:"t1"});
  const exposures = assigned.slice(0,100).map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures});
  assert.equal(result.evidence.assignmentIntegrity,false);
  assert.equal(result.evidence.exposureVerified,false);
});

test("missing exposures cannot be declared verified", () => {
  const assigned = assignments(100);
  const exposures = assigned.slice(0,99).map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures});
  assert.equal(result.evidence.exposureVerified,false);
  assert.equal(result.evidence.treatmentExposedUnits,49);
});


test("controlled evidence rejects materially imbalanced covariates", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  const contexts = assigned.map((assignment,index) => ({
    experimentId:"e1",unitId:assignment.unitId,
    priceKopecks: assignment.arm === "CONTROL" ? 10_000_000 : 13_000_000,
    promoted:false,listingAgeDays:10,propertyType:"APARTMENT",capturedAt:"2026-10-08T00:00:00Z",
  }));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts});
  assert.equal(result.evidence.balanceVerified,false);
});

test("controlled evidence accepts balanced covariates", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  const contexts = assigned.map((assignment,index) => ({
    experimentId:"e1",unitId:assignment.unitId,
    priceKopecks:10_000_000 + (index % 2) * 10_000,
    promoted:index % 4 < 2,listingAgeDays:10 + (index % 3),propertyType:"APARTMENT",capturedAt:"2026-10-08T00:00:00Z",
  }));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts});
  assert.equal(result.evidence.balanceVerified,true);
});


test("controlled evidence fails closed when trusted context is absent", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  const missing = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures});
  const empty = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts:[]});
  assert.equal(missing.evidence.balanceVerified,false);
  assert.equal(empty.evidence.balanceVerified,false);
});


test("post-treatment context snapshots cannot establish balance", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:assignedAt}));
  const contexts = contextsFor(assigned).map((context) => ({...context,capturedAt:"2026-10-09T00:00:00Z"}));
  const result = deriveControlledEvidence({
    experimentId:"e1",assignments:assigned,exposures,contexts,testFrom:"2026-10-08T00:00:00Z",
  });
  assert.equal(result.evidence.balanceVerified,false);
});


test("assignment after test start destroys assignment integrity", () => {
  const assigned = assignments(100);
  assigned[0] = {...assigned[0]!,assignedAt:"2026-10-09T00:00:00Z"};
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:"2026-10-10T00:00:00Z"}));
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts:contextsFor(assigned),testFrom:"2026-10-08T00:00:00Z",testTo:"2026-10-15T00:00:00Z"});
  assert.equal(result.evidence.assignmentIntegrity,false);
});

test("exposure outside test window is contamination", () => {
  const assigned = assignments(100).map((assignment) => ({...assignment,assignedAt:"2026-10-08T00:00:00Z"}));
  const exposures = assigned.map(({assignedAt,...assignment}) => ({...assignment,exposedAt:"2026-10-10T00:00:00Z"}));
  exposures[0] = {...exposures[0]!,exposedAt:"2026-10-16T00:00:00Z"};
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts:contextsFor(assigned),testFrom:"2026-10-08T00:00:00Z",testTo:"2026-10-15T00:00:00Z"});
  assert.equal(result.evidence.contaminationDetected,true);
  assert.equal(result.evidence.exposureVerified,false);
});


test("listing exposure counts are not substituted for traffic denominators",()=>{
 const assigned=assignments(100);
 const exposures=assigned.map(({assignedAt,...assignment})=>({...assignment,exposedAt:assignedAt}));
 const result=deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures,contexts:contextsFor(assigned),controlDenominator:24000,treatmentDenominator:26000});
 assert.equal(result.evidence.controlExposedUnits,50);
 assert.equal(result.evidence.treatmentExposedUnits,50);
 assert.equal(result.evidence.controlDenominator,24000);
 assert.equal(result.evidence.treatmentDenominator,26000);
});


test("context selection uses the latest pre-test snapshot, not array order", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const contexts = contextsFor(assigned);
  const older = {...contexts[0]!, priceKopecks: 1_000_000, capturedAt: "2026-10-07T00:00:00Z"};
  contexts.push(older);
  const result = deriveControlledEvidence({
    experimentId:"e1", assignments:assigned, exposures, contexts,
    testFrom:"2026-10-09T00:00:00Z",
  });
  assert.equal(result.evidence.balanceVerified, true);
});

test("duplicate context snapshots at the same timestamp are ambiguous", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const contexts = contextsFor(assigned);
  contexts.push({...contexts[0]!, priceKopecks: 12_000_000});
  const result = deriveControlledEvidence({
    experimentId:"e1", assignments:assigned, exposures, contexts,
    testFrom:"2026-10-08T00:00:00Z",
  });
  assert.equal(result.evidence.balanceVerified, false);
});

test("invalid baseline context values cannot establish covariate balance", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const contexts = contextsFor(assigned);
  contexts[0] = {...contexts[0]!, priceKopecks: Number.POSITIVE_INFINITY};
  const result = deriveControlledEvidence({
    experimentId:"e1", assignments:assigned, exposures, contexts,
    testFrom:"2026-10-08T00:00:00Z",
  });
  assert.equal(result.evidence.balanceVerified, false);
});


test("matching internal assignment and exposure records never prove channel delivery", () => {
  const assigned = assignments(100);
  const exposures = assigned.map(({assignedAt, ...assignment}) => ({...assignment, exposedAt:assignedAt}));
  const result = deriveControlledEvidence({
    experimentId:"e1", assignments:assigned, exposures, contexts:contextsFor(assigned),
    controlDenominator:1200, treatmentDenominator:1500,
  });
  assert.equal(result.evidence.assignmentIntegrity, true);
  assert.equal(result.evidence.exposureVerified, true);
  assert.equal(result.evidence.deliveryVerified, false);
});
