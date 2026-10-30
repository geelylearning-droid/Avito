import assert from "node:assert/strict";
import test from "node:test";
import { loadPromotionBatchProgressForBatch } from "../src/application/promotion/audited-promotion-child-runner.js";
import { buildPromotionChildActionPlan } from "../src/application/promotion/cpx-child-action-plan.js";

const parent:any={id:"p",decisionId:"d",actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET",target:{scope:"listings"},payload:{},payloadHash:"h",preconditions:{platformMutationContract:"VERIFIED",requiresAtomicReconciliation:true},maxCommitmentKopecks:100,idempotencyKey:"i",requiresApproval:true,expiresAt:"2026-10-30T15:00:00Z",createdAt:"2026-10-30T13:00:00Z"};
const cut:any={id:"cut",listingId:"l1",itemId:1,phase:"CUT",operation:"SET_MANUAL",payload:{itemID:1,actionTypeID:2,bidPenny:10,limitPenny:20},financialDeltaKopecks:-10};
const add:any={id:"add",listingId:"l2",itemId:2,phase:"ADD",operation:"SET_AUTO",payload:{itemID:2,actionTypeID:2,budgetPenny:30,budgetType:"1d"},financialDeltaKopecks:10};
const batch:any={parentActionPlanId:"p",children:[cut,add],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:10,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};

test("restart progress is reconstructed from deterministic audited child plan ids",async()=>{
 const cutPlan=buildPromotionChildActionPlan({parent,batch,child:cut,createdAt:"2026-10-30T13:10:00Z",expiresAt:"2026-10-30T14:00:00Z"});
 const seen:string[]=[];
 const store:any={findExecutionRecord:async(id:string)=>{seen.push(id);return id===cutPlan.id?{id:"e1",actionPlanId:id,result:"SUCCEEDED",startedAt:"2026-10-30T13:10:00Z",completedAt:"2026-10-30T13:10:01Z"}:null;}};
 const progress=await loadPromotionBatchProgressForBatch({parent,batch,store,createdAt:"2026-10-30T13:30:00Z",expiresAt:"2026-10-30T14:30:00Z"});
 assert.deepEqual(progress.childStates,{cut:"SUCCEEDED",add:"PENDING"});
 assert.equal(seen.length,2);
 assert.ok(seen.includes(cutPlan.id));
});
