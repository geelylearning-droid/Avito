import assert from "node:assert/strict";
import test from "node:test";
import { reconcileUncertainExecution } from "../src/application/execution/reconcile-uncertain.js";

test("reconciliation rejects invalid runtime resolver output",async()=>{
 let saved=false;
 const store:any={
  async saveExecutionRecord(){saved=true;},
  async settleReservation(){throw new Error("must not settle");},
  async appendAuditEvent(){},
 };
 await assert.rejects(
  reconcileUncertainExecution({
   store,
   resolver:{async resolve(){return "BROKEN" as any;}},
   record:{id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"},
   amountKopecks:100,
   now:"2026-10-29T12:00:00Z",
  }),
  /Invalid remote reconciliation state/,
 );
 assert.equal(saved,false);
});
