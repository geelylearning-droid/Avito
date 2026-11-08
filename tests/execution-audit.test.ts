import assert from "node:assert/strict";
import test from "node:test";
import { evaluateExecutionGate } from "../src/application/execution/guardrails.js";
import { executeWithAudit } from "../src/application/execution/audited-executor.js";
import { reconcileUncertainExecution } from "../src/application/execution/reconcile-uncertain.js";
import { MutationUncertainError } from "../src/application/execution/types.js";

function plan() {
  return {
    id:"p",decisionId:"d",actionType:"PROMOTE",target:{listingId:"l"},payload:{},payloadHash:"h",
    preconditions:{},maxCommitmentKopecks:100,idempotencyKey:"i",requiresApproval:false,
    expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z",
  };
}

function policy() {
  return {executionEnabled:true,allowedAutonomyLevels:["L2" as const],dailyFinancialCapKopecks:1000,
    perActionFinancialCapKopecks:500,requireApprovalForFinancialActions:false};
}

test("uncertain execution replay reconciles without executing again", async () => {
  let executeCalls = 0;
  let saved: any;
  let settled: string[] = [];
  const events: string[] = [];
  const existing = {
    id: "e-existing", actionPlanId: "p", result: "UNCERTAIN" as const,
    startedAt: "2026-10-29T11:00:00Z",
  };
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return existing; }, async saveApproval() {},
    async claimRecovery() { return true; },
    async saveExecutionRecord(record: any) { saved = record; }, async appendFinancialEntry() {},
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { throw new Error("must not reserve on replay"); },
    async settleReservation(e: { result: string }) { settled.push(e.result); return "COMMITTED" as const; },
  };
  const record = await executeWithAudit({
    store,
    context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
    policy: policy(),
    executor: {
      async execute() { executeCalls += 1; throw new Error("must not execute"); },
      async reconcile(_p, r) { return { ...r, result: "SUCCEEDED" as const, completedAt: "2026-10-29T12:01:00Z", reconciledAt: "2026-10-29T12:01:00Z" }; },
    },
  });
  assert.equal(record.result, "SUCCEEDED");
  assert.equal(executeCalls, 0);
  assert.equal(saved.result, "SUCCEEDED");
  assert.deepEqual(settled, ["SUCCEEDED"]);
  assert.deepEqual(events, ["EXECUTION_RECONCILED"]);
});

test("uncertain replay does not reconcile when another recovery worker owns the claim",async()=>{
 const existing={id:"e-existing",actionPlanId:"p",result:"UNCERTAIN" as const,startedAt:"2026-10-29T11:00:00Z"};
 const events:string[]=[];
 let reconcileCalls=0;
 const store:any={
  async saveActionPlan(){},async findExecutionRecord(){return existing;},async saveApproval(){},
  async claimRecovery(){return false;},
  async saveExecutionRecord(){throw new Error("must not persist without recovery claim");},
  async appendFinancialEntry(){},async appendAuditEvent(e:any){events.push(e.eventType);},
  async committedTodayKopecks(){return 0;},async claimExecution(){return true;},
  async reserveBudget(){throw new Error("must not reserve on replay");},
  async settleReservation(){throw new Error("must not settle without claim");},
 };
 const result=await executeWithAudit({
  store,context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
  policy:policy(),
  executor:{
   async execute(){throw new Error("must not execute");},
   async reconcile(){reconcileCalls+=1;throw new Error("must not reconcile without claim");},
  },
 });
 assert.equal(result.result,"UNCERTAIN");
 assert.equal(reconcileCalls,0);
 assert.deepEqual(events,["EXECUTION_RECONCILIATION_CLAIM_BLOCKED"]);
});

test("execution replay never invokes the remote mutation twice", async () => {
  let executeCalls = 0;
  const events: string[] = [];
  const existing = {
    id: "e-existing", actionPlanId: "p", result: "SUCCEEDED" as const,
    startedAt: "2026-10-29T11:00:00Z", completedAt: "2026-10-29T11:00:01Z",
  };
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return existing; }, async saveApproval() {},
    async saveExecutionRecord() {}, async appendFinancialEntry() {},
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { throw new Error("must not reserve on replay"); },
    async settleReservation() { return "COMMITTED" as const; },
  };
  const record = await executeWithAudit({
    store,
    context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
    policy: policy(),
    executor: {
      async execute() { executeCalls += 1; throw new Error("must not execute"); },
      async reconcile(_p, r) { return r; },
    },
  });
  assert.equal(record.id, "e-existing");
  assert.equal(executeCalls, 0);
  assert.deepEqual(events, ["EXECUTION_REPLAY_BLOCKED"]);
});

