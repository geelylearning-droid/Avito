import assert from "node:assert/strict";
import test from "node:test";
import { executeWithAudit } from "../src/application/execution/audited-executor.js";

test("successful paid execution writes committed ledger entry", async () => {
  const events: string[] = [];
  const ledger: unknown[] = [];
  const store = {
    async saveActionPlan() {}, async saveApproval() {}, async saveExecutionRecord() {},
    async appendFinancialEntry(e: unknown) { ledger.push(e); },
    async appendAuditEvent(e: { eventType: string }) { events.push(e.eventType); },
    async committedTodayKopecks() { return 0; },
  };
  const plan = {
    id:"p",decisionId:"d",actionType:"PROMOTE",target:{listingId:"l"},payload:{},payloadHash:"h",
    preconditions:{},maxCommitmentKopecks:100,idempotencyKey:"i",requiresApproval:false,
    expiresAt:"2026-10-30T00:00:00Z",createdAt:"2026-10-29T00:00:00Z",
  };
  const record = await executeWithAudit({
    store,
    context:{plan,preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z"},
    policy:{executionEnabled:true,allowedAutonomyLevels:["L2"],dailyFinancialCapKopecks:1000,perActionFinancialCapKopecks:500,requireApprovalForFinancialActions:false},
    executor:{
      async execute(){return {id:"e",actionPlanId:"p",result:"SUCCEEDED" as const,startedAt:"2026-10-29T12:00:00Z",completedAt:"2026-10-29T12:00:01Z",committedKopecks:100};},
      async reconcile(_p: unknown,r: any){return r;},
    },
  });
  assert.equal(record.result,"SUCCEEDED");
  assert.equal(ledger.length,1);
  assert.deepEqual(events,["EXECUTION_REQUESTED","EXECUTION_SUCCEEDED"]);
});
