import test from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { loadPromotionSpendReconciliation } from "../src/infrastructure/db/postgres-promotion-spend-reconciliation-store.js";

const from = "2026-11-01T00:00:00.000Z";
const to = "2026-11-08T00:00:00.000Z";
const now = "2026-11-08T01:00:00.000Z";

function fakePool(options: { activeCount?: string; rows?: Array<Record<string, unknown>>; ledger?: Array<Record<string, unknown>> } = {}) {
  const calls: string[] = [];
  const pool = {
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes("GROUP BY mw.window_from")) return { rows: [{ window_from: from, window_to: to, listing_count: "1" }] };
      if (sql.includes("COUNT(*)::text AS count")) return { rows: [{ count: options.activeCount ?? "1" }] };
      if (sql.includes("FROM metric_windows mw")) return { rows: options.rows ?? [
        { listing_id: "listing-1", promo_spend_kopecks: "12500", window_from: from, window_to: to },
      ] };
      if (sql.includes("FROM financial_ledger fl")) return { rows: options.ledger ?? [
        { action_plan_id: "plan-1", entry_type: "COMMITTED", amount_kopecks: "12500", occurred_at: "2026-11-04T12:00:00.000Z" },
      ] };
      throw new Error("Unexpected SQL query");
    },
  };
  return { pool: pool as unknown as Pool, calls };
}

test("loads exact Stats window and includes reconciliation in a verified full scope", async () => {
  const { pool, calls } = fakePool();
  const report = await loadPromotionSpendReconciliation({
    pool, generatedAt: now, lookbackDays: 14, avitoScopeVerified: true, ledgerAuthorityVerified: true,
  });
  assert.equal(report?.status, "RECONCILED");
  assert.equal(report?.avitoPromoSpendKopecks, 12500);
  assert.equal(report?.agentNetCommittedSpendKopecks, 12500);
  assert.equal(calls.length, 4);
  assert.ok(calls.some((sql) => sql.includes("CPX_SET_MANUAL")));
});

test("does not claim full scope when active inventory exceeds Stats rows", async () => {
  const { pool } = fakePool({ activeCount: "2" });
  const report = await loadPromotionSpendReconciliation({
    pool, generatedAt: now, lookbackDays: 14, avitoScopeVerified: true, ledgerAuthorityVerified: true,
  });
  assert.equal(report?.status, "INCOMPLETE");
  assert.equal(report?.avitoPromoSpendKopecks, undefined);
});

test("no exact Stats window returns no report rather than zero spend", async () => {
  const { pool } = fakePool();
  const noWindowPool = {
    query: async (sql: string) => sql.includes("GROUP BY mw.window_from") ? { rows: [] } : pool.query(sql),
  } as unknown as Pool;
  const report = await loadPromotionSpendReconciliation({
    pool: noWindowPool, generatedAt: now, lookbackDays: 14, avitoScopeVerified: true, ledgerAuthorityVerified: true,
  });
  assert.equal(report, null);
});

test("verification gates remain independent", async () => {
  const { pool } = fakePool();
  const report = await loadPromotionSpendReconciliation({
    pool, generatedAt: now, lookbackDays: 14, avitoScopeVerified: true, ledgerAuthorityVerified: false,
  });
  assert.equal(report?.status, "NOT_AUTHORIZED");
});
