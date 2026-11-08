import assert from "node:assert/strict";
import test from "node:test";
import { AvitoCpxReconciliationResolver } from "../src/integrations/avito/cpx-reconciliation-resolver.js";

const record:any={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z",externalCorrelationId:"123"};
const wrap=(items:any[])=>({items,raw:{}});

test("CPX manual reconciliation requires the exact persisted bid and limit",async()=>{
 const plan:any={id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual",itemID:123,actionTypeID:5,bidPenny:700,limitPenny:50000},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};
 const plans={async findActionPlan(){return plan;}};
 const exact=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:700,limitPenny:50000},autoPromotion:null}]);}},plans);
 assert.equal(await exact.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
 const wrongBid=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:600,limitPenny:50000},autoPromotion:null}]);}},plans);
 assert.equal(await wrongBid.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("CPX auto reconciliation requires exact budget and period",async()=>{
 const plan:any={id:"p1",decisionId:"d1",actionType:"CPX_SET_AUTO",target:{},payload:{avitoOperation:"setAuto",itemID:123,actionTypeID:5,budgetPenny:50000,budgetType:"7d"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};
 const plans={async findActionPlan(){return plan;}};
 const exact=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:null,autoPromotion:{budgetPenny:50000,budgetType:"7d"}}]);}},plans);
 assert.equal(await exact.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
 const wrongPeriod=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:null,autoPromotion:{budgetPenny:50000,budgetType:"30d"}}]);}},plans);
 assert.equal(await wrongPeriod.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("CPX remove reconciliation requires an explicit empty promotion row",async()=>{
 const plan:any={id:"p1",decisionId:"d1",actionType:"CPX_REMOVE",target:{},payload:{avitoOperation:"removePromotion",itemID:123},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};
 const plans={async findActionPlan(){return plan;}};
 const absent=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([]);}},plans);
 assert.equal(await absent.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
 const active=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:700,limitPenny:null},autoPromotion:null}]);}},plans);
 assert.equal(await active.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("unknown or malformed persisted CPX intent fails closed",async()=>{
 const plans={async findActionPlan(){return {id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"} as any;}};
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([]);}},plans);
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});


test("CPX manual reconciliation does not accept a matching bid while auto promotion is also active",async()=>{
 const plan:any={id:"p1",decisionId:"d1",actionType:"CPX_SET_MANUAL",target:{},payload:{avitoOperation:"setManual",itemID:123,actionTypeID:5,bidPenny:700,limitPenny:50000},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};
 const plans={async findActionPlan(){return plan;}};
 const contradictory=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:700,limitPenny:50000},autoPromotion:{budgetPenny:50000,budgetType:"7d"}}]);}},plans);
 assert.equal(await contradictory.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});

test("CPX auto reconciliation does not accept a matching budget while manual promotion is also active",async()=>{
 const plan:any={id:"p1",decisionId:"d1",actionType:"CPX_SET_AUTO",target:{},payload:{avitoOperation:"setAuto",itemID:123,actionTypeID:5,budgetPenny:50000,budgetType:"7d"},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"};
 const plans={async findActionPlan(){return plan;}};
 const contradictory=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:700,limitPenny:50000},autoPromotion:{budgetPenny:50000,budgetType:"7d"}}]);}},plans);
 assert.equal(await contradictory.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});


test("CPX reconciliation rejects a persisted plan whose id does not match the requested plan",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return wrap([]);}},{
  async findActionPlan(){return {id:"other",decisionId:"d1",actionType:"CPX_REMOVE",target:{},payload:{avitoOperation:"removePromotion",itemID:123},payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z"} as any;}
 });
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});
