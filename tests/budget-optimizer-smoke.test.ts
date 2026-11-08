import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionBudgetActionPlan, rankBudgetOpportunities, type BudgetOpportunity } from "../src/application/promotion/budget-optimizer.js";

const base: BudgetOpportunity = {
  listingId: "listing-a", currentSpendKopecks: 100000, proposedAdditionalSpendKopecks: 10000,
  expectedAdditionalImpressions: 5000, expectedViewRate: 0.12, expectedContactRate: 0.05,
  expectedQualifiedRate: 0.5, expectedViewingRate: 0.5, expectedReservationRate: 0.2,
  expectedDealRate: 0.5, economicValuePerDealKopecks: 10000000, confidence: "HIGH", status: "ELIGIBLE", patternKey: "scope-a", causalDoseResponseCurve: { experimentId: "exp-a", scopeKey: "scope-a", status: "VALIDATED", causalEligible: true, confidence: "HIGH", validatedAt:"2026-10-01T00:00:00Z", staleAfter:"2026-11-30T00:00:00Z", arms: { CONTROL:{listings:30,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0}, LOW:{listings:30,meanSpendKopecks:50000,meanImpressions:100000,meanMarginKopecks:100000}, MEDIUM:{listings:30,meanSpendKopecks:100000,meanImpressions:180000,meanMarginKopecks:180000}, HIGH:{listings:30,meanSpendKopecks:150000,meanImpressions:240000,meanMarginKopecks:240000} }, diminishingReturns:true, limitations: [], segments:[{fromSpendKopecks:100000,toSpendKopecks:200000,incrementalSpendKopecks:100000,incrementalImpressions:500000,impressionsPerRuble:500,incrementalMarginKopecks:10000000,marginPerRuble:100}] },
};
const context = { availableAdditionalBudgetKopecks: 15000, decisionId: "decision-1", createdAt: "2026-10-30T12:00:00.000Z", expiresAt: "2026-10-30T12:15:00.000Z" };

test("ranking and allocation use causal dose margin, not observational funnel estimates", () => {
  const lower = {
    ...base, listingId: "listing-b", economicValuePerDealKopecks: 2000000,
    expectedViewRate: 0.01, expectedContactRate: 0.01, expectedQualifiedRate: 0.01,
  };
  const ranked = rankBudgetOpportunities({ ...context, opportunities: [lower, base] });
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0]!.expectedAdditionalMarginKopecks, 1000000);
  assert.equal(ranked[1]!.expectedAdditionalMarginKopecks, 1000000);
  assert.equal(ranked[0]!.marginalRomI, ranked[1]!.marginalRomI);
  assert.equal(ranked[0]!.economicBasis, "VALIDATED_CAUSAL_DOSE_INCREMENTAL_CONTRIBUTION_MARGIN");
});

test("refuses allocation with insufficient evidence", () => {
  const result = buildPromotionBudgetActionPlan({ ...context, opportunities: [{ ...base, confidence: "INSUFFICIENT_DATA" }], availableAdditionalBudgetKopecks: 50000 });
  assert.equal(result.plan, undefined);
  assert.equal(result.allocatedAdditionalBudgetKopecks, 0);
});

test("creates a fail-closed action plan for positive marginal economics", () => {
  const result = buildPromotionBudgetActionPlan({ ...context, opportunities: [base] });
  assert.ok(result.plan);
  assert.equal(result.plan!.actionType, "AVITO_REALLOCATE_PROMOTION_BUDGET");
  assert.equal(result.plan!.preconditions.executionMustFailClosedUntilContractVerified, true);
  assert.match(result.plan!.payloadHash, /^[a-f0-9]{64}$/);
});

test("rejects causal dose segments at or below break-even", () => {
  const curve = {
    ...base.causalDoseResponseCurve!,
    segments: [{
      fromSpendKopecks: 100000, toSpendKopecks: 200000,
      incrementalSpendKopecks: 100000, incrementalImpressions: 500000,
      impressionsPerRuble: 500, incrementalMarginKopecks: 100000,
      marginPerRuble: 1,
    }],
  };
  const ranked = rankBudgetOpportunities({ ...context, opportunities: [{ ...base, causalDoseResponseCurve: curve }] });
  assert.equal(ranked.length, 0);
});

