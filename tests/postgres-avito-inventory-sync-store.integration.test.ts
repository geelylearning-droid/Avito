import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import test from "node:test";
import { PostgresAvitoInventorySyncStore } from "../src/infrastructure/db/postgres-avito-inventory-sync-store.js";
import type { InventorySnapshot } from "../src/application/ingestion/inventory-sync.js";

const { Pool } = pg;
const connectionString = process.env.TEST_DATABASE_URL?.trim();

function snapshot(input: {
  ids: string[];
  completed: boolean;
  capturedAt: string;
}): InventorySnapshot {
  return {
    completed: input.completed,
    pagesRead: 1,
    capturedAt: input.capturedAt,
    items: input.ids.map((id) => ({
      externalItemId: id,
      status: "active",
      raw: { id, status: "active" },
    })),
  };
}

test("PostgreSQL Avito inventory snapshots persist observations and only reconcile complete runs", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = "avito_inventory_it_" + randomUUID().replace(/-/g, "");
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 4, options: `-c search_path=${schema}` });
    await scoped.query(`
      CREATE TABLE sync_runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        source text NOT NULL,
        capability text NOT NULL,
        started_at timestamptz NOT NULL,
        completed_at timestamptz NOT NULL,
        status text NOT NULL,
        pages_read integer NOT NULL,
        records_seen integer NOT NULL,
        snapshot_complete boolean NOT NULL
      );
      CREATE TABLE listings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        platform text NOT NULL,
        external_item_id text,
        UNIQUE(platform,external_item_id)
      );
      CREATE TABLE inventory_observations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        sync_run_id uuid NOT NULL REFERENCES sync_runs(id),
        external_item_id text NOT NULL,
        platform_status text,
        observed_at timestamptz NOT NULL,
        raw_payload jsonb NOT NULL,
        UNIQUE(sync_run_id,external_item_id)
      );
      CREATE TABLE listing_missing_evidence (
        listing_id uuid PRIMARY KEY REFERENCES listings(id),
        external_item_id text NOT NULL,
        consecutive_complete_misses integer NOT NULL CHECK(consecutive_complete_misses>=1),
        first_missed_at timestamptz NOT NULL,
        last_missed_at timestamptz NOT NULL,
        last_sync_run_id uuid NOT NULL REFERENCES sync_runs(id),
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await scoped.query(
      "INSERT INTO listings(platform,external_item_id) VALUES('avito','A'),('avito','B'),('avito','C')",
    );

    const store = new PostgresAvitoInventorySyncStore(scoped);
    const first = await store.recordSnapshot({
      snapshot: snapshot({ ids: ["A"], completed: true, capturedAt: "2026-12-23T10:00:00.000Z" }),
      startedAt: "2026-12-23T09:59:00.000Z",
      completedAt: "2026-12-23T10:00:01.000Z",
    });
    assert.equal(first.observationsSaved, 1);
    assert.equal(first.missingEvidenceCount, 2);
    assert.equal(first.confirmedMissingCount, 0);

    const incomplete = await store.recordSnapshot({
      snapshot: snapshot({ ids: ["A", "B"], completed: false, capturedAt: "2026-12-23T10:30:00.000Z" }),
      startedAt: "2026-12-23T10:29:00.000Z",
      completedAt: "2026-12-23T10:30:01.000Z",
    });
    assert.equal(incomplete.snapshotComplete, false);
    assert.equal(incomplete.missingEvidenceCount, 0);
    assert.equal(incomplete.confirmedMissingCount, 0);

    const secondComplete = await store.recordSnapshot({
      snapshot: snapshot({ ids: ["A"], completed: true, capturedAt: "2026-12-23T11:00:00.000Z" }),
      startedAt: "2026-12-23T10:59:00.000Z",
      completedAt: "2026-12-23T11:00:01.000Z",
    });
    assert.equal(secondComplete.missingEvidenceCount, 2);
    assert.equal(secondComplete.confirmedMissingCount, 2);

    const thirdComplete = await store.recordSnapshot({
      snapshot: snapshot({ ids: ["A", "B"], completed: true, capturedAt: "2026-12-23T12:00:00.000Z" }),
      startedAt: "2026-12-23T11:59:00.000Z",
      completedAt: "2026-12-23T12:00:01.000Z",
    });
    assert.equal(thirdComplete.missingEvidenceCount, 1);
    assert.equal(thirdComplete.confirmedMissingCount, 1);

    const evidence = await scoped.query(
      "SELECT listing.external_item_id,evidence.consecutive_complete_misses FROM listing_missing_evidence evidence JOIN listings listing ON listing.id=evidence.listing_id ORDER BY listing.external_item_id",
    );
    assert.deepEqual(evidence.rows, [{ external_item_id: "C", consecutive_complete_misses: 3 }]);

    const runs = await scoped.query("SELECT status,snapshot_complete,records_seen FROM sync_runs ORDER BY started_at");
    assert.deepEqual(runs.rows, [
      { status: "SUCCEEDED", snapshot_complete: true, records_seen: 1 },
      { status: "INCOMPLETE", snapshot_complete: false, records_seen: 2 },
      { status: "SUCCEEDED", snapshot_complete: true, records_seen: 1 },
      { status: "SUCCEEDED", snapshot_complete: true, records_seen: 2 },
    ]);
    const observations = await scoped.query("SELECT COUNT(*)::int AS count FROM inventory_observations");
    assert.equal(observations.rows[0]?.count, 6);
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
