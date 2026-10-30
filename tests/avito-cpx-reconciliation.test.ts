import assert from "node:assert/strict";
import test from "node:test";
import { AvitoCpxReconciliationResolver } from "../src/integrations/avito/cpx-reconciliation-resolver.js";

const record:any={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z",externalCorrelationId:"123"};
const typed=(manualPromotion:any,autoPromotion:any)=>({items:[{itemId:123,actionTypeId:5,manualPromotion,autoPromotion}],raw:{}});

test("CPX reconciliation confirms manual success only from typed manual state",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return typed({bidPenny:500,limitPenny:50000},null);}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
});

test("CPX reconciliation confirms auto success only from typed auto state",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return typed(null,{budgetPenny:50000,budgetType:"7d"});}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_AUTO",target:{},payload:{avitoOperation:"setAuto"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
});

test("CPX reconciliation stays unknown for wrong mode or absent item",async()=>{
 for(const raw of [typed(null,{budgetPenny:50000,budgetType:"7d"}),{items:[],raw:{}}]){
  const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return raw;}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
  assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
 }
});

test("CPX reconciliation stays unknown on read failure",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){throw new Error("network");}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("CPX remove stays unknown until the read contract exposes explicit removal proof",async()=>{
 const plans={async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_REMOVE",target:{},payload:{avitoOperation:"removePromotion"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}};
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return typed(null,null);}},plans);
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("unknown persisted CPX intent fails closed",async()=>{
 const plans={async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"PORTFOLIO_BUDGET_ACTION",target:{},payload:{},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}};
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return typed({bidPenny:500,limitPenny:null},null);}},plans);
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});
