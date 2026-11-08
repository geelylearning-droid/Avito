import assert from "node:assert/strict";
import test from "node:test";
import { recoverStaleExecutions } from "../src/application/execution/recovery-coordinator.js";

test("recovery claims records before reconciliation and never executes mutations",async()=>{
 const claimed:string[]=[]; const settled:string[]=[];
 const store:any={
  async listRecoverableExecutions(){return [
   {id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z",committedKopecks:100},
   {id:"e2",actionPlanId:"p2",result:"IN_PROGRESS",startedAt:"2026-10-29T10:00:00Z",committedKopecks:200},
  ];},
  async claimRecovery(id:string){claimed.push(id);return id==="e1";},
  async activeReservationKopecks(id:string){return id==="p1"?100:200;},
  async saveExecutionRecord(){},
  async settleReservation(x:any){settled.push(x.actionPlanId);return "COMMITTED";},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){return "SUCCEEDED";}},
  now:"2026-10-29T12:00:00Z",
 });
 assert.deepEqual(claimed,["e1","e2"]);
 assert.deepEqual(settled,["p1"]);
 assert.deepEqual(result,{discovered:2,claimed:1,reconciled:1,held:0,failed:0,settlementRecovered:0,settlementFailed:0});
});

test("unknown remote state remains financially held",async()=>{
 const store:any={
  async listRecoverableExecutions(){return [{id:"e1",actionPlanId:"p1",result:"IN_PROGRESS",startedAt:"2026-10-29T10:00:00Z",committedKopecks:100}];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(){return 100;},
  async settleReservation(){throw new Error("must stay held");},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){return "UNKNOWN";}},
  now:"2026-10-29T12:00:00Z",
 });
 assert.equal(result.held,1);
 assert.equal(result.reconciled,0);
 assert.equal(result.failed,0);
});


test("recovery ignores committedKopecks and uses active reservation",async()=>{
 let settledAmount=0;
 const store:any={
  async listRecoverableExecutions(){return [{id:"e1",actionPlanId:"p1",result:"IN_PROGRESS",startedAt:"2026-10-29T10:00:00Z",committedKopecks:1}];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(){return 700;},
  async saveExecutionRecord(){},
  async settleReservation(x:any){settledAmount=x.amountKopecks;return "COMMITTED";},
  async appendAuditEvent(){},
 };
 await recoverStaleExecutions({store,resolver:{async resolve(){return "SUCCEEDED";}},now:"2026-10-29T12:00:00Z"});
 assert.equal(settledAmount,700);
});


test("recovery continues when error reporter itself fails",async()=>{
 const attempted:string[]=[];
 const store:any={
  async listRecoverableExecutions(){return [
   {id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"},
   {id:"e2",actionPlanId:"p2",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"},
  ];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(id:string){if(id==="p1") throw new Error("corrupt reservation"); return 200;},
  async saveExecutionRecord(){},
  async settleReservation(x:any){attempted.push(x.actionPlanId);return "COMMITTED";},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){return "SUCCEEDED";}},
  now:"2026-10-29T12:00:00Z",
  onError:async()=>{throw new Error("reporting unavailable");},
 });
 assert.deepEqual(attempted,["p2"]);
 assert.deepEqual(result,{discovered:2,claimed:2,reconciled:1,held:0,failed:1,settlementRecovered:0,settlementFailed:0});
});


test("recovery rejects duplicate records from store",async()=>{
 const record={id:"e1",actionPlanId:"p1",result:"UNCERTAIN",startedAt:"2026-10-29T10:00:00Z"};
 const store:any={
  async listRecoverableExecutions(){return [record,record];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(){return 100;},
 };
 await assert.rejects(
  recoverStaleExecutions({store,resolver:{async resolve(){return "UNKNOWN";}},now:"2026-10-29T12:00:00Z"}),
  /duplicate execution record/,
 );
});


test("recovery settles terminal execution left pending after a crash without calling remote resolver",async()=>{
 const settled:any[]=[];
 const store:any={
  async listRecoverableExecutions(){return [];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(){return 0;},
  async listPendingExecutionSettlements(){return [{
   record:{id:"e-terminal",actionPlanId:"p-terminal",result:"SUCCEEDED",startedAt:"2026-10-29T10:00:00Z",completedAt:"2026-10-29T10:01:00Z",reconciledAt:"2026-10-29T10:01:00Z"},
   amountKopecks:750,
  }];},
  async findActionPlan(){return {id:"p-terminal",maxCommitmentKopecks:750};},
  async settleReservation(input:any){settled.push(input);return "COMMITTED";},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){throw new Error("terminal execution must not be remotely resolved again");}},
  now:"2026-10-29T12:00:00Z",
 });
 assert.equal(settled.length,1);
 assert.equal(settled[0].executionRecordId,"e-terminal");
 assert.equal(settled[0].amountKopecks,750);
 assert.equal(result.settlementRecovered,1);
 assert.equal(result.settlementFailed,0);
});

test("recovery refuses pending settlement that disagrees with persisted action plan commitment",async()=>{
 let settled=false;
 const store:any={
  async listRecoverableExecutions(){return [];},
  async claimRecovery(){return true;},
  async activeReservationKopecks(){return 0;},
  async listPendingExecutionSettlements(){return [{
   record:{id:"e-terminal",actionPlanId:"p-terminal",result:"SUCCEEDED",startedAt:"2026-10-29T10:00:00Z",completedAt:"2026-10-29T10:01:00Z"},
   amountKopecks:750,
  }];},
  async findActionPlan(){return {id:"p-terminal",maxCommitmentKopecks:700};},
  async settleReservation(){settled=true;return "COMMITTED";},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){return "UNKNOWN";}},
  now:"2026-10-29T12:00:00Z",
 });
 assert.equal(settled,false);
 assert.equal(result.settlementRecovered,0);
 assert.equal(result.settlementFailed,1);
});


test("recovery skips pending settlement claimed by another worker",async()=>{
 let settled=false;
 const store:any={
  async listRecoverableExecutions(){return [];},
  async claimRecovery(){return false;},
  async activeReservationKopecks(){return 0;},
  async listPendingExecutionSettlements(){return [{
   record:{id:"e-terminal",actionPlanId:"p-terminal",result:"SUCCEEDED",startedAt:"2026-10-29T10:00:00Z",completedAt:"2026-10-29T10:01:00Z"},
   amountKopecks:750,
  }];},
  async findActionPlan(){return {id:"p-terminal",maxCommitmentKopecks:750};},
  async settleReservation(){settled=true;return "COMMITTED";},
  async appendAuditEvent(){},
 };
 const result=await recoverStaleExecutions({
  store,resolver:{async resolve(){return "UNKNOWN";}},
  now:"2026-10-29T12:00:00Z",
 });
 assert.equal(settled,false);
 assert.equal(result.settlementRecovered,0);
 assert.equal(result.settlementFailed,0);
});
