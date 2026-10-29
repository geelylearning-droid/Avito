import assert from "node:assert/strict";
import test from "node:test";
import { AvitoCpxReconciliationResolver } from "../src/integrations/avito/cpx-reconciliation-resolver.js";

const record:any={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z",externalCorrelationId:"123"};

test("CPX reconciliation confirms success only from explicit active state",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return {promotions:[{itemID:123,active:true}]};}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"SUCCEEDED");
});

test("CPX reconciliation stays unknown for absence, inactive or contract drift",async()=>{
 for(const raw of [{promotions:[]},{promotions:[{itemID:123,active:false}]},{unexpected:true}]){
  const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){return raw;}});
  assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
 }
});

test("CPX reconciliation stays unknown on read failure",async()=>{
 const resolver=new AvitoCpxReconciliationResolver({async cpxPromotions(){throw new Error("network");}});
 assert.equal(await resolver.resolve({actionPlanId:"p1",executionRecord:record}),"UNKNOWN");
});
