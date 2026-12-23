import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoInventorySyncStore } from "../src/infrastructure/db/postgres-avito-inventory-sync-store.js";
import type { InventorySnapshot } from "../src/application/ingestion/inventory-sync.js";

function snapshot(completed: boolean): InventorySnapshot {
  return {
    completed,
    pagesRead: 2,
    capturedAt: "2026-12-23T12:00:00.000Z",
    items: [
      { externalItemId: "101", status: "active", raw: { id: 101, status: "active" } },
      { externalItemId: "102", status: "closed", raw: { id: 102, status: "closed" } },
    ],
  };
}

test("complete Avito inventory snapshots persist observations and reconcile missing evidence transactionally", async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let released = false;
  const store = new PostgresAvitoInventorySyncStore({
    async connect() {
      return {
        async query(sql: string, values: unknown[] = []) {
          calls.push({ sql, values });
          if (sql.includes("INSERT INTO sync_runs")) return { rows: [{ id: "sync-run-1" }], rowCount: 1 };
          if (sql.includes("WITH missing AS")) {
            return { rows: [{ missing_evidence_count: 3, confirmed_missing_count: 1 }], rowCount: 1 };
          }
          return { rows: [], rowCount: 0 };
        },
        release() { released = true; },
      };
    },
  } as never);

  const result = await store.recordSnapshot({
    snapshot: snapshot(true),
    startedAt: "2026-12-23T11:59:00.000Z",
    completedAt: "2026-12-23T12:00:01.000Z",
  });

  assert.deepEqual(result, {
    syncRunId: "sync-run-1",
    observationsSaved: 2,
    missingEvidenceCount: 3,
    confirmedMissingCount: 1,
    snapshotComplete: true,
  });
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[1]!.sql, /INSERT INTO sync_runs/);
  assert.match(calls[2]!.sql, /INSERT INTO inventory_observations/);
  assert.match(calls[3]!.sql, /DELETE FROM listing_missing_evidence/);
  assert.match(calls[4]!.sql, /WITH missing AS/);
  assert.equal(calls.at(-1)?.sql, "COMMIT");
  assert.deepEqual(calls[2]?.values?.[2], JSON.stringify([
    { external_item_id: "101", platform_status: "active", raw_payload: { id: 101, status: "active" } },
    { external_item_id: "102", platform_status: "closed", raw_payload: { id: 102, status: "closed" } },
  ]));
  assert.equal(released, true);
});

test("incomplete Avito inventory snapshots are persisted without changing missing-listing evidence", async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  const store = new PostgresAvitoInventorySyncStore({
    async connect() {
      return {
        async query(sql: string, values: unknown[] = []) {
          calls.push({ sql, values });
          if (sql.includes("INSERT INTO sync_runs")) return { rows: [{ id: "sync-run-incomplete" }], rowCount: 1 };
          return { rows: [], rowCount: 0 };
        },
        release() {},
      };
    },
  } as never);

  const result = await store.recordSnapshot({
    snapshot: snapshot(false),
    startedAt: "2026-12-23T11:59:00.000Z",
    completedAt: "2026-12-23T12:00:01.000Z",
  });

  assert.equal(result.snapshotComplete, false);
  assert.equal(result.missingEvidenceCount, 0);
  assert.equal(calls.some(call => /DELETE FROM listing_missing_evidence|WITH missing AS/.test(call.sql)), false);
  assert.equal(calls.at(-1)?.sql, "COMMIT");
  assert.equal(calls[1]?.values?.[2], "INCOMPLETE");
  assert.equal(calls[1]?.values?.[5], false);
});

test("Avito inventory snapshot rejects duplicate IDs before opening a database connection", async () => {
  let connected = false;
  const store = new PostgresAvitoInventorySyncStore({
    async connect() {
      connected = true;
      throw new Error("must not connect");
    },
  } as never);
  const duplicate = snapshot(true);
  duplicate.items[1] = { ...duplicate.items[0]! };
  await assert.rejects(store.recordSnapshot({
    snapshot: duplicate,
    startedAt: "2026-12-23T11:59:00.000Z",
    completedAt: "2026-12-23T12:00:01.000Z",
  }), /invalid or duplicate listing/);
  assert.equal(connected, false);
});


test("failed Avito inventory reads create a durable failed sync run without storing partial observations", async () => {
  const calls: Array<{ sql: string; values: unknown[] }> = [];
  let released = false;
  const store = new PostgresAvitoInventorySyncStore({
    async connect() {
      return {
        async query(sql: string, values: unknown[] = []) {
          calls.push({ sql, values });
          return { rows: [{ id: "sync-run-failed" }], rowCount: 1 };
        },
        release() { released = true; },
      };
    },
  } as never);

  const result = await store.recordFailure({
    startedAt: "2026-12-23T11:59:00.000Z",
    completedAt: "2026-12-23T12:00:01.000Z",
  });
  assert.deepEqual(result, { syncRunId: "sync-run-failed" });
  assert.equal(calls.length, 1);
  assert.match(calls[0]!.sql, /'FAILED'.*'INVENTORY_READ_FAILED'/s);
  assert.match(calls[0]!.sql, /detailed error is available only in the worker output/);
  assert.equal(calls[0]!.values[0], "2026-12-23T11:59:00.000Z");
  assert.equal(released, true);
});
