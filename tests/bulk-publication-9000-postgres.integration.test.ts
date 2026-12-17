import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";
import {
  buildBulkImportPlan,
  parseBulkCsv,
} from "../src/application/bulk-publication/csv-import.js";
import { fingerprintBulkHeaders, type BulkFieldMappingDefinition } from "../src/application/bulk-publication/field-mapping.js";
import { runBulkMappingWorkerOnce } from "../src/application/bulk-publication/mapping-worker.js";
import { PostgresBulkPublicationMappingTemplateStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-template-store.js";
import { PostgresBulkPublicationMappingWorkerStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-worker-store.js";
import { runBulkIntakeWorkerOnce } from "../src/application/bulk-publication/intake-worker.js";
import {
  PostgresBulkPublicationBatchStore,
  type BulkBatchClient,
  type BulkBatchDb,
  type BulkBatchQueryResult,
} from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = "/" + database;
  return url.toString();
}

function createStoreDb(pool: pg.Pool, metrics: { insertChunks: number; maxRowsPerInsert: number }): BulkBatchDb {
  const wrap = (client: pg.PoolClient): BulkBatchClient => ({
    async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
      if (sql.includes("jsonb_to_recordset")) {
        const payload = JSON.parse(String(params[1])) as unknown[];
        metrics.insertChunks += 1;
        metrics.maxRowsPerInsert = Math.max(metrics.maxRowsPerInsert, payload.length);
      }
      const result = await client.query(sql, params);
      return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount };
    },
    release() { client.release(); },
  });

  return {
    async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
      const result = await pool.query(sql, params);
      return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount };
    },
    async connect(): Promise<BulkBatchClient> {
      return wrap(await pool.connect());
    },
  };
}