test("validated creative patterns do not inflate causal paid-spend margin", () => {
  const input = {
    availableAdditionalBudgetKopecks: 100000,
    opportunities: [{
      listingId: "listing-pattern",
      currentSpendKopecks: 100000,
      proposedAdditionalSpendKopecks: 100000,
      expectedAdditionalImpressions: 1000,
      expectedViewRate: 0.1,
      expectedContactRate: 0.1,
      expectedQualifiedRate: 0.5,
      expectedViewingRate: 0.5,
      expectedReservationRate: 0.5,
      expectedDealRate: 0.5,
      economicValuePerDealKopecks: 500000,
      confidence: "HIGH" as const,
      status: "ELIGIBLE" as const,
      patternKey: "apartments:comfort:evening",
      causalDoseResponseCurve: {...base.causalDoseResponseCurve!, scopeKey:"apartments:comfort:evening", segments:[{fromSpendKopecks:100000,toSpendKopecks:200000,incrementalSpendKopecks:100000,incrementalImpressions:1000,impressionsPerRuble:1,incrementalMarginKopecks:312500,marginPerRuble:3.125}]},
    }],
    decisionId: "decision-pattern",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-11-01T00:00:00Z",
    validatedPatterns: [{
      id: "pattern-validated",
      sourceExperimentId: "exp-1",
      scopeKey: "apartments:comfort:evening",
      statement: "validated",
      status: "VALIDATED" as const,
      causalEligible: true,
      effect: 0.2,
      confidence: "HIGH" as const,
      sample: { treatment: 30, control: 30 },
      observedAt: "2026-10-20T00:00:00Z",
      validatedAt: "2026-10-20T00:00:00Z",
      staleAfter: "2026-11-20T00:00:00Z",
      limitations: [] as string[],
    }],
  };
  const ranked = rankBudgetOpportunities(input);
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0]?.expectedAdditionalMarginKopecks, 312500);
  assert.equal(ranked[0]?.economicBasis, "VALIDATED_CAUSAL_DOSE_INCREMENTAL_CONTRIBUTION_MARGIN");
});

test("stale or mismatched causal scope evidence does not affect ranking", () => {
  const patternOpportunity = {
    listingId: "listing-pattern-2",
    currentSpendKopecks: 100000,
    proposedAdditionalSpendKopecks: 100000,
    expectedAdditionalImpressions: 1000,
    expectedViewRate: 0.1,
    expectedContactRate: 0.1,
    expectedQualifiedRate: 0.5,
    expectedViewingRate: 0.5,
    expectedReservationRate: 0.5,
    expectedDealRate: 0.5,
    economicValuePerDealKopecks: 100000,
    confidence: "HIGH" as const,
    status: "ELIGIBLE" as const,
    patternKey: "target",
    causalDoseResponseCurve: {...base.causalDoseResponseCurve!, scopeKey:"target", segments:[{fromSpendKopecks:100000,toSpendKopecks:200000,incrementalSpendKopecks:100000,incrementalImpressions:1000,impressionsPerRuble:1,incrementalMarginKopecks:100000,marginPerRuble:1}]},
  };
  const result = rankBudgetOpportunities({
    availableAdditionalBudgetKopecks: 100000,
    opportunities: [patternOpportunity],
    decisionId: "decision-pattern-2",
    createdAt: "2026-10-30T00:00:00Z",
    expiresAt: "2026-11-01T00:00:00Z",
    validatedPatterns: [
      {
        id: "stale", sourceExperimentId: "exp-stale", scopeKey: "target", statement: "stale",
        status: "VALIDATED" as const, causalEligible: true, effect: 1, confidence: "HIGH" as const,
        sample: { treatment: 30, control: 30 }, observedAt: "2026-09-01T00:00:00Z",
        staleAfter: "2026-10-01T00:00:00Z", limitations: [] as string[],
      },
      {
        id: "wrong-scope", sourceExperimentId: "exp-wrong", scopeKey: "other", statement: "wrong",
        status: "VALIDATED" as const, causalEligible: true, effect: 1, confidence: "HIGH" as const,
        sample: { treatment: 30, control: 30 }, observedAt: "2026-10-29T00:00:00Z",
        staleAfter: "2026-11-30T00:00:00Z", limitations: [] as string[],
      },
    ],
  });
  assert.equal(result[0]?.appliedPatternId, undefined);
});