test("successful paid execution settles reservation as committed", async () => {
  const events: string[] = [];
  const settlements: string[] = [];
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {}, async saveExecutionRecord() {},
    async appendFinancialEntry() {},
    async appendAuditEvent(e: {eventType:string}) {events.push(e.eventType);},
    async committedTodayKopecks() {return 0;},
    async claimExecution() { return true; },
    async reserveBudget() {return {reserved:true,reservedTotalKopecks:100};},
    async settleReservation(e: {result:string}) {settlements.push(e.result); return "COMMITTED" as const;},
  };
  const record = await executeWithAudit({
    store, context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
    policy:policy(),
    executor:{
      async execute(){return {id:"e",actionPlanId:"p",result:"SUCCEEDED" as const,startedAt:"2026-10-29T12:00:00Z",completedAt:"2026-10-29T12:00:01Z",committedKopecks:100};},
      async reconcile(_p,r){return r;},
    },
  });
  assert.equal(record.result,"SUCCEEDED");
  assert.deepEqual(settlements,["SUCCEEDED"]);
  assert.deepEqual(events,["EXECUTION_REQUESTED","EXECUTION_SUCCEEDED"]);
});

test("uncertain reconciliation stays held when remote state is unknown", async () => {
  const events:string[]=[];
  const store:any = {
    async appendAuditEvent(e:any){events.push(e.eventType);},
    async settleReservation(){throw new Error("must remain held");},
    async saveExecutionRecord(){},
  };
  const record:any={id:"e",actionPlanId:"p",result:"UNCERTAIN",startedAt:"2026-10-29T12:00:00Z"};
  const result=await reconcileUncertainExecution({
    store,
    resolver:{async resolve(){return "UNKNOWN" as const;}},
    record,
    amountKopecks:100,
    now:"2026-10-29T12:05:00Z",
  });
  assert.equal(result.settlement,"HELD");
  assert.equal(events[0],"UNCERTAIN_RECONCILIATION_INCONCLUSIVE");
});

test("paid uncertain mutation is recorded without releasing reservation", async () => {
  let saved: any;
  const events: string[] = [];
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {},
    async saveExecutionRecord(record: any) { saved = record; },
    async appendFinancialEntry() {},
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { return { reserved: true, reservedTotalKopecks: 100 }; },
    async settleReservation() { throw new Error("settlement must not run"); },
  };
  const result = await executeWithAudit({
    store,
    context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
    policy: policy(),
    executor: {
      async execute() { throw new MutationUncertainError("network completion unknown"); },
      async reconcile(_p, record) { return record; },
    },
  });
  assert.equal(result.result, "UNCERTAIN");
  assert.equal(saved.result, "UNCERTAIN");
  assert.deepEqual(events, ["EXECUTION_REQUESTED", "EXECUTION_UNCERTAIN"]);
});

test("reconciliation failure remains uncertain and held", async () => {
  let saved: any;
  const events: string[] = [];
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {},
    async saveExecutionRecord(record: any) { saved = record; },
    async appendFinancialEntry() {},
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { return { reserved: true, reservedTotalKopecks: 100 }; },
    async settleReservation() { throw new Error("settlement must not run"); },
  };
  const result = await executeWithAudit({
    store,
    context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
    policy: policy(),
    executor: {
      async execute() {
        return { id: "e", actionPlanId: "p", result: "UNCERTAIN" as const, startedAt: "2026-10-29T12:00:00Z" };
      },
      async reconcile() { throw new Error("remote state lookup unavailable"); },
    },
  });
  assert.equal(result.result, "UNCERTAIN");
  assert.equal(saved.result, "UNCERTAIN");
  assert.deepEqual(events, ["EXECUTION_REQUESTED", "EXECUTION_UNCERTAIN"]);
});

