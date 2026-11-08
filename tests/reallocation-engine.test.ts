import test from "node:test";
import assert from "node:assert/strict";
import { buildBudgetReallocationActionPlan, extractFundedBudgetAdditions } from "../src/application/promotion/reallocation-engine.js";

const causalCutCurve = (marginKopecks: number, scopeKey: string) => ({
  experimentId: "exp-" + scopeKey,
  scopeKey,
  status: "VALIDATED" as const,
  causalEligible: true,
  validatedAt: "2026-10-01T00:00:00Z",
  staleAfter: "2026-11-30T00:00:00Z",
  confidence: "HIGH" as const,
  arms: {
    CONTROL: { listings: 30, meanSpendKopecks: 0, meanImpressions: 0, meanMarginKopecks: 0 },
    LOW: { listings: 30, meanSpendKopecks: 40000, meanImpressions: 400, meanMarginKopecks: 20000 },
    MEDIUM: { listings: 30, meanSpendKopecks: 70000, meanImpressions: 700, meanMarginKopecks: 35000 },
    HIGH: { listings: 30, meanSpendKopecks: 100000, meanImpressions: 1000, meanMarginKopecks: 35000 + marginKopecks },
  },
  diminishingReturns: true,
  limitations: [],
  segments: [{
    fromSpendKopecks: 80000,
    toSpendKopecks: 100000,
    incrementalSpendKopecks: 20000,
    incrementalImpressions: 200,
    impressionsPerRuble: 1,impressionsLowerBound:1,
    incrementalMarginKopecks: marginKopecks,incrementalMarginLowerBoundKopecks: marginKopecks,incrementalMarginUpperBoundKopecks: marginKopecks,
    marginPerRuble: marginKopecks / 200,
  }],
});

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
      patternKey: "cut-scope-1",
      causalDoseResponseCurve: causalCutCurve(10000, "cut-scope-1"),
    }],
    decisionId: "decision-1",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });

  assert.equal(result.releasedBudgetKopecks, 20000);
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
      patternKey: "cut-scope-2",
      causalDoseResponseCurve: causalCutCurve(30000, "cut-scope-2"),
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
      patternKey: "cut-scope-3",
      causalDoseResponseCurve: causalCutCurve(10000, "cut-scope-3"),
    }],
    decisionId: "decision-loss",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });

  assert.equal(result.releasedBudgetKopecks, 20000);
  assert.equal(result.cuts[0]?.marginalRomI, -0.5);
});



test("budget reallocation returns only actually funded additions", () => {
  const causalDoseResponseCurve = {
    experimentId: "exp-funded",
    scopeKey: "scope-funded",
    status: "VALIDATED" as const,
    causalEligible: true,
    confidence: "HIGH" as const,
    validatedAt: "2026-10-01T00:00:00Z",
    staleAfter: "2026-11-30T00:00:00Z",
    arms: {
      CONTROL: { listings: 30, meanSpendKopecks: 0, meanImpressions: 0, meanMarginKopecks: 0 },
      LOW: { listings: 30, meanSpendKopecks: 10000, meanImpressions: 1000, meanMarginKopecks: 20000 },
      MEDIUM: { listings: 30, meanSpendKopecks: 20000, meanImpressions: 1800, meanMarginKopecks: 35000 },
      HIGH: { listings: 30, meanSpendKopecks: 30000, meanImpressions: 2500, meanMarginKopecks: 45000 },
    },
    diminishingReturns: true,
    limitations: [],
    segments: [{
      fromSpendKopecks: 0, toSpendKopecks: 10000, incrementalSpendKopecks: 10000,
      incrementalImpressions: 1000, impressionsPerRuble: 10,impressionsLowerBound:1,
      incrementalMarginKopecks: 20000,incrementalMarginLowerBoundKopecks: 20000,incrementalMarginUpperBoundKopecks: 20000, marginPerRuble: 2,
    }],
  };
  const result = buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 10000,
    opportunities: [
      { listingId: "funded", currentSpendKopecks: 0, proposedAdditionalSpendKopecks: 10000, expectedAdditionalImpressions: 1000, expectedViewRate: 1, expectedContactRate: 1, expectedQualifiedRate: 1, expectedViewingRate: 1, expectedReservationRate: 1, expectedDealRate: 1, economicValuePerDealKopecks: 100000, confidence: "HIGH", status: "ELIGIBLE", patternKey: "scope-funded", causalDoseResponseCurve },
      { listingId: "not-funded", currentSpendKopecks: 0, proposedAdditionalSpendKopecks: 10000, expectedAdditionalImpressions: 1000, expectedViewRate: 1, expectedContactRate: 1, expectedQualifiedRate: 1, expectedViewingRate: 1, expectedReservationRate: 1, expectedDealRate: 1, economicValuePerDealKopecks: 100000, confidence: "INSUFFICIENT_DATA", status: "INSUFFICIENT_DATA" },
    ],
    cutCandidates: [],
    decisionId: "decision-additions",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  });
  assert.equal(result.allocation.allocatedAdditionalBudgetKopecks, 10000);
  assert.deepEqual(result.additions.map((item) => item.listingId), ["funded"]);
  assert.equal(result.additions[0]?.additionalSpendKopecks, 10000);
});test("budget reallocation rejects duplicate cut candidates instead of releasing budget twice", () => {
  const candidate = {
    listingId: "duplicate",
    currentSpendKopecks: 100000,
    currentExpectedMarginKopecks: -20000,
    minimumProtectedSpendKopecks: 10000,
    confidence: "HIGH" as const,
  };
  assert.throws(() => buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [candidate, candidate],
    decisionId: "decision-duplicate",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  }), /Duplicate budget cut candidate/);
});

