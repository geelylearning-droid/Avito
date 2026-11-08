import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionBudgetForecast } from "../src/application/analytics/promotion-budget-forecast.js";
import type { PromotionSpendReconciliationReport } from "../src/application/analytics/promotion-spend-reconciliation.js";

const report = (overrides: Partial<PromotionSpendReconciliationReport> = {}): PromotionSpendReconciliationReport => ({
  status: "RECONCILED",
  comparisonPeriod: { from: "2026-11-01T00:00:00.000Z", to: "2026-11-08T00:00:00.000Z" },
  scopeComplete: true,
  avitoListingCount: 4,
  listingsWithSpend: 4,
  listingsMissingSpend: 0,
  avitoPromoSpendKopecks: 70_000,
  agentCommittedSpendKopecks: 70_000,
  agentRefundsKopecks: 0,
  agentNetCommittedSpendKopecks: 70_000,
  outstandingReservationsKopecks: 0,
  unmatchedAvitoSpendKopecks: 0,
  ledgerExcessKopecks: 0,
  caveats: [],
  ...overrides,
});

test("projects monthly run rate only from fresh reconciled exact-window spend", () => {
  const result = buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z",
    reconciliation: report(),
    monthlyCapKopecks: 300_000,
  });
  assert.equal(result.status, "AT_RISK");
  assert.equal(result.projectedMonthlySpendKopecks, 300_000);
  assert.equal(result.projectedCapUtilization, 1);
  assert.equal(result.projectedOverCapKopecks, 0);
  assert.ok(result.limitations.includes("run_rate_projection_not_month_to_date_actual"));
});

test("uses complete Avito Stats spend even when agent-ledger reconciliation is discrepant", () => {
  const result = buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z",
    reconciliation: report({ status: "DISCREPANCY" }),
    monthlyCapKopecks: 300_000,
  });
  assert.equal(result.status, "AT_RISK");
  assert.equal(result.projectedMonthlySpendKopecks, 300_000);
  assert.ok(result.limitations.some((item) => item.includes("agent_ledger_differs")));
});

test("does not forecast when Avito account spend scope is incomplete", () => {
  const result = buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z",
    reconciliation: report({ status: "INCOMPLETE", scopeComplete: false }),
    monthlyCapKopecks: 300_000,
  });
  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.projectedMonthlySpendKopecks, undefined);
});

test("rejects short, stale and future evidence windows", () => {
  const short = report({ comparisonPeriod: { from: "2026-11-04T00:00:00.000Z", to: "2026-11-08T00:00:00.000Z" } });
  assert.equal(buildPromotionBudgetForecast({ generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: short, monthlyCapKopecks: 300_000 }).status, "INSUFFICIENT_DATA");
  const stale = buildPromotionBudgetForecast({
    generatedAt: "2026-11-10T12:00:00.000Z", reconciliation: report(), monthlyCapKopecks: 300_000,
  });
  assert.equal(stale.status, "INSUFFICIENT_DATA");
  const future = report({ comparisonPeriod: { from: "2026-11-02T00:00:00.000Z", to: "2026-11-09T00:00:00.000Z" } });
  assert.throws(() => buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: future, monthlyCapKopecks: 300_000,
  }), /evidence window/);
});

test("handles a zero cap without non-finite values", () => {
  const result = buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: report(), monthlyCapKopecks: 0,
  });
  assert.equal(result.status, "OVER_CAP");
  assert.equal(result.projectedMonthlySpendKopecks, 300_000);
  assert.equal(result.projectedCapUtilization, undefined);
  assert.equal(result.projectedOverCapKopecks, 300_000);
  assert.doesNotThrow(() => JSON.stringify(result));
});

test("returns insufficient data if the monthly cap is unavailable", () => {
  const result = buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: report(),
  });
  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.projectedMonthlySpendKopecks, undefined);
});

test("rejects invalid caps, dates and thresholds", () => {
  assert.throws(() => buildPromotionBudgetForecast({
    generatedAt: "bad", reconciliation: report(), monthlyCapKopecks: 100,
  }), /timestamp/);
  assert.throws(() => buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: report(), monthlyCapKopecks: -1,
  }), /monthly promotion cap/);
  assert.throws(() => buildPromotionBudgetForecast({
    generatedAt: "2026-11-08T06:00:00.000Z", reconciliation: report(), monthlyCapKopecks: 100, atRiskUtilization: 1,
  }), /risk threshold/);
});

test("rejects negative or unsafe Avito spend in forecast evidence", () => {
  for (const amount of [-1, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => buildPromotionBudgetForecast({
      generatedAt: "2026-11-08T06:00:00.000Z",
      reconciliation: report({ avitoPromoSpendKopecks: amount }),
      monthlyCapKopecks: 300_000,
    }), /Invalid Avito promotion spend/);
  }
});