test("deterministic paid executor failure releases reservation", async () => {
  let saved: any;
  const settlements: string[] = [];
  const events: string[] = [];
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {},
    async saveExecutionRecord(record: any) { saved = record; },
    async appendFinancialEntry() {},
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { return { reserved: true, reservedTotalKopecks: 100 }; },
    async settleReservation(e: { result: string }) { settlements.push(e.result); return "RELEASED" as const; },
  };
  const result = await executeWithAudit({
    store,
    context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
    policy: policy(),
    executor: {
      async execute() { throw new Error("validation failed before remote request"); },
      async reconcile(_p, record) { return record; },
    },
  });
  assert.equal(result.result, "FAILED");
  assert.equal(saved.result, "FAILED");
  assert.deepEqual(settlements, ["FAILED"]);
  assert.deepEqual(events, ["EXECUTION_REQUESTED", "EXECUTION_FAILED"]);
});

test("blocked execution is rejected before financial reservation", async () => {
  let reserved = false;
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {}, async saveExecutionRecord() {},
    async appendFinancialEntry() {}, async appendAuditEvent() {},
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget() { reserved = true; return { reserved: true, reservedTotalKopecks: 100 }; },
    async settleReservation() { return "RELEASED" as const; },
  };
  await assert.rejects(
    () => executeWithAudit({
      store,
      context: { plan: plan(), preflightStatus: "BLOCKED", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
      policy: policy(),
      executor: {
        async execute() { throw new Error("must not execute"); },
        async reconcile(_p, record) { return record; },
      },
    }),
  );
  assert.equal(reserved, false);
});


test("approval cannot bypass a non-ready preflight", () => {
  const ctx = {
    plan: { ...plan(), requiresApproval: true },
    preflightStatus: "NEEDS_HUMAN_REVIEW" as const,
    autonomyLevel: "L2" as const,
    committedTodayKopecks: 0,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a",
      actionPlanId: "p",
      approvedBy: "operator",
      approvedAt: "2026-10-29T12:01:00Z",
      expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: "h",
      maxCommitmentKopecks: 100,
    },
  };
  const result = evaluateExecutionGate(ctx, { ...policy(), requireApprovalForFinancialActions: true });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("preflight_not_ready"));
});


