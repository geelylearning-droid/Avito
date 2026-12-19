import assert from "node:assert/strict";
import test from "node:test";
import { computeActionPayloadHash, evaluateExecutionGate } from "../src/application/execution/guardrails.js";

const plan = {
  id: "plan1", decisionId: "d1", actionType: "PROMOTE", target: { listingId: "l1" },
  payload: { service: "x" }, payloadHash: computeActionPayloadHash({ service: "x" }), preconditions: {},
  maxCommitmentKopecks: 1000, idempotencyKey: "idem-1", requiresApproval: true,
  expiresAt: "2026-10-30T00:00:00Z", createdAt: "2026-10-29T00:00:00Z",
};

const policy = {
  executionEnabled: true,
  allowedAutonomyLevels: ["L2" as const],
  dailyFinancialCapKopecks: 10000,
  perActionFinancialCapKopecks: 5000,
  requireApprovalForFinancialActions: true,
};

test("L2 paid action requires matching live approval", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2",
    committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z",
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("approval_missing"));
});

test("changed payload hash invalidates approval", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: "different", maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("approval_payload_mismatch"));
});


test("approval is rejected when payload changes but the stale approved hash is retained", () => {
  const gate = evaluateExecutionGate({
    plan: { ...plan, payload: { service: "different-destination" } },
    preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 0,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: plan.payloadHash, maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("action_payload_hash_mismatch"));
});


test("financial-policy approval also binds the actual action payload", () => {
  const unapprovedPlan = { ...plan, requiresApproval: false, payload: { service: "changed" } };
  const gate = evaluateExecutionGate({
    plan: unapprovedPlan, preflightStatus: "READY", autonomyLevel: "L2",
    committedTodayKopecks: 0, now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: plan.payloadHash, maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("action_payload_hash_mismatch"));
});
\ntest("daily cap blocks otherwise approved action", () => {
  const gate = evaluateExecutionGate({
    plan, preflightStatus: "READY", autonomyLevel: "L2", committedTodayKopecks: 9500,
    now: "2026-10-29T12:00:00Z",
    approval: {
      id: "a1", actionPlanId: "plan1", approvedBy: "operator",
      approvedAt: "2026-10-29T11:00:00Z", expiresAt: "2026-10-29T13:00:00Z",
      payloadHash: "hash", maxCommitmentKopecks: 1000,
    },
  }, policy);
  assert.equal(gate.allowed, false);
  assert.ok(gate.reasons.includes("daily_cap_exceeded"));
});


test("invalid timestamps fail closed instead of bypassing expiry", () => {
  const gate = evaluateExecutionGate({
    plan:{...plan,expiresAt:"not-a-date"}, preflightStatus:"READY", autonomyLevel:"L2",
    committedTodayKopecks:0, now:"not-a-date",
    approval:{id:"a1",actionPlanId:"plan1",approvedBy:"operator",approvedAt:"bad",expiresAt:"bad",payloadHash:"hash",maxCommitmentKopecks:1000},
  }, policy);
  assert.equal(gate.allowed,false);
  assert.ok(gate.reasons.includes("invalid_execution_timestamp"));
  assert.ok(gate.reasons.includes("invalid_action_plan_expiry"));
  assert.ok(gate.reasons.includes("invalid_approval_timestamp"));
  assert.ok(gate.reasons.includes("invalid_approval_expiry"));
});

test("future-dated approval is not yet valid", () => {
  const gate = evaluateExecutionGate({
    plan,preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z",
    approval:{id:"a1",actionPlanId:"plan1",approvedBy:"operator",approvedAt:"2026-10-29T12:30:00Z",expiresAt:"2026-10-29T13:00:00Z",payloadHash:"hash",maxCommitmentKopecks:1000},
  }, policy);
  assert.equal(gate.allowed,false);
  assert.ok(gate.reasons.includes("approval_not_yet_valid"));
});


test("malformed monetary values cannot bypass execution caps", () => {
  const approval = {
    id:"a1",actionPlanId:"plan1",approvedBy:"operator",
    approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T13:00:00Z",
    payloadHash:"hash",maxCommitmentKopecks:1000,
  };
  const nanCommitment = evaluateExecutionGate({
    plan:{...plan,maxCommitmentKopecks:Number.NaN}, preflightStatus:"READY", autonomyLevel:"L2",
    committedTodayKopecks:0, now:"2026-10-29T12:00:00Z", approval,
  }, policy);
  assert.equal(nanCommitment.allowed,false);
  assert.ok(nanCommitment.reasons.includes("invalid_action_commitment"));

  const fractionalCommitted = evaluateExecutionGate({
    plan, preflightStatus:"READY", autonomyLevel:"L2",
    committedTodayKopecks:1.5, now:"2026-10-29T12:00:00Z", approval,
  }, policy);
  assert.equal(fractionalCommitted.allowed,false);
  assert.ok(fractionalCommitted.reasons.includes("invalid_committed_today"));

  const badPolicy = evaluateExecutionGate({
    plan, preflightStatus:"READY", autonomyLevel:"L2",
    committedTodayKopecks:0, now:"2026-10-29T12:00:00Z", approval,
  }, {...policy,dailyFinancialCapKopecks:Number.NaN});
  assert.equal(badPolicy.allowed,false);
  assert.ok(badPolicy.reasons.includes("invalid_daily_cap"));
});


test("approval cannot outlive its action plan",()=>{
 const gate=evaluateExecutionGate({
  plan,preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z",
  approval:{id:"a1",actionPlanId:"plan1",approvedBy:"operator",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-30T01:00:00Z",payloadHash:"hash",maxCommitmentKopecks:1000},
 },policy);
 assert.equal(gate.allowed,false);
 assert.ok(gate.reasons.includes("approval_outlives_action_plan"));
});

test("future action plan and missing approval actor fail closed",()=>{
 const gate=evaluateExecutionGate({
  plan:{...plan,createdAt:"2026-10-29T13:00:00Z"},preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z",
  approval:{id:"a1",actionPlanId:"plan1",approvedBy:"",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T13:00:00Z",payloadHash:"hash",maxCommitmentKopecks:1000},
 },policy);
 assert.equal(gate.allowed,false);
 assert.ok(gate.reasons.includes("action_plan_not_yet_valid"));
 assert.ok(gate.reasons.includes("missing_approval_actor"));
});


test("approval actor allowlist rejects unauthorized operator",()=>{
 const approval={id:"a1",actionPlanId:"plan1",approvedBy:"unknown",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T13:00:00Z",payloadHash:"hash",maxCommitmentKopecks:1000};
 const gate=evaluateExecutionGate({
  plan,preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z",approval,
 },{...policy,authorizedApprovalActors:["finance-admin","owner"]});
 assert.equal(gate.allowed,false);
 assert.ok(gate.reasons.includes("approval_actor_not_authorized"));
});

test("configured approval actor allowlist accepts authorized operator",()=>{
 const approval={id:"a1",actionPlanId:"plan1",approvedBy:"owner",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T13:00:00Z",payloadHash:plan.payloadHash,maxCommitmentKopecks:1000};
 const gate=evaluateExecutionGate({
  plan,preflightStatus:"READY",autonomyLevel:"L2",committedTodayKopecks:0,now:"2026-10-29T12:00:00Z",approval,
 },{...policy,authorizedApprovalActors:["finance-admin","owner"]});
 assert.equal(gate.allowed,true);
});


test("promotion budget execution requires a configured monthly cap",()=>{
 const context={
  plan:{...plan,actionType:"AVITO_REALLOCATE_PROMOTION_BUDGET"},
  preflightStatus:"READY" as const,autonomyLevel:"L2" as const,committedTodayKopecks:0,
  now:"2026-10-29T12:00:00Z",
  approval:{id:"a1",actionPlanId:"plan1",approvedBy:"operator",approvedAt:"2026-10-29T11:00:00Z",expiresAt:"2026-10-29T13:00:00Z",payloadHash:plan.payloadHash,maxCommitmentKopecks:1000},
 };
 const missing=evaluateExecutionGate(context,policy);
 assert.equal(missing.allowed,false);
 assert.ok(missing.reasons.includes("invalid_monthly_cap"));
 const configured=evaluateExecutionGate(context,{...policy,monthlyFinancialCapKopecks:5000,authorizedApprovalActors:["operator"]});
 assert.equal(configured.allowed,true);
});
