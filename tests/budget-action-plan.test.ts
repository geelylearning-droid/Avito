import assert from "node:assert/strict";
import test from "node:test";
import { buildBudgetActionPlans } from "../src/application/budget/action-plan-builder.js";
import { buildApprovalRequest } from "../src/application/budget/approval-planner.js";

test("budget allocation becomes immutable approval-required action",()=>{
 const decision:any={
  id:"d1",propertyId:"p1",listingId:"l1",recommendedAction:{factor:"COVER"},
  confidence:.9,risk:"LOW",problem:"weak view rate",expectedEffect:{stage:"IMPRESSION_TO_VIEW"}
 };
 const plans=buildBudgetActionPlans({
  budgetPlan:{
   budgetKopecks:1000,allocatedKopecks:500,remainingKopecks:500,executionAllowed:false,
   allocations:[{decisionId:"d1",allocatedKopecks:500,expectedValueKopecks:1500,expectedRoi:2,confidenceAdjustedScore:2}],
   skipped:[]
  },
  decisions:[decision],createdAt:"2026-10-29T10:00:00Z",expiresAt:"2026-10-30T10:00:00Z"
 });
 assert.equal(plans.length,1);
 assert.equal(plans[0]?.requiresApproval,true);
 assert.equal(plans[0]?.maxCommitmentKopecks,500);
 assert.equal(plans[0]?.payload.confidenceAdjustedScore,2);
 assert.equal(plans[0]?.payloadHash.length,64);
});

test("approval is bound to exact action payload",()=>{
 const plan:any={
  id:"a1",decisionId:"d1",actionType:"PORTFOLIO_BUDGET_ACTION",target:{listingId:"l1"},
  payload:{allocatedKopecks:500},payloadHash:"abc",preconditions:{},maxCommitmentKopecks:500,
  idempotencyKey:"x",requiresApproval:true,expiresAt:"2026-10-30T10:00:00Z",createdAt:"2026-10-29T10:00:00Z"
 };
 const approval=buildApprovalRequest({plan,approvedBy:"operator",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T23:00:00Z"});
 assert.equal(approval.actionPlanId,"a1");
 assert.equal(approval.payloadHash,"abc");
 assert.equal(approval.maxCommitmentKopecks,500);
});


test("approval cannot outlive or start after the action plan",()=>{
 const plan:any={
  id:"a1",decisionId:"d1",actionType:"PORTFOLIO_BUDGET_ACTION",target:{listingId:"l1"},
  payload:{allocatedKopecks:500},payloadHash:"abc",preconditions:{},maxCommitmentKopecks:500,
  idempotencyKey:"x",requiresApproval:true,expiresAt:"2026-10-30T10:00:00Z",createdAt:"2026-10-29T10:00:00Z"
 };
 assert.throws(()=>buildApprovalRequest({
  plan,approvedBy:"operator",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-31T00:00:00Z"
 }),/cannot outlive/);
 assert.throws(()=>buildApprovalRequest({
  plan,approvedBy:"operator",approvedAt:"2026-10-30T11:00:00Z",expiresAt:"2026-10-30T12:00:00Z"
 }),/expired action plan/);
 assert.throws(()=>buildApprovalRequest({
  plan,approvedBy:"operator",approvedAt:"bad",expiresAt:"2026-10-29T12:00:00Z"
 }),/timestamps must be valid/);
});
