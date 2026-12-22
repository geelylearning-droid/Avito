import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import test from "node:test";
import { PostgresNewBuildBatchStore } from "../src/infrastructure/db/postgres-newbuild-batch-store.js";

const { Pool } = pg;
const connectionString = process.env.TEST_DATABASE_URL?.trim();

test("PostgreSQL batch checkpoints survive store recreation and resume only unfinished lots", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 4, options: `-c search_path=${schema}` });
    const migration = await readFile(
      new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url),
      "utf8",
    );
    await scoped.query(migration);

    const input = {
      passportId: "passport-integration",
      passportVersion: 7,
      constructionStage: "UNDER_CONSTRUCTION" as const,
      selectedLotIds: ["lot-1", "lot-2", "lot-3"],
    };
    const firstStore = new PostgresNewBuildBatchStore(scoped);
    const run = await firstStore.createOrResumeRun(input);
    const initialCheckpoints = await firstStore.loadCheckpoints(run.batchId);
    const lotOneKey = initialCheckpoints.find((item) => item.lotId === "lot-1")?.idempotencyKey;
    assert.ok(lotOneKey);
    const claims = await Promise.all([
      firstStore.claimLot(run.batchId, "lot-1"),
      new PostgresNewBuildBatchStore(scoped).claimLot(run.batchId, "lot-1"),
    ]);
    assert.deepEqual(claims.sort(), [false, true]);
    await firstStore.persistLotResult({
      batchId: run.batchId, lotId: "lot-1",
      idempotencyKey: lotOneKey, status: "GENERATED",
      contentVersionIds: ["content-version-1", "content-version-2"],
    });
    await firstStore.markLotStarted(run.batchId, "lot-2");
    const activeLeaseReclaim = await new PostgresNewBuildBatchStore(scoped).claimLot(run.batchId, "lot-2");
    assert.equal(activeLeaseReclaim, false);
    // Simulate a process crash: the lease timestamp is older than the bounded
    // recovery window. A replacement worker may reclaim it exactly once.
    await scoped.query(
      "UPDATE newbuild_batch_lot_checkpoints SET updated_at=now() - interval '16 minutes' WHERE batch_id=$1 AND lot_id=$2",
      [run.batchId, "lot-2"],
    );
    const reclaimed = await new PostgresNewBuildBatchStore(scoped).claimLot(run.batchId, "lot-2");
    assert.equal(reclaimed, true);
    const duplicateReclaim = await firstStore.claimLot(run.batchId, "lot-2");
    assert.equal(duplicateReclaim, false);
    await firstStore.recordLotFailure(run.batchId, "lot-2", "synthetic failure");

    // A new store instance represents a process restart. The run identity and
    // completed item checkpoint are recovered from PostgreSQL, not caller memory.
    const restartedStore = new PostgresNewBuildBatchStore(scoped);
    const resumed = await restartedStore.createOrResumeRun(input);
    assert.equal(resumed.batchId, run.batchId);
    const checkpoints = await restartedStore.loadCheckpoints(run.batchId);
    assert.deepEqual(checkpoints.map((item) => item.lotId), ["lot-1", "lot-2", "lot-3"]);
    assert.equal(checkpoints[0]?.status, "GENERATED");
    assert.deepEqual(checkpoints[0]?.contentVersionIds, ["content-version-1", "content-version-2"]);
    assert.equal(checkpoints[1]?.status, "FAILED");
    assert.equal(checkpoints[1]?.error, "synthetic failure");
    assert.equal(checkpoints[2]?.status, "PENDING");
    assert.deepEqual(await restartedStore.loadResumeCheckpoints(run.batchId), [
      { lotId: "lot-1", idempotencyKey: checkpoints[0]!.idempotencyKey, status: "GENERATED" },
      { lotId: "lot-2", idempotencyKey: checkpoints[1]!.idempotencyKey, status: "FAILED" },
    ]);

    const finalStatus = await restartedStore.finalizeRun(run.batchId);
    assert.equal(finalStatus, "PARTIAL");
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});

test("PostgreSQL batch run idempotency is scoped to immutable input", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_key_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    const migration = await readFile(
      new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url),
      "utf8",
    );
    await scoped.query(migration);
    const store = new PostgresNewBuildBatchStore(scoped);
    const base = {
      passportId: "passport-idempotency",
      passportVersion: 2,
      constructionStage: "PLANNED" as const,
      selectedLotIds: ["lot-a", "lot-b"],
    };
    const first = await store.createOrResumeRun(base);
    const again = await store.createOrResumeRun(base);
    assert.equal(again.batchId, first.batchId);
    const changed = await store.createOrResumeRun({ ...base, selectedLotIds: ["lot-a", "lot-c"] });
    assert.notEqual(changed.batchId, first.batchId);
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
