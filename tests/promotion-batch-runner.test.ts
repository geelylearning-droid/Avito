import assert from "node:assert/strict";
import test from "node:test";
import { runPromotionExecutionBatch } from "../src/application/promotion/promotion-batch-runner.js";
const parent:any={id:"p",decisionId:"d",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:100,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T15:00:00Z",createdAt:"2026-10-30T13:00:00Z"};
const cut:any={id:"cut",listingId:"l1",itemId:1,phase:"CUT",operation:"SET_MANUAL",payload:{itemID:1,actionTypeID:2,bidPenny:10,limitPenny:20},financialDeltaKopecks:-10};
const add:any={id:"add",listingId:"l2",itemId:2,phase:"ADD",operation:"SET_AUTO",payload:{itemID:2,actionTypeID:2,budgetPenny:30,budgetType:"1d"},financialDeltaKopecks:10};
const batch:any={parentActionPlanId:"p",children:[cut,add],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:10,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};
const rec=(plan:any,result:string):any=>({id:"e",actionPlanId:plan.id,result,startedAt:"2026-10-30T13:10:00Z",...(result==="SUCCEEDED"||result==="FAILED"?{completedAt:"2026-10-30T13:10:01Z"}:{})});
test("cuts complete before additions",async()=>{const order:string[]=[];const result=await runPromotionExecutionBatch({parent,batch,now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>{order.push(String(p.payload.childMutationId));return rec(p,"SUCCEEDED");}}});assert.deepEqual(order,["cut","add"]);assert.equal(result.status,"SUCCEEDED");});
test("uncertain cut blocks additions",async()=>{const order:string[]=[];const result=await runPromotionExecutionBatch({parent,batch,now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>{order.push(String(p.payload.childMutationId));return rec(p,"UNCERTAIN");}}});assert.deepEqual(order,["cut"]);assert.equal(result.status,"UNCERTAIN");});
test("resume does not replay successful cut",async()=>{const order:string[]=[];const result=await runPromotionExecutionBatch({parent,batch,initialProgress:{childStates:{cut:"SUCCEEDED"}},now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>{order.push(String(p.payload.childMutationId));return rec(p,"SUCCEEDED");}}});assert.deepEqual(order,["add"]);assert.equal(result.status,"SUCCEEDED");});

test("malformed persisted progress blocks the batch",async()=>{
 const result=await runPromotionExecutionBatch({parent,batch,initialProgress:{childStates:{cut:"DONE" as any}},now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>rec(p,"SUCCEEDED")}});
 assert.equal(result.status,"BLOCKED");
 assert.equal(result.reason,"invalid_child_execution_state");
});
test("runner result for another action plan cannot unlock additions",async()=>{
 const order:string[]=[];
 const result=await runPromotionExecutionBatch({parent,batch,now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>{order.push(String(p.payload.childMutationId));return {...rec(p,"SUCCEEDED"),actionPlanId:"foreign-plan"};}}});
 assert.deepEqual(order,["cut"]);
 assert.equal(result.status,"UNCERTAIN");
 assert.equal(result.progress.childStates.cut,"UNCERTAIN");
 assert.equal(result.reason,"child_execution_record_untrusted_requires_reconciliation");
});
test("terminal child result without completion timestamp cannot unlock additions",async()=>{
 const order:string[]=[];
 const result=await runPromotionExecutionBatch({parent,batch,now:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z",runner:{run:async p=>{order.push(String(p.payload.childMutationId));return {...rec(p,"SUCCEEDED"),completedAt:undefined};}}});
 assert.deepEqual(order,["cut"]);
 assert.equal(result.status,"UNCERTAIN");
 assert.equal(result.progress.childStates.cut,"UNCERTAIN");
});