test("budget reallocation rejects invalid cut economics rather than silently interpreting them", () => {
  assert.throws(() => buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [{
      listingId: "invalid",
      currentSpendKopecks: 100000,
      currentExpectedMarginKopecks: Number.NaN,
      minimumProtectedSpendKopecks: 0,
      confidence: "HIGH",
    }],
    decisionId: "decision-invalid",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  }), /Invalid budget cut candidate/);
});


test("funded allocation extraction fails closed instead of silently dropping malformed rows", () => {
  assert.throws(() => extractFundedBudgetAdditions({ allocations: [
    { listingId: "valid", additionalSpendKopecks: 1000, expectedAdditionalMarginKopecks: 2000, marginalRomI: 1, confidenceAdjustedMarginalRomI: 0.5 },
    { listingId: "broken", additionalSpendKopecks: 0, expectedAdditionalMarginKopecks: 2000, marginalRomI: 1, confidenceAdjustedMarginalRomI: 0.5 },
  ] }), /Invalid funded allocation economics at index 1/);
});

test("funded allocation extraction rejects a missing allocation list", () => {
  assert.throws(() => extractFundedBudgetAdditions({}), /missing allocations/);
});


test("budget reallocation rejects negative or unsafe available budget", () => {
  const base = {
    opportunities: [],
    cutCandidates: [],
    decisionId: "decision-invalid-budget",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  };
  assert.throws(() => buildBudgetReallocationActionPlan({ ...base, availableAdditionalBudgetKopecks: -1 }), /Invalid available additional budget/);
  assert.throws(() => buildBudgetReallocationActionPlan({ ...base, availableAdditionalBudgetKopecks: Number.MAX_SAFE_INTEGER + 1 }), /Invalid available additional budget/);
});

test("budget reallocation rejects released-budget totals outside the safe monetary range", () => {
  const candidate = (listingId: string) => {
    const scopeKey = "overflow-" + listingId;
    return {
      listingId,
      currentSpendKopecks: Number.MAX_SAFE_INTEGER,
      currentExpectedMarginKopecks: -1,
      minimumProtectedSpendKopecks: 0,
      confidence: "HIGH" as const,
      patternKey: scopeKey,
      causalDoseResponseCurve: {
        experimentId: scopeKey,
        scopeKey,
        status: "VALIDATED" as const,
        causalEligible: true,
        confidence: "HIGH" as const,
        validatedAt: "2026-10-01T00:00:00Z",
        staleAfter: "2026-11-30T00:00:00Z",
        arms: {
          CONTROL: { listings: 30, meanSpendKopecks: 0, meanImpressions: 0, meanMarginKopecks: 0 },
          LOW: { listings: 30, meanSpendKopecks: 1, meanImpressions: 1, meanMarginKopecks: 0 },
          MEDIUM: { listings: 30, meanSpendKopecks: 2, meanImpressions: 2, meanMarginKopecks: 0 },
          HIGH: { listings: 30, meanSpendKopecks: Number.MAX_SAFE_INTEGER, meanImpressions: 3, meanMarginKopecks: 0 },
        },
        segments: [{
          fromSpendKopecks: 0,
          toSpendKopecks: Number.MAX_SAFE_INTEGER,
          incrementalSpendKopecks: Number.MAX_SAFE_INTEGER,
          incrementalImpressions: 3,
          impressionsPerRuble: 0,impressionsLowerBound:1,
          incrementalMarginKopecks: 0,incrementalMarginLowerBoundKopecks: 0,incrementalMarginUpperBoundKopecks: 0,
          marginPerRuble: 0,
        }],
        diminishingReturns: false,
        limitations: [],
      },
    };
  };
  assert.throws(() => buildBudgetReallocationActionPlan({
    availableAdditionalBudgetKopecks: 0,
    opportunities: [],
    cutCandidates: [candidate("large-1"), candidate("large-2")],
    decisionId: "decision-overflow",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-10-31T00:00:00Z",
  }), /Released promotion budget exceeds safe monetary range/);
});
