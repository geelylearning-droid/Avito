import test from "node:test";
import assert from "node:assert/strict";
import { buildBudgetReallocationActionPlan } from "../src/application/promotion/reallocation-engine.js";

test("budget reallocation can create a cut-only fail-closed plan", () => {
  const result = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [{
      listingId: "weak-1",
      currentSpendKopecks: 100000,
      currentExpectedMarginKopecks: 50000,
      minimumProtectedSpendKopecks: 20000,
      confidence: "HIGH",
      directFinancialEvidence: true,
    }],
    decisionId: "decision-1",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });

  assert.equal(result.releasedBudgetKopecks, 80000);
  assert.equal(result.cuts.length, 1);
  assert.ok(result.plan);
  assert.equal(result.plan?.maxCommitmentKopecks, 0);
  assert.equal(result.plan?.preconditions.platformMutationContract, "UNVERIFIED");
  assert.equal(result.plan?.preconditions.executionMustFailClosedUntilContractVerified, true);
});

test("budget reallocation does not cut spend when expected ROMI is positive", () => {
  const result = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [{
      listingId: "strong-1",
      currentSpendKopecks: 100000,
      currentExpectedMarginKopecks: 150000,
      minimumProtectedSpendKopecks: 20000,
      confidence: "HIGH",
      directFinancialEvidence: true,
    }],
    decisionId: "decision-2",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });

  assert.equal(result.releasedBudgetKopecks, 0);
  assert.equal(result.cuts.length, 0);
  assert.equal(result.plan, undefined);
});

test("budget reallocation cuts loss-making spend", () => {
  const result = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [{
      listingId: "loss-1",
      currentSpendKopecks: 100000,
      currentExpectedMarginKopecks: -20000,
      minimumProtectedSpendKopecks: 10000,
      confidence: "HIGH",
      directFinancialEvidence: true,
    }],
    decisionId: "decision-loss",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });

  assert.equal(result.releasedBudgetKopecks, 90000);
  assert.equal(result.cuts[0]?.currentRomI, -1.2);
});


test("budget reallocation cannot cut spend from incomplete financial evidence", () => {
  const result = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks:0, opportunities:[],
    cutCandidates:[{
      listingId:"unknown-1",currentSpendKopecks:100000,currentExpectedMarginKopecks:0,
      minimumProtectedSpendKopecks:10000,confidence:"HIGH",directFinancialEvidence:false,
    }],
    decisionId:"decision-unknown",createdAt:"2026-10-30T00:00:00Z",expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(result.cuts.length,0);
  assert.equal(result.releasedBudgetKopecks,0);
  assert.equal(result.plan,undefined);
});
