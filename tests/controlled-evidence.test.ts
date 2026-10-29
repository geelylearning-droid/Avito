import assert from "node:assert/strict";
import test from "node:test";
import { deriveControlledEvidence } from "../src/application/experiments/controlled-evidence.js";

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
  const result = deriveControlledEvidence({experimentId:"e1",assignments:assigned,exposures});
  assert.equal(result.evidence.assignmentIntegrity,true);
  assert.equal(result.evidence.exposureVerified,true);
  assert.equal(result.evidence.contaminationDetected,false);
  assert.equal(result.evidence.balanceVerified,true);
  assert.equal(result.evidence.controlDenominator,50);
  assert.equal(result.evidence.treatmentDenominator,50);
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
  assert.equal(result.evidence.treatmentDenominator,49);
});
