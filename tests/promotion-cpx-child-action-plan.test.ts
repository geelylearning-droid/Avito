import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionChildActionPlan } from "../src/application/promotion/cpx-child-action-plan.js";

const parent:any={id:"parent",decisionId:"decision",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:1000,idempotencyKey:"parent-key",requiresApproval:true,expiresAt:"2026-10-30T14:00:00Z",createdAt:"2026-10-30T12:00:00Z"};
const cut:any={id:"cut-1",listingId:"listing-1",itemId:123,phase:"CUT",operation:"SET_MANUAL",payload:{itemID:123,actionTypeID:5,bidPenny:700,limitPenny:8000},financialDeltaKopecks:-2000};
const add:any={id:"add-1",listingId:"listing-2",itemId:456,phase:"ADD",operation:"SET_MANUAL",payload:{itemID:456,actionTypeID:5,bidPenny:800,limitPenny:6500},financialDeltaKopecks:1500};
const batch:any={parentActionPlanId:"parent",children:[cut,add],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:1500,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};

test("child CPX plan persists exact item identity and target state for reconciliation",()=>{
 const plan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T12:10:00Z",expiresAt:"2026-10-30T13:10:00Z"});
 assert.equal(plan.actionType,"CPX_SET_MANUAL");
 assert.equal(plan.payload.itemID,123);
 assert.equal(plan.payload.actionTypeID,5);
 assert.equal(plan.payload.bidPenny,700);
 assert.equal(plan.payload.limitPenny,8000);
 assert.equal(plan.maxCommitmentKopecks,0);
 assert.equal(plan.preconditions.requiresExactReconciliation,true);
});

test("addition child reserves only its positive financial delta",()=>{
 const plan=buildPromotionChildActionPlan({parent,batch,child:add,createdAt:"2026-10-30T12:10:00Z",expiresAt:"2026-10-30T13:10:00Z"});
 assert.equal(plan.maxCommitmentKopecks,1500);
 assert.equal(plan.payload.phase,"ADD");
});

test("child idempotency is stable across plan creation retries",()=>{
 const a=buildPromotionChildActionPlan({parent,batch,child:add,createdAt:"2026-10-30T12:10:00Z",expiresAt:"2026-10-30T13:10:00Z"});
 const b=buildPromotionChildActionPlan({parent,batch,child:add,createdAt:"2026-10-30T12:20:00Z",expiresAt:"2026-10-30T13:20:00Z"});
 assert.equal(a.idempotencyKey,b.idempotencyKey);
 assert.equal(a.id,b.id);
});

test("child plan fails closed for unverified mutation contract",()=>{
 assert.throws(()=>buildPromotionChildActionPlan({parent:{...parent,preconditions:{...parent.preconditions,platformMutationContract:"UNVERIFIED"}},batch,child:cut,createdAt:"2026-10-30T12:10:00Z",expiresAt:"2026-10-30T13:10:00Z"}),/not verified/);
});


test("child action plan cannot outlive its approved parent plan",()=>{
 assert.throws(()=>buildPromotionChildActionPlan({parent,batch,child:add,createdAt:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:01:00Z"}),/expiry exceeds parent/);
});

test("child action plan cannot be created after parent plan expiry",()=>{
 assert.throws(()=>buildPromotionChildActionPlan({parent,batch,child:add,createdAt:"2026-10-30T14:00:00Z",expiresAt:"2026-10-30T14:30:00Z"}),/parent promotion action plan has expired/);
});

test("child action plan rejects malformed parent or child time windows",()=>{
 assert.throws(()=>buildPromotionChildActionPlan({parent:{...parent,expiresAt:"invalid"},batch,child:add,createdAt:"2026-10-30T12:10:00Z",expiresAt:"2026-10-30T13:10:00Z"}),/Invalid promotion action plan time window/);
});
