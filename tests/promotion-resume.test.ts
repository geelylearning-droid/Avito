import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionChildActionPlan } from "../src/application/promotion/cpx-child-action-plan.js";
import { resumePersistedPromotionBatch } from "../src/application/promotion/persisted-promotion-batch.js";

const parent:any={id:"p",decisionId:"d",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:10,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T18:00:00Z",createdAt:"2026-10-30T16:00:00Z"};
const cut:any={id:"cut",listingId:"l1",itemId:1,phase:"CUT",operation:"SET_MANUAL",payload:{itemID:1,actionTypeID:2,bidPenny:10,limitPenny:20},financialDeltaKopecks:-10};
const add:any={id:"add",listingId:"l2",itemId:2,phase:"ADD",operation:"SET_AUTO",payload:{itemID:2,actionTypeID:2,budgetPenny:30,budgetType:"1d"},financialDeltaKopecks:10};
const batch:any={parentActionPlanId:"p",children:[cut,add],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:10,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};

test("resume reconciles uncertain cut before executing add",async()=>{
 const plans=new Map<string,any>(),records=new Map<string,any>();
 const store:any={saveActionPlan:async(p:any)=>plans.set(p.id,p),saveExecutionRecord:async(r:any)=>records.set(r.actionPlanId,r),findExecutionRecord:async(id:string)=>records.get(id)??null,findActionPlan:async(id:string)=>plans.get(id)??null,appendAuditEvent:async()=>{},settleReservation:async()=> "COMMITTED"};
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});
 await store.saveActionPlan(cutPlan); await store.saveExecutionRecord({id:"e1",actionPlanId:cutPlan.id,result:"UNCERTAIN",startedAt:"2026-10-30T16:10:00Z"});
 const called:string[]=[];
 const result=await resumePersistedPromotionBatch({store,parent,batch,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z",resolver:{resolve:async()=> "SUCCEEDED"},runChild:async(p:any)=>{called.push(String(p.payload.childMutationId));return {id:"e2",actionPlanId:p.id,result:"SUCCEEDED",startedAt:"2026-10-30T16:30:00Z",completedAt:"2026-10-30T16:31:00Z"};}});
 assert.deepEqual(called,["add"]); assert.equal(result.status,"SUCCEEDED");
});

test("resume reconciles an existing uncertain child after parent expiry but does not create new paid actions",async()=>{
 const plans=new Map<string,any>(),records=new Map<string,any>();
 const store:any={saveActionPlan:async(p:any)=>plans.set(p.id,p),saveExecutionRecord:async(r:any)=>records.set(r.actionPlanId,r),findExecutionRecord:async(id:string)=>records.get(id)??null,findActionPlan:async(id:string)=>plans.get(id)??null,appendAuditEvent:async()=>{},settleReservation:async()=> "COMMITTED",activeReservationKopecks:async()=>10};
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});
 await store.saveActionPlan(cutPlan);
 await store.saveExecutionRecord({id:"e1",actionPlanId:cutPlan.id,result:"UNCERTAIN",startedAt:"2026-10-30T16:10:00Z"});
 const called:string[]=[];
 const result=await resumePersistedPromotionBatch({store,parent,batch,now:"2026-10-30T18:30:00Z",expiresAt:"2026-10-30T17:30:00Z",resolver:{resolve:async()=> "SUCCEEDED"},runChild:async(p:any)=>{called.push(String(p.payload.childMutationId));return {id:"e2",actionPlanId:p.id,result:"SUCCEEDED",startedAt:"2026-10-30T18:30:00Z",completedAt:"2026-10-30T18:31:00Z"};}});
 assert.deepEqual(called,[]);
 assert.equal(result.status,"BLOCKED");
 assert.equal(result.progress.childStates.cut,"SUCCEEDED");
 assert.match(result.reason,/expired/);
});
test("persisted child plan mismatch blocks recovery rather than trusting old progress",async()=>{
 const plans=new Map<string,any>(),records=new Map<string,any>();
 const store:any={saveActionPlan:async(p:any)=>plans.set(p.id,p),saveExecutionRecord:async(r:any)=>records.set(r.actionPlanId,r),findExecutionRecord:async(id:string)=>records.get(id)??null,findActionPlan:async(id:string)=>plans.get(id)??null,appendAuditEvent:async()=>{},settleReservation:async()=> "COMMITTED"};
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T16:10:00Z",expiresAt:"2026-10-30T17:00:00Z"});
 await store.saveActionPlan({...cutPlan,payload:{...cutPlan.payload,bidPenny:999}});
 await assert.rejects(resumePersistedPromotionBatch({store,parent,batch,now:"2026-10-30T16:30:00Z",expiresAt:"2026-10-30T17:30:00Z",resolver:{resolve:async()=> "UNKNOWN"},runChild:async(p:any)=>({id:"e",actionPlanId:p.id,result:"SUCCEEDED",startedAt:"2026-10-30T16:30:00Z",completedAt:"2026-10-30T16:31:00Z"})}),/does not match batch definition/);
});