test("B1f: persists, resumes and completes a real 9,000-row PostgreSQL batch", {
  skip: !baseUrl,
  timeout: 240_000,
}, async () => {
  const parsedBase = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsedBase.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(
    ["localhost", "127.0.0.1"].includes(parsedBase.hostname),
    "B1f acceptance is restricted to localhost PostgreSQL",
  );

  const database = "bulk_9000_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  let pool: pg.Pool | undefined;
  let databaseCreated = false;

  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    databaseCreated = true;
    pool = new pg.Pool({ connectionString: url, max: 4 });
    await pool.query("CREATE TABLE content_studio_users (id uuid PRIMARY KEY)");
    await pool.query("INSERT INTO content_studio_users(id) VALUES ($1::uuid)", [
      "11111111-1111-4111-8111-111111111111",
    ]);
    const readFile = (await import("node:fs/promises")).readFile;
    await pool.query(await readFile("migrations/0068_bulk_publication_batches.sql", "utf8"));
    await pool.query(await readFile("migrations/0069_bulk_publication_mapping_templates.sql", "utf8"));
    await pool.query(await readFile("migrations/0070_bulk_publication_mapping_runs.sql", "utf8"));

    const csv = [
      "source_id,address,price",
      ...Array.from({ length: 9_000 }, (_, index) =>
        `property-${String(index + 1).padStart(5, "0")},Street ${index + 1},${10_000_000 + index}`),
    ].join("\n");
    const parsed = parseBulkCsv(csv);
    assert.equal(parsed.rows.length, 9_000);
    const plan = buildBulkImportPlan(parsed, "source_id");
    assert.equal(plan.items.length, 9_000);
    assert.equal(plan.counts.CREATE, 9_000);
    assert.equal(plan.counts.CONFLICT, 0);

    const metrics = { insertChunks: 0, maxRowsPerInsert: 0 };
    const store = new PostgresBulkPublicationBatchStore(createStoreDb(pool, metrics));
    const sourceSha256 = createHash("sha256").update(csv, "utf8").digest("hex");
    const created = await store.createBatch({
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      idempotencyKey: "b1f-acceptance-9000-row-batch",
      sourceFileName: "inventory-9000.csv",
      sourceFormat: "CSV",
      sourceSha256,
      batchFingerprint: plan.batchFingerprint,
      sourceHeaders: parsed.headers,
      items: plan.items,
      chunkSize: 250,
    });

    assert.equal(created.created, true);
    assert.equal(created.totalItems, 9_000);
    assert.equal(metrics.insertChunks, 36, "9,000 rows must be inserted in 36 bounded DB chunks");
    assert.equal(metrics.maxRowsPerInsert, 250, "no DB insert chunk may exceed 250 rows");

    const templateKey = randomUUID();
    const definition: BulkFieldMappingDefinition = {
      templateId: templateKey,
      templateVersion: 1,
      sourceNamespace: "b1f-9000-acceptance",
      headerFingerprint: fingerprintBulkHeaders(parsed.headers),
      rules: [
        { targetField: "sourceId", sourceColumn: "source_id", transformation: { type: "trim" } },
        { targetField: "address", sourceColumn: "address", transformation: { type: "normalize_whitespace" } },
        { targetField: "priceKopecks", sourceColumn: "price", transformation: { type: "money_kopecks", decimalSeparator: "." } },
      ],
      requiredFields: ["sourceId"],
    };
    const templateStore = new PostgresBulkPublicationMappingTemplateStore(pool);
    const template = await templateStore.createVersion({
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      templateKey,
      expectedLatestVersion: 0,
      name: "9,000-row mapping acceptance",
      sourceHeaders: parsed.headers,
      definition,
    });
    const snapshot = await templateStore.applyToBatch({
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      batchId: created.batchId,
      templateKey: template.templateKey,
      version: template.version,
    });
    assert.equal(snapshot.templateVersion, 1);

    const persisted = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status='PENDING')::int AS pending,
              COUNT(DISTINCT source_id)::int AS distinct_source_ids
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
      [created.batchId],
    );
    const persistedHeaders = await pool.query(
      "SELECT source_headers,source_header_fingerprint FROM bulk_publication_batches WHERE id=$1::uuid",
      [created.batchId],
    );
    assert.deepEqual(persistedHeaders.rows[0]?.source_headers,parsed.headers);
    assert.equal(String(persistedHeaders.rows[0]?.source_header_fingerprint).trim(),fingerprintBulkHeaders(parsed.headers));
    assert.deepEqual(persisted.rows[0], { total: 9_000, pending: 9_000, distinct_source_ids: 9_000 });

    const retry = await store.createBatch({
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      idempotencyKey: "b1f-acceptance-9000-row-batch",
      sourceFileName: "inventory-9000.csv",
      sourceFormat: "CSV",
      sourceSha256,
      batchFingerprint: plan.batchFingerprint,
      sourceHeaders: parsed.headers,
      items: plan.items,
      chunkSize: 250,
    });
    assert.equal(retry.created, false);
    assert.equal(retry.batchId, created.batchId);
    assert.equal(
      (await pool.query("SELECT COUNT(*)::int AS count FROM bulk_publication_batches")).rows[0]?.count,
      1,
      "idempotent retry must not create a second batch",
    );

    assert.equal(await store.queueBatch(created.batchId, "11111111-1111-4111-8111-111111111111"), true);
    const firstRun = await runBulkIntakeWorkerOnce(store, {
      batchLimit: 10,
      maxChunks: 10,
      chunkSize: 250,
    });
    assert.deepEqual(firstRun, {
      scannedBatches: 1,
      claimedChunks: 10,
      completedItems: 2_500,
      completedBatches: 0,
    });

    const afterFirstRun = await store.getBatch(created.batchId, "11111111-1111-4111-8111-111111111111");
    assert.equal(afterFirstRun?.status, "QUEUED");
    assert.equal(afterFirstRun?.nextSequence, 2_501);
    assert.equal(afterFirstRun?.statusCounts.NEEDS_REVIEW, 2_500);
    assert.equal(afterFirstRun?.statusCounts.PENDING, 6_500);

    // Simulate a process crash after claiming a chunk but before persisting completion.
    const abandonedClaim = await store.claimNextChunk({
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      chunkSize: 250,
      leaseSeconds: 30,
    });
    assert.equal(abandonedClaim?.items.length, 250);
    assert.ok(abandonedClaim);
    const activeLeaseRun = await runBulkIntakeWorkerOnce(store, {
      batchLimit: 10,
      maxChunks: 10,
      chunkSize: 250,
    });
    assert.deepEqual(activeLeaseRun, {
      scannedBatches: 0,
      claimedChunks: 0,
      completedItems: 0,
      completedBatches: 0,
    }, "a second worker must not steal a live lease");

    await pool.query(
      `UPDATE bulk_publication_batches
       SET lease_expires_at=now()-interval '1 second'
       WHERE id=$1::uuid`,
      [created.batchId],
    );
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET lease_expires_at=now()-interval '1 second'
       WHERE batch_id=$1::uuid AND claim_token=$2::uuid AND status='PROCESSING'`,
      [created.batchId, abandonedClaim.leaseToken],
    );

    const resumedRun = await runBulkIntakeWorkerOnce(store, {
      batchLimit: 10,
      maxChunks: 100,
      chunkSize: 250,
    });
    assert.equal(resumedRun.scannedBatches, 1);
    assert.equal(resumedRun.completedItems, 6_500);
    assert.equal(resumedRun.claimedChunks, 26);
    assert.equal(resumedRun.completedBatches, 1);

    const finalBatch = await store.getBatch(created.batchId, "11111111-1111-4111-8111-111111111111");
    assert.equal(finalBatch?.status, "COMPLETED");
    assert.equal(finalBatch?.nextSequence, 9_001);
    assert.equal(finalBatch?.statusCounts.NEEDS_REVIEW, 9_000);
    assert.equal(finalBatch?.statusCounts.PENDING ?? 0, 0);
    assert.equal(finalBatch?.statusCounts.PROCESSING ?? 0, 0);

    const attempts = await pool.query(
      `SELECT attempts, COUNT(*)::int AS count
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid
       GROUP BY attempts ORDER BY attempts`,
      [created.batchId],
    );
    assert.deepEqual(attempts.rows, [
      { attempts: 1, count: 8_750 },
      { attempts: 2, count: 250 },
    ], "only the abandoned chunk may be retried");

    const eventCounts = await pool.query(
      `SELECT event_type, COUNT(*)::int AS count
       FROM bulk_publication_batch_events WHERE batch_id=$1::uuid
       GROUP BY event_type`,
      [created.batchId],
    );
    const events = Object.fromEntries(eventCounts.rows.map(row => [String(row.event_type), Number(row.count)]));
    assert.equal(events.BATCH_IMPORTED, 1);
    assert.equal(events.BATCH_QUEUED, 1);
    assert.equal(events.CHUNK_CLAIMED, 37);
    assert.equal(events.CHUNK_COMPLETED, 36);
    assert.equal(events.ITEM_COMPLETED, 9_000);
    assert.equal(events.BATCH_COMPLETED, 1);

    const repeatRun = await runBulkIntakeWorkerOnce(store, {
      batchLimit: 10,
      maxChunks: 100,
      chunkSize: 250,
    });
    assert.deepEqual(repeatRun, {
      scannedBatches: 0,
      claimedChunks: 0,
      completedItems: 0,
      completedBatches: 0,
    }, "completed batches must not be reprocessed");
    const finalCounts = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status='NEEDS_REVIEW')::int AS needs_review,
              COUNT(*) FILTER (WHERE status='PROCESSING')::int AS processing
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
      [created.batchId],
    );
    assert.deepEqual(finalCounts.rows[0], { total: 9_000, needs_review: 9_000, processing: 0 });

    const mappingStore = new PostgresBulkPublicationMappingWorkerStore(pool);
    const firstMapping = await runBulkMappingWorkerOnce(mappingStore, {
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      maxChunks: 10,
      chunkSize: 250,
    });
    assert.equal(firstMapping.processedItems, 2_500);
    assert.equal(firstMapping.blockedItems, 0);
    assert.equal(firstMapping.status, "PENDING");

    const abandonedMappingClaim = await mappingStore.claimNextMappingChunk({
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      chunkSize: 250,
      leaseSeconds: 30,
    });
    assert.equal(abandonedMappingClaim?.items.length, 250);
    assert.ok(abandonedMappingClaim);
    const activeMappingLease = await runBulkMappingWorkerOnce(mappingStore, {
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      maxChunks: 10,
      chunkSize: 250,
    });
    assert.equal(activeMappingLease.processedItems, 0, "a second mapping worker must not steal an active lease");

    await pool.query(
      "UPDATE bulk_publication_mapping_runs SET lease_expires_at=now()-interval '1 second' WHERE batch_id=$1::uuid",
      [created.batchId],
    );
    const resumedMapping = await runBulkMappingWorkerOnce(mappingStore, {
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      maxChunks: 100,
      chunkSize: 250,
    });
    // 2,500 rows were completed before the crash, so the 6,500 remaining rows include the abandoned 250-row claim.
    assert.equal(resumedMapping.processedItems, 6_500, "the abandoned 250-row claim is recovered without losing rows");
    assert.equal(resumedMapping.claimedChunks, 26, "all 6,500 remaining rows are resumed in bounded 250-row chunks");
    assert.equal(resumedMapping.blockedItems, 0);
    assert.equal(resumedMapping.status, "COMPLETED");

    const mappedCounts = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE readiness='NEEDS_REVIEW')::int AS needs_review,
              COUNT(*) FILTER (WHERE readiness='BLOCKED')::int AS blocked,
              COUNT(DISTINCT source_id)::int AS distinct_source_ids
       FROM bulk_publication_batch_item_mappings WHERE batch_id=$1::uuid`,
      [created.batchId],
    );
    assert.deepEqual(mappedCounts.rows[0], { total: 9_000, needs_review: 9_000, blocked: 0, distinct_source_ids: 9_000 });
    const mappingRun = await pool.query(
      "SELECT status,processed_items,blocked_items,next_sequence FROM bulk_publication_mapping_runs WHERE batch_id=$1::uuid",
      [created.batchId],
    );
    assert.deepEqual(mappingRun.rows[0], {
      status: "COMPLETED",
      processed_items: 9_000,
      blocked_items: 0,
      next_sequence: 9_001,
    }, "the durable mapping-run cursor and counters must reconcile to all 9,000 mapped rows");
    const provenance = await pool.query(
      `SELECT mapped_fields->>'sourceId' AS source_id,
              mapped_fields->>'address' AS address,
              mapped_fields->>'priceKopecks' AS price_kopecks,
              provenance->'address'->>'rawValue' AS raw_address,
              provenance->'address'->>'reviewStatus' AS review_status,
              snapshot_sha256
       FROM bulk_publication_batch_item_mappings
       WHERE batch_id=$1::uuid AND sequence_no=1`,
      [created.batchId],
    );
    assert.equal(provenance.rows[0]?.source_id, "property-00001");
    assert.equal(provenance.rows[0]?.address, "Street 1");
    assert.equal(provenance.rows[0]?.price_kopecks, "1000000000");
    assert.equal(provenance.rows[0]?.raw_address, "Street 1");
    assert.equal(provenance.rows[0]?.review_status, "UNVERIFIED_SOURCE_VALUE");
    assert.equal(String(provenance.rows[0]?.snapshot_sha256).trim(), snapshot.snapshotSha256);

    const repeatedMapping = await runBulkMappingWorkerOnce(mappingStore, {
      batchId: created.batchId,
      userId: "11111111-1111-4111-8111-111111111111",
      maxChunks: 100,
      chunkSize: 250,
    });
    assert.equal(repeatedMapping.processedItems, 0, "completed mapping runs must be idempotent");
    assert.equal(
      Number((await pool.query("SELECT COUNT(*)::int AS total FROM bulk_publication_batch_item_mappings WHERE batch_id=$1::uuid", [created.batchId])).rows[0]?.total),
      9_000,
      "mapping retries must not duplicate mapped rows",
    );
  } finally {
    await pool?.end();
    if (databaseCreated) {
      await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1", [database]);
      await admin.query('DROP DATABASE "' + database + '"');
    }
    await admin.end();
  }
});
