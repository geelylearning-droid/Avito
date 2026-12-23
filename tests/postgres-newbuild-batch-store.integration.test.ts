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
    await scoped.query("CREATE TABLE content_versions (id uuid PRIMARY KEY, generator jsonb NOT NULL DEFAULT '{}'::jsonb)");
    const migration = await readFile(
      new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url),
      "utf8",
    );
    await scoped.query(migration);
    await scoped.query(await readFile(new URL("../migrations/0062_newbuild_batch_context_recovery.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0063_newbuild_batch_lease_fencing.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0064_newbuild_batch_lease_expiry.sql", import.meta.url), "utf8"));

    const input = {
      passportId: "passport-integration",
      passportVersion: 7,
      constructionStage: "UNDER_CONSTRUCTION" as const,
      generationContextHash: "a".repeat(64),
      generationContext: { audience: "семья с детьми", buyerBrief: { primaryGoal: "переезд" } },
      selectedLotIds: ["lot-1", "lot-2", "lot-3"],
    };
    const firstStore = new PostgresNewBuildBatchStore(scoped);
    const run = await firstStore.createOrResumeRun(input);
    assert.deepEqual((await firstStore.listRecoverableRuns()).map((item) => item.batchId), [run.batchId]);
    const initialCheckpoints = await firstStore.loadCheckpoints(run.batchId);
    const lotOneKey = initialCheckpoints.find((item) => item.lotId === "lot-1")?.idempotencyKey;
    assert.ok(lotOneKey);
    const claims = await Promise.all([
      firstStore.claimLot(run.batchId, "lot-1"),
      new PostgresNewBuildBatchStore(scoped).claimLot(run.batchId, "lot-1"),
    ]);
    assert.equal(claims.filter((claim) => typeof claim === "string").length, 1);
    const lotOneLease = claims.find((claim): claim is string => typeof claim === "string");
    assert.ok(lotOneLease);
    await firstStore.persistLotResult({
      batchId: run.batchId, lotId: "lot-1",
      idempotencyKey: lotOneKey, leaseToken: lotOneLease, status: "GENERATED",
      contentVersionIds: ["content-version-1", "content-version-2"],
    });
    const lotTwoLease = await firstStore.markLotStarted(run.batchId, "lot-2");
    await firstStore.recordLotFailure(run.batchId, "lot-2", lotTwoLease, "synthetic failure");
    const lotThreeKey = initialCheckpoints.find((item) => item.lotId === "lot-3")?.idempotencyKey;
    assert.ok(lotThreeKey);
    const lotThreeLease = await firstStore.markLotStarted(run.batchId, "lot-3");
    await firstStore.persistLotResult({
      batchId: run.batchId, lotId: "lot-3",
      idempotencyKey: lotThreeKey, leaseToken: lotThreeLease, status: "BLOCKED",
      errorMessage: "passport fact is not verified",
    });

    // A new store instance represents a process restart. The run identity and
    // completed item checkpoint are recovered from PostgreSQL, not caller memory.
    const restartedStore = new PostgresNewBuildBatchStore(scoped);
    const resumed = await restartedStore.createOrResumeRun(input);
    assert.equal(resumed.batchId, run.batchId);
    assert.deepEqual(resumed.generationContext, input.generationContext);
    const checkpoints = await restartedStore.loadCheckpoints(run.batchId);
    assert.deepEqual(checkpoints.map((item) => item.lotId), ["lot-1", "lot-2", "lot-3"]);
    assert.equal(checkpoints[0]?.status, "GENERATED");
    assert.deepEqual(checkpoints[0]?.contentVersionIds, ["content-version-1", "content-version-2"]);
    assert.equal(checkpoints[1]?.status, "FAILED");
    assert.equal(checkpoints[1]?.error, "synthetic failure");
    assert.equal(checkpoints[2]?.status, "BLOCKED");
    assert.equal(checkpoints[2]?.error, "passport fact is not verified");
    assert.deepEqual(await restartedStore.loadResumeCheckpoints(run.batchId), [
      { lotId: "lot-1", idempotencyKey: checkpoints[0]!.idempotencyKey, status: "GENERATED" },
      { lotId: "lot-2", idempotencyKey: checkpoints[1]!.idempotencyKey, status: "FAILED" },
      { lotId: "lot-3", idempotencyKey: checkpoints[2]!.idempotencyKey, status: "BLOCKED" },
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
    await scoped.query("CREATE TABLE content_versions (id uuid PRIMARY KEY, generator jsonb NOT NULL DEFAULT '{}'::jsonb)");
    const migration = await readFile(
      new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url),
      "utf8",
    );
    await scoped.query(migration);
    await scoped.query(await readFile(new URL("../migrations/0062_newbuild_batch_context_recovery.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0063_newbuild_batch_lease_fencing.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0064_newbuild_batch_lease_expiry.sql", import.meta.url), "utf8"));
    const store = new PostgresNewBuildBatchStore(scoped);
    const base = {
      passportId: "passport-idempotency",
      passportVersion: 2,
      constructionStage: "PLANNED" as const,
      generationContextHash: "b".repeat(64),
      generationContext: { audience: "первое" },
      selectedLotIds: ["lot-a", "lot-b"],
    };
    const first = await store.createOrResumeRun(base);
    const again = await store.createOrResumeRun(base);
    assert.equal(again.batchId, first.batchId);
    const changed = await store.createOrResumeRun({ ...base, selectedLotIds: ["lot-a", "lot-c"] });
    assert.notEqual(changed.batchId, first.batchId);
    const changedContext = await store.createOrResumeRun({ ...base, generationContextHash: "c".repeat(64), generationContext: { audience: "другое" } });
    assert.notEqual(changedContext.batchId, first.batchId);
    const fiveHundred = await store.createOrResumeRun({
      passportId: "passport-500-lots",
      passportVersion: 1,
      constructionStage: "UNDER_CONSTRUCTION",
      generationContextHash: "d".repeat(64),
      generationContext: { audience: "synthetic 500-lot acceptance" },
      selectedLotIds: Array.from({ length: 500 }, (_, index) => "lot-" + String(index + 1).padStart(3, "0")),
    });
    assert.equal(fiveHundred.requestedCount, 500);
    assert.equal(fiveHundred.uniqueCount, 500);
    assert.equal((await store.loadCheckpoints(fiveHundred.batchId)).length, 500);

    const duplicateInputRun = await store.createOrResumeRun({
      ...base,
      passportId: "passport-duplicate-input",
      selectedLotIds: ["lot-b", "lot-a", "lot-b"],
    });
    assert.equal(duplicateInputRun.requestedCount, 3);
    assert.equal(duplicateInputRun.uniqueCount, 2);
    assert.deepEqual(
      (await store.loadCheckpoints(duplicateInputRun.batchId)).map((item) => item.lotId),
      ["lot-b", "lot-a"],
    );
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});