test("causal budget optimizer does not fall back to observational margin when response curve does not cover the requested tranche", () => {
  const result = buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks: 10000,
    decisionId: "decision-uncovered",
    createdAt: "2026-10-30T00:00:00.000Z",
    expiresAt: "2026-10-31T00:00:00.000Z",
    opportunities: [{
      listingId:"listing-uncovered",
      currentSpendKopecks:0,
      proposedAdditionalSpendKopecks:10000,
      expectedAdditionalImpressions:1000,
      expectedViewRate:0.1,
      expectedContactRate:0.1,
      expectedQualifiedRate:0.5,
      expectedViewingRate:0.5,
      expectedReservationRate:0.5,
      expectedDealRate:0.5,
      economicValuePerDealKopecks:100000,
      confidence:"HIGH",
      status:"ELIGIBLE",
      patternKey:"scope-uncovered",
      causalDoseResponseCurve:{
        experimentId:"exp-uncovered",
        scopeKey:"scope-uncovered",
        status:"VALIDATED",
        causalEligible:true,
        validatedAt:"2026-10-01T00:00:00Z",
        staleAfter:"2026-11-30T00:00:00Z",
        confidence:"HIGH",
        arms:{CONTROL:{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},LOW:{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},MEDIUM:{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},HIGH:{listings:0,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0}},
        diminishingReturns:false,
        limitations:[],
        segments:[{fromSpendKopecks:0,toSpendKopecks:5000,incrementalSpendKopecks:5000,incrementalMarginKopecks:10000,incrementalImpressions:500,marginPerRuble:2,impressionsPerRuble:10}],
      },
    }],
  });
  assert.equal(result.ranked.length,0);
  assert.equal(result.allocatedAdditionalBudgetKopecks,0);
});


test("stale causal response evidence cannot authorize additional spend", () => {
  const curve = {
    experimentId:"exp-stale", scopeKey:"scope-stale", status:"VALIDATED" as const,
    causalEligible:true, validatedAt:"2026-08-01T00:00:00.000Z",
    staleAfter:"2026-09-01T00:00:00.000Z", confidence:"HIGH" as const,
    arms:{CONTROL:{listings:30,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},LOW:{listings:30,meanSpendKopecks:10000,meanImpressions:100,meanMarginKopecks:30000},MEDIUM:{listings:30,meanSpendKopecks:20000,meanImpressions:180,meanMarginKopecks:50000},HIGH:{listings:30,meanSpendKopecks:30000,meanImpressions:240,meanMarginKopecks:65000}},
    diminishingReturns:true, limitations:[],
    segments:[
      {fromSpendKopecks:0,toSpendKopecks:10000,incrementalSpendKopecks:10000,incrementalImpressions:100,impressionsPerRuble:1,incrementalMarginKopecks:30000,marginPerRuble:3},
      {fromSpendKopecks:10000,toSpendKopecks:20000,incrementalSpendKopecks:10000,incrementalImpressions:80,impressionsPerRuble:0.8,incrementalMarginKopecks:20000,marginPerRuble:2},
      {fromSpendKopecks:20000,toSpendKopecks:30000,incrementalSpendKopecks:10000,incrementalImpressions:60,impressionsPerRuble:0.6,incrementalMarginKopecks:15000,marginPerRuble:1.5},
    ],
  };
  const result = buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[{
      listingId:"listing-stale",currentSpendKopecks:0,proposedAdditionalSpendKopecks:10000,
      expectedAdditionalImpressions:100,expectedViewRate:0.1,expectedContactRate:0.1,expectedQualifiedRate:0.5,
      expectedViewingRate:0.5,expectedReservationRate:0.5,expectedDealRate:0.5,economicValuePerDealKopecks:100000,
      confidence:"HIGH",status:"ELIGIBLE",patternKey:"scope-stale",causalDoseResponseCurve:curve,
    }],
    decisionId:"decision-stale",createdAt:"2026-10-30T00:00:00.000Z",expiresAt:"2026-10-31T00:00:00.000Z",
  });
  assert.equal(result.ranked.length,0);
  assert.equal(result.allocatedAdditionalBudgetKopecks,0);
});

test("budget ranking rejects duplicate listing opportunities to prevent double allocation", () => {
  const result = () => rankBudgetOpportunities({ ...context, opportunities: [base, { ...base }] });
  assert.throws(result, /Duplicate or empty budget opportunity listingId/);
});
