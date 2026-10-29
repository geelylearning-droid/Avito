import assert from "node:assert/strict";
import test from "node:test";
import { AvitoCpxReconciliationResolver } from "../src/integrations/avito/cpx-reconciliation-resolver.js";

const record:any={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z",externalCorrelationId:"123"};

test("CPX reconciliation confirms success only from explicit active state",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return {promotions:[{itemID:123,active:true}]};}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
});

test("CPX reconciliation stays unknown for absence, inactive or contract drift",async()=>{
 for(const raw of [{promotions:[]},{promotions:[{itemID:123,active:false}]},{unexpected:true}]){
  const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return raw;}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
  assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
 }
});

test("CPX reconciliation stays unknown on read failure",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){throw new Error("network");}},{async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});


test("CPX reconciliation uses persisted remove intent",async()=>{
 const plans={async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_REMOVE",target:{},payload:{avitoOperation:"removePromotion"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}};
 const absent=new AvitoCpxReconciliationResolver({async cpxPromotions(){return {promotions:[]};}},plans);
 assert.equal(await absent.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
 const active=new AvitoCpxReconciliationResolver({async cpxPromotions(){return {promotions:[{itemID:123,active:true}]};}},plans);
 assert.equal(await active.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("unknown persisted CPX intent fails closed",async()=>{
 const plans={async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"PORTFOLIO_BUDGET_ACTION",target:{},payload:{},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};}};
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return {promotions:[{itemID:123,active:true}]};}},plans);
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});