test("batch migration prevents duplicate content versions after a persistence/checkpoint interruption", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_content_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    await scoped.query("CREATE TABLE content_versions (id uuid PRIMARY KEY, generator jsonb NOT NULL DEFAULT '{}'::jsonb)");
    const migration = await readFile(new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url), "utf8");
    await scoped.query(migration);
    await scoped.query(await readFile(new URL("../migrations/0062_newbuild_batch_context_recovery.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0063_newbuild_batch_lease_fencing.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0064_newbuild_batch_lease_expiry.sql", import.meta.url), "utf8"));
    const key = "lot-key";
    const firstVersionId = randomUUID();
    await scoped.query(
      "INSERT INTO content_versions(id,generator) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING",
      [firstVersionId, JSON.stringify({ batchLotIdempotencyKey: key, angle: "FACT_FIRST" })],
    );
    const duplicate = await scoped.query(
      "INSERT INTO content_versions(id,generator) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING",
      [randomUUID(), JSON.stringify({ batchLotIdempotencyKey: key, angle: "FACT_FIRST" })],
    );
    assert.equal(duplicate.rowCount, 0);
    const rows = await scoped.query("SELECT id FROM content_versions WHERE generator->>'batchLotIdempotencyKey'=$1", [key]);
    assert.deepEqual(rows.rows.map((row) => row.id), [firstVersionId]);
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});


