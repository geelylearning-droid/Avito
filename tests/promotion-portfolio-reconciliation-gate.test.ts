import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePromotionBatchGate } from "../src/application/promotion/portfolio-reconciliation-gate.js";

const batch:any={parentActionPlanId:"p",children:[{id:"c1",phase:"CUT"},{id:"a1",phase:"ADD"}],cutCount:1,addCount:1,maximumAdditionalCommitmentKopecks:100,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers:[]};

test("additions remain locked until every cut is confirmed",()=>{
 assert.deepEqual(evaluatePromotionBatchGate(batch,{childStates:{}}),{nextChildIds:["c1"],status:"CUTS_PENDING",reason:"execute_and_reconcile_cuts_first"});
 assert.deepEqual(evaluatePromotionBatchGate(batch,{childStates:{c1:"SUCCEEDED"}}),{nextChildIds:["a1"],status:"ADDS_PENDING",reason:"cuts_confirmed_before_additions"});
});
test("uncertain cut blocks additions and requires reconciliation",()=>{
 const gate=evaluatePromotionBatchGate(batch,{childStates:{c1:"UNCERTAIN"}});
 assert.equal(gate.status,"UNCERTAIN");assert.deepEqual(gate.nextChildIds,[]);
});
test("failed cut terminates batch before additions",()=>assert.equal(evaluatePromotionBatchGate(batch,{childStates:{c1:"FAILED"}}).status,"FAILED"));
test("batch succeeds only after all exact child states are confirmed",()=>assert.equal(evaluatePromotionBatchGate(batch,{childStates:{c1:"SUCCEEDED",a1:"SUCCEEDED"}}).status,"SUCCEEDED"));
test("unknown execution child fails closed",()=>assert.equal(evaluatePromotionBatchGate(batch,{childStates:{ghost:"SUCCEEDED"}}).status,"BLOCKED"));
