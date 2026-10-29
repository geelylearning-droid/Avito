import assert from "node:assert/strict";
import test from "node:test";
import { settleExecutionReservation } from "../src/application/execution/reservation-settlement.js";

test("uncertain execution delegates to atomic settlement and remains held",async()=>{
 let input:any;
 const store:any={async settleReservation(x:any){input=x;return "HELD";}};
 const result=await settleExecutionReservation({
  store,actionPlanId:"a1",amountKopecks:500,
  record:{id:"r1",actionPlanId:"a1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"},
 });
 assert.equal(result,"HELD");
 assert.equal(input.result,"UNCERTAIN");
});

test("successful execution delegates commit to atomic settlement",async()=>{
 let input:any;
 const store:any={async settleReservation(x:any){input=x;return "COMMITTED";}};
 const result=await settleExecutionReservation({
  store,actionPlanId:"a1",amountKopecks:500,
  record:{id:"r1",actionPlanId:"a1",result:"SUCCEEDED",startedAt:"2026-10-29T10:00:00Z",completedAt:"2026-10-29T10:01:00Z"},
 });
 assert.equal(result,"COMMITTED");
 assert.equal(input.amountKopecks,500);
 assert.equal(input.executionRecordId,"r1");
});

test("in-progress execution cannot release or commit funds",async()=>{
 let remoteResult:string|undefined;
 const store:any={async settleReservation(x:any){remoteResult=x.result;return "HELD";}};
 const result=await settleExecutionReservation({
  store,actionPlanId:"a1",amountKopecks:500,
  record:{id:"r1",actionPlanId:"a1",result:"IN_PROGRESS",startedAt:"2026-10-29T10:00:00Z"},
 });
 assert.equal(result,"HELD");
 assert.equal(remoteResult,"UNCERTAIN");
});