test("PostgreSQL content-version lookup returns the owner-ranked primary variant first", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_variant_order_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    await scoped.query(`CREATE TABLE content_versions (
      id uuid PRIMARY KEY,
      generator jsonb NOT NULL DEFAULT '{}'::jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await scoped.query(await readFile(new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url), "utf8"));
    const { PostgresContentStudioStore } = await import("../src/infrastructure/db/postgres-content-studio-store.js");
    const store = new PostgresContentStudioStore(scoped);
    const key = "ranked-lot-key";
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    await scoped.query(
      `INSERT INTO content_versions(id,generator,created_at) VALUES
        ($1,$4::jsonb,now()+interval '1 day'),
        ($2,$5::jsonb,now()),
        ($3,$6::jsonb,now()-interval '1 day')`,
      [
        ids[0], ids[1], ids[2],
        JSON.stringify({ batchLotIdempotencyKey: key, angle: "FACT_FIRST", batchVariantRank: 0 }),
        JSON.stringify({ batchLotIdempotencyKey: key, angle: "LIFESTYLE", batchVariantRank: 1 }),
        JSON.stringify({ batchLotIdempotencyKey: key, angle: "INVESTMENT", batchVariantRank: 2 }),
      ],
    );
    assert.deepEqual(await store.listBatchLotContentVersionIds(key), ids);
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});

test("PostgreSQL batch worker lease heartbeat prevents reclaim until the lease expires", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_lease_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 4, options: `-c search_path=${schema}` });
    await scoped.query("CREATE TABLE content_versions (id uuid PRIMARY KEY, generator jsonb NOT NULL DEFAULT '{}'::jsonb)");
    await scoped.query(await readFile(new URL("../migrations/0061_newbuild_batch_checkpoints.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0062_newbuild_batch_context_recovery.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0063_newbuild_batch_lease_fencing.sql", import.meta.url), "utf8"));
    await scoped.query(await readFile(new URL("../migrations/0064_newbuild_batch_lease_expiry.sql", import.meta.url), "utf8"));

    const store = new PostgresNewBuildBatchStore(scoped);
    const run = await store.createOrResumeRun({
      passportId: "passport-lease",
      passportVersion: 1,
      constructionStage: "PLANNED",
      generationContextHash: "e".repeat(64),
      generationContext: {},
      selectedLotIds: ["lot-lease"],
    });
    const firstLease = await store.claimLot(run.batchId, "lot-lease");
    assert.ok(firstLease);
    const competingStore = new PostgresNewBuildBatchStore(scoped);
    assert.equal(await competingStore.claimLot(run.batchId, "lot-lease"), null);

    // An expired owner cannot heartbeat or commit any terminal state, even
    // before another worker has reclaimed the lot.
    await scoped.query(
      "UPDATE newbuild_batch_lot_checkpoints SET lease_expires_at=now()-interval '31 minutes' WHERE batch_id=$1 AND lot_id=$2",
      [run.batchId, "lot-lease"],
    );
    await assert.rejects(() => store.heartbeatLot(run.batchId, "lot-lease", firstLease), /lease/);
    const leaseCheckpoint = (await store.loadCheckpoints(run.batchId))[0];
    assert.ok(leaseCheckpoint);
    await assert.rejects(() => store.persistLotResult({
      batchId: run.batchId, lotId: "lot-lease", idempotencyKey: leaseCheckpoint.idempotencyKey,
      leaseToken: firstLease, status: "GENERATED", contentVersionIds: [],
    }), /checkpoint/);
    await assert.rejects(() => store.persistLotResult({
      batchId: run.batchId, lotId: "lot-lease", idempotencyKey: leaseCheckpoint.idempotencyKey,
      leaseToken: firstLease, status: "BLOCKED", errorMessage: "stale blocked result",
    }), /checkpoint/);
    await assert.rejects(() => store.recordLotFailure(run.batchId, "lot-lease", firstLease, "stale failure"), /checkpoint/);

    // Once expired, exactly one competing worker may reclaim the lot.
    const reclaimed = await Promise.all([
      store.claimLot(run.batchId, "lot-lease"),
      competingStore.claimLot(run.batchId, "lot-lease"),
    ]);
    assert.equal(reclaimed.filter((claim) => typeof claim === "string").length, 1);
    assert.equal(reclaimed.filter((claim) => claim === null).length, 1);
    const newLease = reclaimed.find((claim): claim is string => typeof claim === "string");
    assert.ok(newLease);
    assert.notEqual(newLease, firstLease);
    await assert.rejects(() => store.heartbeatLot(run.batchId, "lot-lease", firstLease), /lease/);
    await assert.rejects(() => store.persistLotResult({
      batchId: run.batchId, lotId: "lot-lease", idempotencyKey: leaseCheckpoint.idempotencyKey,
      leaseToken: firstLease, status: "GENERATED", contentVersionIds: [],
    }), /checkpoint/);
    await assert.rejects(() => store.recordLotFailure(run.batchId, "lot-lease", firstLease, "stale failure after reclaim"), /checkpoint/);
    await store.heartbeatLot(run.batchId, "lot-lease", newLease);
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});

test("partial and failed runs automatically recover failed lots up to three attempts", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `newbuild_batch_auto_retry_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({ connectionString, max: 2, options: `-c search_path=${schema}` });
    await scoped.query("CREATE TABLE content_versions (id uuid PRIMARY KEY, generator jsonb NOT NULL DEFAULT '{}'::jsonb)");
    for (const migration of [
      "0061_newbuild_batch_checkpoints.sql",
      "0062_newbuild_batch_context_recovery.sql",
      "0063_newbuild_batch_lease_fencing.sql",
      "0064_newbuild_batch_lease_expiry.sql",
    ]) {
      await scoped.query(await readFile(new URL("../migrations/" + migration, import.meta.url), "utf8"));
    }
    const store = new PostgresNewBuildBatchStore(scoped);
    const input = {
      passportId: "passport-auto-retry",
      passportVersion: 1,
      constructionStage: "PLANNED" as const,
      generationContextHash: "e".repeat(64),
      generationContext: { audience: "synthetic recovery" },
      selectedLotIds: ["lot-retry"],
    };
    const run = await store.createOrResumeRun(input);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const lease = await store.claimLot(run.batchId, "lot-retry");
      assert.ok(lease, "failed lot should be claimable for the next bounded attempt");
      await store.recordLotFailure(run.batchId, "lot-retry", lease, "synthetic transient failure");
      assert.equal(await store.finalizeRun(run.batchId), "FAILED");
      const recoverable = await store.listRecoverableRuns();
      if (attempt < 3) {
        assert.deepEqual(recoverable.map((item) => item.batchId), [run.batchId]);
      } else {
        assert.deepEqual(recoverable, [], "automatic recovery stops after the third attempt");
        assert.equal(await store.claimLot(run.batchId, "lot-retry"), null, "an exhausted lot cannot be claimed again automatically");
      }
    }

    const preflightRun = await store.createOrResumeRun({
      ...input,
      passportId: "passport-preflight-retry",
      generationContextHash: "f".repeat(64),
      selectedLotIds: ["lot-pending"],
    });
    assert.equal(await store.failPendingLots(preflightRun.batchId, "synthetic preflight failure"), 1);
    assert.equal(await store.finalizeRun(preflightRun.batchId), "FAILED");
    const preflightCheckpoint = (await store.loadCheckpoints(preflightRun.batchId))[0];
    assert.equal(preflightCheckpoint?.attemptCount, 1);
    assert.ok((await store.listRecoverableRuns()).some((item) => item.batchId === preflightRun.batchId));
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
