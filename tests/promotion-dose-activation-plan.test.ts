import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionDoseActivationPlan } from "../src/application/experiments/promotion-dose-activation-plan.js";

const experiment:any={
 id:"exp-1",decisionId:"dec-1",scopeKey:"PROPERTY_TYPE:FLAT",status:"PLANNED",
 assignments:[
  {experimentId:"exp-1",listingId:"l1",arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T10:00:00Z"},
  {experimentId:"exp-1",listingId:"l2",arm:"LOW",targetSpendKopecks:10000,assignedAt:"2026-10-30T10:00:00Z"},
  {experimentId:"exp-1",listingId:"l3",arm:"MEDIUM",targetSpendKopecks:20000,assignedAt:"2026-10-30T10:00:00Z"},
  {experimentId:"exp-1",listingId:"l4",arm:"HIGH",targetSpendKopecks:30000,assignedAt:"2026-10-30T10:00:00Z"},
 ],
 measurementWindow:{startsAt:"2026-10-30T10:00:00Z",endsAt:"2026-11-06T10:00:00Z"},
 createdAt:"2026-10-30T10:00:00Z",minimumListingsPerArm:1
};

test("dose activation plan binds every randomized assignment and financial commitment",()=>{
 const plan=buildPromotionDoseActivationPlan({experiment,createdAt:"2026-10-30T10:00:00Z",expiresAt:"2026-10-30T11:00:00Z"});
 assert.equal(plan.actionType,"AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT");
 assert.equal(plan.maxCommitmentKopecks,60000);
 assert.equal(plan.preconditions.platformMutationContract,"UNVERIFIED");
 assert.equal(plan.preconditions.transitionToRunningOnlyAfterConfirmedReconciliation,true);
 assert.equal((plan.payload.assignments as any[]).length,4);
});

test("dose activation cannot be built for an already running experiment",()=>{
 assert.throws(()=>buildPromotionDoseActivationPlan({experiment:{...experiment,status:"RUNNING"},createdAt:"2026-10-30T10:00:00Z",expiresAt:"2026-10-30T11:00:00Z"}),/Only a PLANNED/);
});

test("dose activation idempotency is stable for the same experiment assignments",()=>{
 const a=buildPromotionDoseActivationPlan({experiment,createdAt:"2026-10-30T10:00:00Z",expiresAt:"2026-10-30T11:00:00Z"});
 const b=buildPromotionDoseActivationPlan({experiment,createdAt:"2026-10-30T10:05:00Z",expiresAt:"2026-10-30T11:00:00Z"});
 assert.equal(a.idempotencyKey,b.idempotencyKey);
});
