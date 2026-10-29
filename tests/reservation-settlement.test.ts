import assert from "node:assert/strict";
import test from "node:test";
import { settleExecutionReservation } from "../src/application/execution/reservation-settlement.js";

test("uncertain execution keeps funds held",async()=>{
 const events:any[]=[];
 const store:any={
  appendAuditEvent:async(e:any)=>events.push(e),
  appendFinancialEntry:async()=>{throw new Error("must not settle uncertain funds")}
 };
 const result=await settleExecutionReservation({
  store,
  actionPlanId:"a1",
  amountKopecks:500,
  record:{id:"r1",actionPlanId:"a1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"},
 });
 assert.equal(result,"HELD");
 assert.equal(events[0]?.eventType,"FINANCIAL_RESERVATION_HELD");
});

test("successful execution commits reservation",async()=>{
 let entry:any;
 const store:any={
  appendAuditEvent:async()=>{},
  appendFinancialEntry:async(e:any)=>{entry=e}
 };
 const result=await settleExecutionReservation({
  store,
  actionPlanId:"a1",
  amountKopecks:500,
  record:{id:"r1",actionPlanId:"a1",result:"SUCCEEDED",startedAt:"2026-10-29T10:00:00Z",completedAt:"2026-10-29T10:01:00Z"},
 });
 assert.equal(result,"COMMITTED");
 assert.equal(entry.entryType,"COMMITTED");
 assert.equal(entry.amountKopecks,500);
});