test("financial approval must carry an explicit cap", () => {
  const ctx = { plan: plan(), preflightStatus: "READY" as const, autonomyLevel: "L2" as const, committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z", approval: { id: "a", actionPlanId: "p", approvedBy: "operator", approvedAt: "2026-10-29T12:01:00Z", expiresAt: "2026-10-29T13:00:00Z", payloadHash: "hash" } };
  const result = evaluateExecutionGate(ctx, { ...policy(), requireApprovalForFinancialActions: true });
  assert.equal(result.allowed, false);
  assert.ok(result.reasons.includes("approval_financial_cap_missing"));
});


test("execution record persistence failure never settles a paid reservation", async () => {
  let settled = false;
  const store = {
    async saveActionPlan() {}, async findExecutionRecord() { return null; }, async saveApproval() {},
    async saveExecutionRecord() { throw new Error("database unavailable"); },
    async appendFinancialEntry() {}, async appendAuditEvent() {},
    async committedTodayKopecks() { return 0; },
    async claimExecution() { return true; },
    async reserveBudget(input: { dayEnd?: string }) {
      assert.equal(input.dayEnd, "2026-10-30T00:00:00.000Z");
      return { reserved: true, reservedTotalKopecks: 100 };
    },
    async settleReservation() { settled = true; return "RELEASED" as const; },
  };

  await assert.rejects(
    () => executeWithAudit({
      store,
      context: { plan: plan(), preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z" },
      policy: policy(),
      executor: {
        async execute() {
          throw new Error("validation failed before remote request");
        },
        async reconcile(_p, record) { return record; },
      },
    }),
    /database unavailable/,
  );
  assert.equal(settled, false);
});


test("atomic execution claim blocks concurrent remote mutation", async () => {
  let executeCalls=0;
  const events:string[]=[];
  const store:any={
    async saveActionPlan(){},async findExecutionRecord(){return null;},async saveApproval(){},
    async saveExecutionRecord(){},async appendFinancialEntry(){},
    async appendAuditEvent(e:any){events.push(e.eventType);},async committedTodayKopecks(){return 0;},
    async reserveBudget(){return {reserved:true,reservedTotalKopecks:100};},
    async claimExecution(){return false;},
    async settleReservation(){throw new Error("must not settle");},
  };
  await assert.rejects(()=>executeWithAudit({
    store,context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
    policy:policy(),executor:{
      async execute(){executeCalls++;throw new Error("must not execute");},
      async reconcile(_p:any,r:any){return r;},
    },
  }),/already claimed/);
  assert.equal(executeCalls,0);
  assert.ok(events.includes("EXECUTION_CONCURRENT_REPLAY_BLOCKED"));
});


test("remote executor cannot replace durable attempt identity", async () => {
  const saved:any[]=[];
  const store:any={
    async saveActionPlan(){},async findExecutionRecord(){return null;},async saveApproval(){},
    async saveExecutionRecord(r:any){saved.push({...r});},async appendFinancialEntry(){},async appendAuditEvent(){},
    async committedTodayKopecks(){return 0;},async claimExecution(){return true;},
    async reserveBudget(){return {reserved:true,reservedTotalKopecks:100};},
    async settleReservation(){return "COMMITTED";},
  };
  const result=await executeWithAudit({
    store,context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
    policy:policy(),executor:{
      async execute(){return {id:"remote-id",actionPlanId:"other-plan",result:"SUCCEEDED" as const,startedAt:"2099-01-01T00:00:00Z",completedAt:"2026-10-29T12:00:01Z"};},
      async reconcile(_p:any,r:any){return r;},
    },
  });
  assert.equal(saved.length,2);
  assert.equal(result.id,saved[0].id);
  assert.equal(result.actionPlanId,"p");
  assert.equal(result.startedAt,"2026-10-29T12:00:00Z");
  assert.equal(saved[1].id,saved[0].id);
});


test("terminal replay repairs settlement without repeating remote mutation", async () => {
  let executeCalls=0;
  const settlements:string[]=[];
  const existing={id:"e-existing",actionPlanId:"p",result:"SUCCEEDED" as const,startedAt:"2026-10-29T11:00:00Z",completedAt:"2026-10-29T11:00:01Z"};
  const store:any={
    async saveActionPlan(){},async findExecutionRecord(){return existing;},async saveApproval(){},
    async saveExecutionRecord(){},async appendFinancialEntry(){},async appendAuditEvent(){},
    async committedTodayKopecks(){return 0;},async claimExecution(){throw new Error("must not claim");},
    async reserveBudget(){throw new Error("must not reserve");},
    async settleReservation(e:any){settlements.push(e.result);return "COMMITTED";},
  };
  const result=await executeWithAudit({
    store,context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
    policy:policy(),executor:{
      async execute(){executeCalls++;throw new Error("must not execute");},
      async reconcile(_p:any,r:any){return r;},
    },
  });
  assert.equal(result.result,"SUCCEEDED");
  assert.equal(executeCalls,0);
  assert.deepEqual(settlements,["SUCCEEDED"]);
});




test("invalid runtime executor result is rejected before terminal persistence",async()=>{
 const saved:any[]=[]; let settled=false;
 const store:any={
  async saveActionPlan(){},async findExecutionRecord(){return null;},async saveApproval(){},
  async saveExecutionRecord(r:any){saved.push({...r});},async appendFinancialEntry(){},async appendAuditEvent(){},
  async committedTodayKopecks(){return 0;},async claimExecution(){return true;},
  async reserveBudget(){return {reserved:true,reservedTotalKopecks:100};},
  async settleReservation(){settled=true;return "COMMITTED";},
 };
 await assert.rejects(()=>executeWithAudit({
  store,context:{plan:plan(),preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
  policy:policy(),executor:{
   async execute(){return {id:"remote",actionPlanId:"p",result:"BROKEN" as any,startedAt:"2026-10-29T12:00:00Z"};},
   async reconcile(_p:any,r:any){return r;},
  },
 }),/Invalid execution result/);
 assert.equal(saved.length,1);
 assert.equal(saved[0].result,"IN_PROGRESS");
 assert.equal(settled,false);
});
