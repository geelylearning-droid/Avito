import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionChildActionPlan } from "../src/application/promotion/cpx-child-action-plan.js";
import { loadPromotionBatchProgress, runPersistedPromotionBatch } from "../src/application/promotion/persisted-promotion-batch.js";

const parent:any={id:"p",decisionId:"d",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:10,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T18:00:00Z",createdAt:"2026-10-30T16:00:00Z"};
const cut:any={id:"cut",listingId:"l1",itemId:1,phase:"CUT",operation:"SET_MANUAL",payload:{itemID:1,actionTypeID:2,bidPenny:10,limitPenny:20},financialDeltaKopecks:-10};
const add:any={id:"add",listingId:"l2",itemId:2,phase:"ADD",operation:"SET_AUTO",payload:{itemID:2,actionTypeID:2,budgetPenny:30,budgetType:"1d"},financialDeltaKopecks:10};
const batch:any={parentActionPlanId:"p",children:[cut,add],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:10,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};
function store(){
 const plans=new Map<string,any>(),records=new Map<string,any>();
 return {plans,records,api:{saveActionPlan:async(p:any)=>{plans.set(p.id,p)},saveApproval:async()=>{},saveExecutionRecord:async(r:any)=>{records.set(r.actionPlanId,r)},findExecutionRecord:async(id:string)=>records.get(id)??null,findActionPlan:async(id:string)=>plans.get(id)??null,claimExecution:async()=>true,appendFinancialEntry:async()=>{},appendAuditEvent:async()=>{},committedTodayKopecks:async()=>0,reserveBudget:async()=>({reserved:true,reservedTotalKopecks:0}),settleReservation:async()=>"COMMITTED" as const}};
}
test("child action plan identity is stable across restarts",()=>{const a=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});const b=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:20:00Z",expiresAt:"2026-10-30T17:30:00Z"});assert.equal(a.id,b.id);});
test("persisted progress restores successful cut and runner executes only add",async()=>{const s=store();const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});await s.api.saveActionPlan(cutPlan);await s.api.saveExecutionRecord({id:"e1",actionPlanId:cutPlan.id,result:"SUCCEEDED",startedAt:"2026-10-30T16:10:00Z",completedAt:"2026-10-30T16:11:00Z"});const progress=await loadPromotionBatchProgress({store:s.api as any,parent,batch,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z"});assert.equal(progress.childStates.cut,"SUCCEEDED");const called:string[]=[];const result=await runPersistedPromotionBatch({store:s.api as any,parent,batch,progress,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z",runChild:async p=>{called.push(String(p.payload.childMutationId));return {id:"e2",actionPlanId:p.id,result:"SUCCEEDED",startedAt:"2026-10-30T16:30:00Z",completedAt:"2026-10-30T16:31:00Z"};}});assert.deepEqual(called,["add"]);assert.equal(result.status,"SUCCEEDED");});


test("uncertain cut is reconciled to remote success before add can resume",async()=>{
 const s=store();
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});
 await s.api.saveActionPlan(cutPlan);
 await s.api.saveExecutionRecord({id:"e-cut",actionPlanId:cutPlan.id,result:"UNCERTAIN",startedAt:"2026-10-30T16:10:00Z"});
 const {reconcilePromotionBatchProgress}=await import("../src/application/promotion/persisted-promotion-batch.js");
 const progress=await reconcilePromotionBatchProgress({
  store:s.api as any,parent,batch,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z",
  resolver:{resolve:async()=> "SUCCEEDED" as const}
 });
 assert.equal(progress.childStates.cut,"SUCCEEDED");
 assert.equal(progress.childStates.add,undefined);
 const called:string[]=[];
 const result=await runPersistedPromotionBatch({store:s.api as any,parent,batch,progress,now:"2026-10-30T16:31:00Z",expiresAt:"2026-10-30T17:30:00Z",runChild:async p=>{called.push(String(p.payload.childMutationId));return {id:"e-add",actionPlanId:p.id,result:"SUCCEEDED",startedAt:"2026-10-30T16:31:00Z",completedAt:"2026-10-30T16:32:00Z"};}});
 assert.deepEqual(called,["add"]);
 assert.equal(result.status,"SUCCEEDED");
});

test("inconclusive reconciliation keeps cut uncertain and blocks add",async()=>{
 const s=store();
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});
 await s.api.saveActionPlan(cutPlan);
 await s.api.saveExecutionRecord({id:"e-cut",actionPlanId:cutPlan.id,result:"UNCERTAIN",startedAt:"2026-10-30T16:10:00Z"});
 const {reconcilePromotionBatchProgress}=await import("../src/application/promotion/persisted-promotion-batch.js");
 const progress=await reconcilePromotionBatchProgress({
  store:s.api as any,parent,batch,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z",
  resolver:{resolve:async()=> "UNKNOWN" as const}
 });
 assert.equal(progress.childStates.cut,"UNCERTAIN");
 const called:string[]=[];
 const result=await runPersistedPromotionBatch({store:s.api as any,parent,batch,progress,now:"2026-10-30T16:31:00Z",expiresAt:"2026-10-30T17:30:00Z",runChild:async p=>{called.push(p.id);throw new Error("must not execute");}});
 assert.deepEqual(called,[]);
 assert.equal(result.status,"UNCERTAIN");
 assert.equal(result.reason,"cut_requires_reconciliation");
});
