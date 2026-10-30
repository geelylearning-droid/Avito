import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionBudgetActionPlan, rankBudgetOpportunities, type BudgetOpportunity } from "../src/application/promotion/budget-optimizer.js";

const base: BudgetOpportunity = {
  listingId: "listing-a", currentSpendKopecks: 100000, proposedAdditionalSpendKopecks: 10000,
  expectedAdditionalImpressions: 5000, expectedViewRate: 0.12, expectedContactRate: 0.05,
  expectedQualifiedRate: 0.5, expectedViewingRate: 0.5, expectedReservationRate: 0.2,
  expectedDealRate: 0.5, economicValuePerDealKopecks: 10000000, confidence: "HIGH", status: "ELIGIBLE",
};
const context = { availableAdditionalBudgetKopecks: 15000, decisionId: "decision-1", createdAt: "2026-10-30T12:00:00.000Z", expiresAt: "2026-10-30T12:15:00.000Z" };

test("ranks by marginal expected ROMI", () => {
  const lower = { ...base, listingId: "listing-b", economicValuePerDealKopecks: 2000000 };
  const ranked = rankBudgetOpportunities({ ...context, opportunities: [lower, base] });
  assert.equal(ranked[0]!.listingId, "listing-a");
  assert.ok(ranked[0]!.marginalRomI > ranked[1]!.marginalRomI);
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

test("rejects economics at or below break-even", () => {
  const ranked = rankBudgetOpportunities({ ...context, opportunities: [{ ...base, economicValuePerDealKopecks: 100000 }] });
  assert.equal(ranked.length, 0);
});
