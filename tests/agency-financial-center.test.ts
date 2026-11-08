import test from "node:test";
import assert from "node:assert/strict";
import { buildAgencyFinancialCenter } from "../src/application/analytics/agency-financial-center.js";
import type { ListingUnitEconomics } from "../src/application/analytics/unit-economics.js";

const full = (listingId: string, spendKopecks: number, qualifiedLeads: number, marginKopecks: number): ListingUnitEconomics => ({
  listingId, spendKopecks, qualifiedLeads, marginKopecks, deals: 1,
  costPerQualifiedLeadKopecks: qualifiedLeads > 0 ? spendKopecks / qualifiedLeads : undefined,
  romi: (marginKopecks - spendKopecks) / spendKopecks,
  status: "FULL_ROMI", limitations: [],
});

test("publishes agency CPQL and ROMI only with complete inventory and financial coverage", () => {
  const report = buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z",
    listings: [full("a", 10_000, 5, 30_000), full("b", 20_000, 10, 50_000)],
    inventoryScopeComplete: true,
    financialAttributionComplete: true,
  });
  assert.equal(report.status, "FULL_PORTFOLIO");
  assert.equal(report.qualifiedLeadCostKopecks, 2_000);
  assert.equal(report.attributedMarginKopecks, 80_000);
  assert.equal(report.netContributionAfterAvitoSpendKopecks, 50_000);
  assert.equal(report.romi, 50_000 / 30_000);
  assert.equal(report.leaders[0]?.listingId, "a");
});

test("partial coverage shows observed subtotals but suppresses portfolio CPQL and ROMI", () => {
  const incomplete = { ...full("b", 20_000, 10, 50_000), spendKopecks: undefined, qualifiedLeads: undefined };
  const report = buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z",
    listings: [full("a", 10_000, 5, 30_000), incomplete],
    inventoryScopeComplete: true,
    financialAttributionComplete: false,
  });
  assert.equal(report.status, "PARTIAL_PORTFOLIO");
  assert.equal(report.observedSpendKopecks, 10_000);
  assert.equal(report.observedQualifiedLeads, 5);
  assert.equal(report.qualifiedLeadCostKopecks, undefined);
  assert.equal(report.romi, undefined);
  assert.equal(report.attributedMarginKopecks, undefined);
});

test("unverified inventory scope blocks portfolio metrics even if every known row is complete", () => {
  const report = buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z",
    listings: [full("a", 10_000, 5, 30_000)],
    inventoryScopeComplete: false,
    financialAttributionComplete: true,
  });
  assert.equal(report.coverage.portfolioSpendComplete, false);
  assert.equal(report.qualifiedLeadCostKopecks, undefined);
  assert.equal(report.status, "PARTIAL_PORTFOLIO");
});

test("does not fabricate CPQL when qualified lead count is zero", () => {
  const row = { ...full("a", 10_000, 0, 30_000), costPerQualifiedLeadKopecks: undefined };
  const report = buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z",
    listings: [row], inventoryScopeComplete: true, financialAttributionComplete: true,
  });
  assert.equal(report.qualifiedLeadCostKopecks, undefined);
});

test("rejects duplicate listings, invalid money and invalid dates", () => {
  const row = full("a", 10_000, 5, 30_000);
  assert.throws(() => buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z", listings: [row, row],
    inventoryScopeComplete: true, financialAttributionComplete: true,
  }), /Duplicate/);
  assert.throws(() => buildAgencyFinancialCenter({
    generatedAt: "bad", listings: [row], inventoryScopeComplete: true, financialAttributionComplete: true,
  }), /timestamp/);
  assert.throws(() => buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z", listings: [{ ...row, spendKopecks: -1 }],
    inventoryScopeComplete: true, financialAttributionComplete: true,
  }), /Invalid financial center metric/);
});

test("preserves negative agency contribution margin instead of clamping losses to zero", () => {
  const report = buildAgencyFinancialCenter({
    generatedAt: "2026-11-08T12:00:00.000Z",
    listings: [full("loss-making", 10_000, 2, -5_000)],
    inventoryScopeComplete: true,
    financialAttributionComplete: true,
  });
  assert.equal(report.attributedMarginKopecks, -5_000);
  assert.equal(report.netContributionAfterAvitoSpendKopecks, -15_000);
  assert.equal(report.romi, -1.5);
});
