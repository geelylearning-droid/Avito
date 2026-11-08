import test from "node:test";
import assert from "node:assert/strict";
import { AvitoCpxReconciliationResolver } from "../src/integrations/avito/cpx-reconciliation-resolver.js";

const record:any={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-30T10:00:00Z",externalCorrelationId:"request-abc"};

function resolver(payload:Record<string,unknown>,items:any[]){
 return new AvitoCpxReconciliationResolver(
   {cpxPromotions:async(itemIDs:number[])=>{assert.deepEqual(itemIDs,[123]);return {items,raw:{}};}},
   {findActionPlan:async()=>({id:"p1",decisionId:"d1",actionType:String(payload.operation??"CPX"),target:{},payload,payloadHash:"h",preconditions:{},requiresApproval:true,expiresAt:"2026-10-30T12:00:00Z",createdAt:"2026-10-30T10:00:00Z"})},
 );
}

test("CPX reconciliation derives item identity from persisted action payload, not request correlation id",async()=>{
 const r=resolver({operation:"setManual",itemID:123,actionTypeID:5,bidPenny:500,limitPenny:1000},[{itemId:123,actionTypeId:5,manualPromotion:{bidPenny:500,limitPenny:1000},autoPromotion:null}]);
 assert.equal(await r.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
});

test("CPX remove cannot infer success from an absent promotion row",async()=>{
 const r=resolver({operation:"remove",itemID:123},[]);
 assert.equal(await r.resolve({actionPlanId:"p1",executionRecord:{...record,externalCorrelationId:undefined}}),"UNKNOWN");
});

test("CPX auto reconciliation rejects unsupported budget periods",async()=>{
 const r=resolver({operation:"setAuto",itemID:123,actionTypeID:5,budgetPenny:1000,budgetType:"forever"},[{itemId:123,actionTypeId:5,manualPromotion:null,autoPromotion:{budgetPenny:1000,budgetType:"forever"}}]);
 assert.equal(await r.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});
