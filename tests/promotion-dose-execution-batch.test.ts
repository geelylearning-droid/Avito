import assert from "node:assert/strict";
import test from "node:test";
import { decomposePromotionDoseActivation } from "../src/application/experiments/promotion-dose-execution-batch.js";

const plan=(verified:boolean)=>({
 id:"plan",decisionId:"decision",actionType:"AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT",
 target:{scope:"promotion-dose-experiment",experimentId:"exp"},
 payload:{experimentId:"exp",assignments:[
  {listingId:"l1",arm:"CONTROL",targetSpendKopecks:1000},
  {listingId:"l2",arm:"HIGH",targetSpendKopecks:4000},
 ]},
 payloadHash:"hash",preconditions:{platformMutationContract:verified?"VERIFIED":"UNVERIFIED",requiresAllAssignmentsReconciled:true},
 maxCommitmentKopecks:5000,requiresApproval:true,expiresAt:"2026-11-01T00:00:00Z",createdAt:"2026-10-30T00:00:00Z",
} as any);
const targets=[
 {listingId:"l1",itemID:11,actionTypeID:1,budgetPenny:1000,budgetType:"day" as const},
 {listingId:"l2",itemID:22,actionTypeID:1,budgetPenny:4000,budgetType:"day" as const},
];

test("dose activation remains non-executable while Avito mutation contract is unverified",()=>{
 const batch=decomposePromotionDoseActivation({plan:plan(false),targets});
 assert.equal(batch.executable,false);
 assert.ok(batch.blockers.includes("platform_mutation_contract_unverified"));
});

test("dose activation requires exact target spend for every randomized assignment",()=>{
 const batch=decomposePromotionDoseActivation({plan:plan(true),targets:[targets[0]!,{...targets[1]!,budgetPenny:3999}]});
 assert.ok(batch.blockers.includes("dose_target_mismatch:l2"));
 assert.equal(batch.children.length,1);
});

test("dose activation decomposes only when every explicit CPX target matches its assignment",()=>{
 const batch=decomposePromotionDoseActivation({plan:plan(true),targets});
 assert.deepEqual(batch.blockers,[]);
 assert.equal(batch.children.length,2);
 assert.equal(batch.assignmentCount,2);
 assert.equal(batch.children[1]?.arm,"HIGH");
 assert.equal(batch.children[1]?.targetSpendKopecks,4000);
});
