import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePromotionSpend } from "../src/application/analytics/promotion-spend-reconciliation.js";

const from = "2026-11-01T00:00:00.000Z";
const to = "2026-11-08T00:00:00.000Z";
const generatedAt = "2026-11-08T01:00:00.000Z";

test("exact full-scope spend and agent ledger reconcile without counting reservations as spend", () => {
  const report = reconcilePromotionSpend({
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: true, ledgerAuthorityVerified: true,
    avitoRows: [{ listingId: "a", promoSpendKopecks: 10_000, windowFrom: from, windowTo: to }],
    ledgerEntries: [
      { actionPlanId: "p1", entryType: "RESERVED", amountKopecks: 10_000, occurredAt: "2026-11-02T10:00:00.000Z" },
      { actionPlanId: "p1", entryType: "COMMITTED", amountKopecks: 10_000, occurredAt: "2026-11-03T10:00:00.000Z" },
      { actionPlanId: "p2", entryType: "RESERVED", amountKopecks: 2_000, occurredAt: "2026-11-04T10:00:00.000Z" },
      { actionPlanId: "p3", entryType: "RESERVED", amountKopecks: 1_000, occurredAt: "2026-10-31T10:00:00.000Z" },
    ],
  });
  assert.equal(report.status, "RECONCILED");
  assert.equal(report.avitoPromoSpendKopecks, 10_000);
  assert.equal(report.agentNetCommittedSpendKopecks, 10_000);
  assert.equal(report.outstandingReservationsKopecks, 3_000);
});

test("unmatched Avito spend is reported as a difference, never guessed to be manual spend", () => {
  const report = reconcilePromotionSpend({
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: true, ledgerAuthorityVerified: true,
    avitoRows: [{ listingId: "a", promoSpendKopecks: 15_000, windowFrom: from, windowTo: to }],
    ledgerEntries: [{ actionPlanId: "p1", entryType: "COMMITTED", amountKopecks: 10_000, occurredAt: "2026-11-03T10:00:00.000Z" }],
  });
  assert.equal(report.status, "DISCREPANCY");
  assert.equal(report.unmatchedAvitoSpendKopecks, 5_000);
  assert.match(report.caveats.join(" "), /не классифицируется автоматически как ручная покупка/);
});

test("incomplete account scope suppresses account totals and prevents reconciliation", () => {
  const report = reconcilePromotionSpend({
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: false, ledgerAuthorityVerified: true,
    avitoRows: [{ listingId: "a", promoSpendKopecks: 10_000, windowFrom: from, windowTo: to }],
    ledgerEntries: [],
  });
  assert.equal(report.status, "INCOMPLETE");
  assert.equal(report.avitoPromoSpendKopecks, undefined);
  assert.equal(report.unmatchedAvitoSpendKopecks, undefined);
});

test("missing spend or unverified ledger authority cannot produce a clean reconciliation", () => {
  const missing = reconcilePromotionSpend({
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: true, ledgerAuthorityVerified: true,
    avitoRows: [{ listingId: "a", promoSpendKopecks: null, windowFrom: from, windowTo: to }],
    ledgerEntries: [],
  });
  assert.equal(missing.status, "INCOMPLETE");
  const unverified = reconcilePromotionSpend({
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: true, ledgerAuthorityVerified: false,
    avitoRows: [{ listingId: "a", promoSpendKopecks: 0, windowFrom: from, windowTo: to }],
    ledgerEntries: [],
  });
  assert.equal(unverified.status, "NOT_AUTHORIZED");
});

test("rejects non-exact windows, duplicate listings, invalid money and impossible ledger lifecycle", () => {
  const base = {
    comparisonFrom: from, comparisonTo: to, generatedAt, avitoScopeComplete: true, ledgerAuthorityVerified: true,
    avitoRows: [{ listingId: "a", promoSpendKopecks: 10, windowFrom: from, windowTo: to }],
    ledgerEntries: [] as Array<{ actionPlanId: string; entryType: "RESERVED" | "COMMITTED" | "RELEASED" | "REFUNDED"; amountKopecks: number; occurredAt: string }>,
  };
  assert.throws(() => reconcilePromotionSpend({ ...base, avitoRows: [{ ...base.avitoRows[0]!, windowTo: "2026-11-07T00:00:00.000Z" }] }), /exact comparison window/);
  assert.throws(() => reconcilePromotionSpend({ ...base, avitoRows: [base.avitoRows[0]!, base.avitoRows[0]!] }), /Duplicate/);
  assert.throws(() => reconcilePromotionSpend({ ...base, avitoRows: [{ ...base.avitoRows[0]!, promoSpendKopecks: -1 }] }), /Invalid Avito/);
  assert.throws(() => reconcilePromotionSpend({ ...base, ledgerEntries: [
    { actionPlanId: "p", entryType: "COMMITTED", amountKopecks: 10, occurredAt: "2026-11-02T00:00:00.000Z" },
    { actionPlanId: "p", entryType: "REFUNDED", amountKopecks: 11, occurredAt: "2026-11-03T00:00:00.000Z" },
  ] }), /lifecycle/);
});
