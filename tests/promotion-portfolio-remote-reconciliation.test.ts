import assert from "node:assert/strict";
import test from "node:test";
import { reconcilePromotionBatchProgress } from "../src/application/promotion/portfolio-remote-reconciliation.js";
import { evaluatePromotionBatchGate } from "../src/application/promotion/portfolio-reconciliation-gate.js";

const batch:any={parentActionPlanId:"parent",children:[{id:"cut",phase:"CUT"},{id:"add",phase:"ADD"}],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:100,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};
const record=(actionPlanId:string,result="SUCCEEDED")=>({id:"r-"+actionPlanId,actionPlanId,result,startedAt:"2026-10-30T10:00:00Z",completedAt:"2026-10-30T10:01:00Z"} as any);

test("successful mutation response does not unlock additions until remote exact state is confirmed",async()=>{
 const progress=await reconcilePromotionBatchProgress({batch,bindings:[{childId:"cut",actionPlanId:"cut-plan",executionRecord:record("cut-plan")}],resolver:{resolve:async()=>"UNKNOWN"}});
 assert.equal(progress.childStates.cut,"UNCERTAIN");
 assert.equal(evaluatePromotionBatchGate(batch,progress).status,"UNCERTAIN");
});

test("exact remote cut confirmation unlocks additions",async()=>{
 const progress=await reconcilePromotionBatchProgress({batch,bindings:[{childId:"cut",actionPlanId:"cut-plan",executionRecord:record("cut-plan")}],resolver:{resolve:async()=>"SUCCEEDED"}});
 assert.equal(evaluatePromotionBatchGate(batch,progress).status,"ADDS_PENDING");
});

test("failed child is terminal without another mutation attempt",async()=>{
 let calls=0;
 const progress=await reconcilePromotionBatchProgress({batch,bindings:[{childId:"cut",actionPlanId:"cut-plan",executionRecord:record("cut-plan","FAILED")}],resolver:{resolve:async()=>{calls++;return "UNKNOWN";}}});
 assert.equal(progress.childStates.cut,"FAILED");assert.equal(calls,0);
});

test("binding identity mismatch fails closed",async()=>{
 await assert.rejects(()=>reconcilePromotionBatchProgress({batch,bindings:[{childId:"cut",actionPlanId:"wrong",executionRecord:record("cut-plan")}],resolver:{resolve:async()=>"SUCCEEDED"}}),/mismatch/);
});
