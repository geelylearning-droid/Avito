import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoReadSyncStatusStore } from "../src/infrastructure/db/postgres-avito-read-sync-status-store.js";

test("read sync status is account-scoped for stats and reports exact persisted windows", async () => {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const store = new PostgresAvitoReadSyncStatusStore({
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM sync_runs run")) return { rows: [{
        id: "inventory-1", status: "INCOMPLETE", started_at: "2026-12-23T10:00:00.000Z",
        completed_at: "2026-12-23T10:01:00.000Z", pages_read: 3, records_seen: 42,
        snapshot_complete: false, error_code: null, observations_saved: 42,
      }] };
      if (sql.includes("FROM avito_stats_sync_runs")) return { rows: [{
        id: "stats-1", status: "SUCCEEDED", requested_from: "2026-12-22T10:00:00.000Z",
        requested_to: "2026-12-23T10:00:00.000Z", started_at: "2026-12-23T10:01:00.000Z",
        completed_at: "2026-12-23T10:02:00.000Z", requested_count: 5, received_count: 5,
        saved_count: 5, error_code: null,
      }] };
      if (sql.includes("FROM metric_windows")) return { rows: [{
        windows: 5, impressions: "1000", views: "100", contacts: "8",
        spend_kopecks: "25000", promo_spend_kopecks: "20000",
      }] };
      throw new Error("Unexpected query");
    },
  });

  const result = await store.getLatest(12345);
  assert.equal(calls[1]?.params[0], 12345);
  assert.deepEqual(calls[2]?.params, [
    "2026-12-22T10:00:00.000Z", "2026-12-23T10:00:00.000Z",
    "2026-12-23T10:01:00.000Z", "2026-12-23T10:02:00.000Z",
  ]);
  assert.equal(result.inventory?.status, "INCOMPLETE");
  assert.equal(result.inventory?.observationsSaved, 42);
  assert.equal(result.statistics?.saved, 5);
  assert.deepEqual(result.statistics?.metrics, {
    windows: 5, impressions: 1000, views: 100, contacts: 8,
    spendKopecks: 25000, promoSpendKopecks: 20000,
  });
});

test("read sync status preserves unknown metrics rather than converting them to zero", async () => {
  const store = new PostgresAvitoReadSyncStatusStore({
    async query(sql: string) {
      if (sql.includes("FROM sync_runs run")) return { rows: [] };
      if (sql.includes("FROM avito_stats_sync_runs")) return { rows: [{
        id: "stats-1", status: "FAILED", requested_from: "2026-12-22T10:00:00.000Z",
        requested_to: "2026-12-23T10:00:00.000Z", started_at: "2026-12-23T10:01:00.000Z",
        completed_at: "2026-12-23T10:02:00.000Z", requested_count: 5, received_count: 0,
        saved_count: 0, error_code: "SYNC_FAILED",
      }] };
      return { rows: [{ windows: 0, impressions: null, views: null, contacts: null,
        spend_kopecks: null, promo_spend_kopecks: null }] };
    },
  });
  const result = await store.getLatest(12345);
  assert.equal(result.inventory, null);
  assert.equal(result.statistics?.status, "FAILED");
  assert.equal(result.statistics?.metrics?.impressions, null);
  assert.equal(result.statistics?.metrics?.spendKopecks, null);
});

test("read sync status rejects an invalid account identifier before querying", async () => {
  let queried = false;
  const store = new PostgresAvitoReadSyncStatusStore({
    async query() { queried = true; return { rows: [] }; },
  });
  await assert.rejects(store.getLatest(0), /positive safe integer/);
  assert.equal(queried, false);
});
