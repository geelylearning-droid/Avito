import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import pg from "pg";
import {
  buildBulkImportPlan,
  parseBulkCsv,
} from "../src/application/bulk-publication/csv-import.js";
import { fingerprintBulkHeaders, type BulkFieldMappingDefinition } from "../src/application/bulk-publication/field-mapping.js";
import { runBulkMappingApplicationWorkerOnce } from "../src/application/bulk-publication/mapping-application-worker.js";
import { PostgresBulkPublicationMappingApplicationStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-application-store.js";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresBulkPublicationMappingTemplateStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-template-store.js";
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
    await pool.query("CREATE TABLE content_studio_users (id uuid PRIMARY KEY, role text NOT NULL DEFAULT 'admin', is_active boolean NOT NULL DEFAULT true)");
    await pool.query("CREATE TABLE content_studio_property_grants (user_id uuid NOT NULL, property_id uuid NOT NULL, PRIMARY KEY(user_id,property_id))");
    await pool.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await pool.query("CREATE TABLE passport_documents (id uuid PRIMARY KEY)");
    await pool.query(`CREATE TABLE content_versions (
      id uuid PRIMARY KEY,
      property_id uuid NOT NULL REFERENCES properties(id),
      listing_id uuid,
      title text NOT NULL,
      description text NOT NULL,
      audience text,
      selling_points jsonb NOT NULL DEFAULT '[]'::jsonb,
      claims jsonb NOT NULL DEFAULT '[]'::jsonb,
      generator jsonb NOT NULL DEFAULT '{}'::jsonb,
      compliance_status text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query("CREATE TABLE knowledge_sources (id uuid PRIMARY KEY)");
    await pool.query("CREATE TABLE property_facts (id uuid PRIMARY KEY, property_id uuid NOT NULL, field_key text NOT NULL, normalized_value text NOT NULL)");
    await pool.query("INSERT INTO content_studio_users(id) VALUES ($1::uuid)", [
      "11111111-1111-4111-8111-111111111111",
    ]);
    const readFile = (await import("node:fs/promises")).readFile;
    await pool.query(await readFile("migrations/0067_content_generation_audit.sql", "utf8"));
    await pool.query(await readFile("migrations/0068_bulk_publication_batches.sql", "utf8"));
    await pool.query(await readFile("migrations/0069_bulk_publication_mapping_templates.sql", "utf8"));
    await pool.query(await readFile("migrations/0070_bulk_publication_mapping_application.sql", "utf8"));
    await pool.query(await readFile("migrations/0071_bulk_publication_preparation.sql", "utf8"));
    await pool.query(await readFile("migrations/0072_bulk_preparation_idempotency_fence.sql", "utf8"));
    await pool.query(`ALTER TABLE passport_documents
      ADD COLUMN property_id uuid,
      ADD COLUMN status text,
      ADD COLUMN reviewed_fields jsonb NOT NULL DEFAULT '{}'::jsonb`);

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

    const templateKey = randomUUID();
    const mappingDefinition: BulkFieldMappingDefinition = {
      templateId: templateKey,
      templateVersion: 1,
      sourceNamespace: "acceptance-9000",
      headerFingerprint: fingerprintBulkHeaders(parsed.headers),
      rules: [
        { targetField: "sourceId", sourceColumn: "source_id", transformation: { type: "trim" } },
        { targetField: "address", sourceColumn: "address", transformation: { type: "normalize_whitespace" } },
        { targetField: "priceKopecks", sourceColumn: "price", transformation: { type: "integer" } },
      ],
      requiredFields: ["sourceId", "address", "priceKopecks"],
    };
    const templateStore = new PostgresBulkPublicationMappingTemplateStore(createStoreDb(pool, metrics));
    await templateStore.createVersion({
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      templateKey,
      expectedLatestVersion: 0,
      name: "9,000-row acceptance mapping",
      sourceHeaders: parsed.headers,
      definition: mappingDefinition,
    });
    const snapshot = await templateStore.applyToBatch({
      ownerUserId: "11111111-1111-4111-8111-111111111111",
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      batchId: created.batchId,
      templateKey,
      version: 1,
    });
    assert.match(snapshot.snapshotSha256, /^[0-9a-f]{64}$/);
    const queuedMapping = await pool.query(
      "SELECT mapping_status,mapping_next_sequence FROM bulk_publication_batches WHERE id=$1::uuid",
      [created.batchId],
    );
    assert.deepEqual(queuedMapping.rows[0], { mapping_status: "QUEUED", mapping_next_sequence: 1 });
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
    const intakeCounts = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status='NEEDS_REVIEW')::int AS needs_review,
              COUNT(*) FILTER (WHERE status='PROCESSING')::int AS processing
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
      [created.batchId],
    );
    assert.deepEqual(intakeCounts.rows[0], { total: 9_000, needs_review: 9_000, processing: 0 });

    // Simulate two distinct imported source IDs collapsing to the same canonical ID after trimming/mapping.
    // The duplicate spans two 250-row chunks and must be reconciled across the complete batch.
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET value_payload=jsonb_set(value_payload,'{source_id}','"property-00001"'::jsonb)
       WHERE batch_id=$1::uuid AND sequence_no=251`,
      [created.batchId],
    );

    const mappingApplicationStore = new PostgresBulkPublicationMappingApplicationStore(createStoreDb(pool, metrics));
    const firstMappingRun = await runBulkMappingApplicationWorkerOnce(mappingApplicationStore, {
      maxChunks: 10,
      chunkSize: 250,
    });
    assert.deepEqual(firstMappingRun, {
      processedChunks: 10, processedItems: 2_500, completedBatches: 0, remainingWork: true,
    });
    const mappingProgress = await pool.query(
      "SELECT mapping_status,mapping_next_sequence FROM bulk_publication_batches WHERE id=$1::uuid",
      [created.batchId],
    );
    assert.deepEqual(mappingProgress.rows[0], { mapping_status: "RUNNING", mapping_next_sequence: 2_501 });

    // A new worker process resumes from the committed cursor; already mapped rows are not duplicated.
    const resumedMappingRun = await runBulkMappingApplicationWorkerOnce(
      new PostgresBulkPublicationMappingApplicationStore(createStoreDb(pool, metrics)),
      { maxChunks: 100, chunkSize: 250 },
    );
    assert.deepEqual(resumedMappingRun, {
      processedChunks: 26, processedItems: 6_500, completedBatches: 1, remainingWork: false,
    });
    const mappedCounts = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE mapping_status='APPLIED')::int AS applied,
              COUNT(*) FILTER (WHERE status='NEEDS_REVIEW')::int AS needs_review,
              COUNT(*) FILTER (WHERE mapped_payload ? 'sourceId' AND mapped_payload ? 'address'
                AND mapped_payload ? 'priceKopecks')::int AS canonical_complete
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
      [created.batchId],
    );
    assert.deepEqual(mappedCounts.rows[0], {
      total: 9_000, applied: 8_998, needs_review: 8_998, canonical_complete: 9_000,
    });
    const duplicateMappedIds = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM bulk_publication_batch_items
       WHERE batch_id=$1::uuid AND mapping_status='BLOCKED'
         AND mapping_issues @> '[{"code":"mapping_duplicate_source_id"}]'::jsonb`,
      [created.batchId],
    );
    assert.equal(duplicateMappedIds.rows[0]?.count, 2, "cross-chunk duplicate canonical IDs must block both rows");
    const oneMappedRow = await pool.query(
      `SELECT mapped_payload,field_provenance,mapping_snapshot_sha256,mapping_issues
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid ORDER BY sequence_no LIMIT 1`,
      [created.batchId],
    );
    assert.equal(oneMappedRow.rows[0]?.mapped_payload.sourceId, "property-00001");
    assert.equal(oneMappedRow.rows[0]?.field_provenance.sourceId.reviewStatus, "UNVERIFIED_SOURCE_VALUE");
    assert.equal(String(oneMappedRow.rows[0]?.mapping_snapshot_sha256).trim(), snapshot.snapshotSha256);
    assert.deepEqual(oneMappedRow.rows[0]?.mapping_issues, [{
      code: "mapping_duplicate_source_id",
      message: "Stable source ID repeats in this batch.",
      targetField: "sourceId",
    }]);
    const mappingFinal = await pool.query(
      "SELECT mapping_status,mapping_next_sequence FROM bulk_publication_batches WHERE id=$1::uuid",
      [created.batchId],
    );
    assert.deepEqual(mappingFinal.rows[0], { mapping_status: "COMPLETED", mapping_next_sequence: 9_001 });

    const finalCounts = await pool.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE status='NEEDS_REVIEW')::int AS needs_review,
              COUNT(*) FILTER (WHERE status='BLOCKED')::int AS blocked,
              COUNT(*) FILTER (WHERE status='PROCESSING')::int AS processing
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
      [created.batchId],
    );

    assert.deepEqual(finalCounts.rows[0], {
      total: 9_000, needs_review: 8_998, blocked: 2, processing: 0,
    });

    // B2f: real PostgreSQL persistence, leases, stale-worker fencing and resume
    // for a separate 100-object synthetic preparation batch.
    const preparationCsv = [
      "source_id,property_type,area",
      ...Array.from({ length: 100 }, (_, index) =>
        `prep-property-${String(index + 1).padStart(3, "0")},apartment,42`),
    ].join("\n");
    const preparationParsed = parseBulkCsv(preparationCsv);
    const preparationPlan = buildBulkImportPlan(preparationParsed, "source_id");
    const preparationBatch = await store.createBatch({
      createdByUserId: "11111111-1111-4111-8111-111111111111",
      idempotencyKey: "b2f-acceptance-100-object-preparation",
      sourceFileName: "preparation-100.csv",
      sourceFormat: "CSV",
      sourceSha256: createHash("sha256").update(preparationCsv, "utf8").digest("hex"),
      batchFingerprint: preparationPlan.batchFingerprint,
      sourceHeaders: preparationParsed.headers,
      items: preparationPlan.items,
      chunkSize: 25,
    });
    assert.equal(preparationBatch.totalItems, 100);
    const preparationTemplateKey=randomUUID();
    const preparationMappingDefinition:BulkFieldMappingDefinition={
      templateId:preparationTemplateKey,
      templateVersion:1,
      sourceNamespace:"acceptance-9000",
      headerFingerprint:fingerprintBulkHeaders(preparationParsed.headers),
      rules:[
        {targetField:"sourceId",sourceColumn:"source_id",transformation:{type:"trim"}},
        {targetField:"propertyType",sourceColumn:"property_type",transformation:{type:"trim"}},
        {targetField:"areaM2",sourceColumn:"area",transformation:{type:"integer"}},
      ],
      requiredFields:["sourceId","propertyType"],
    };
    await templateStore.createVersion({
      ownerUserId:"11111111-1111-4111-8111-111111111111",
      createdByUserId:"11111111-1111-4111-8111-111111111111",
      templateKey:preparationTemplateKey,
      expectedLatestVersion:0,
      name:"100-object preparation acceptance mapping",
      sourceHeaders:preparationParsed.headers,
      definition:preparationMappingDefinition,
    });
    const preparationSnapshot=await templateStore.applyToBatch({
      ownerUserId:"11111111-1111-4111-8111-111111111111",
      createdByUserId:"11111111-1111-4111-8111-111111111111",
      batchId:preparationBatch.batchId,
      templateKey:preparationTemplateKey,
      version:1,
    });
    assert.match(preparationSnapshot.snapshotSha256,/^[0-9a-f]{64}$/);
    await pool.query(
      `UPDATE bulk_publication_batches
       SET status='COMPLETED',mapping_status='COMPLETED'
       WHERE id=$1::uuid`,
      [preparationBatch.batchId],
    );
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET status='NEEDS_REVIEW',mapping_status='APPLIED',
           mapped_payload=jsonb_build_object('sourceId',source_id,'propertyType','apartment','areaM2',42),
           field_provenance=jsonb_build_object('areaM2',jsonb_build_object(
             'sourceColumn','area','rawValue','42','reviewStatus','UNVERIFIED_SOURCE_VALUE')),
           mapping_snapshot_sha256=$2
       WHERE batch_id=$1::uuid`,
      [preparationBatch.batchId,preparationSnapshot.snapshotSha256],
    );
    const preparationStore = new PostgresBulkPublicationPreparationStore(createStoreDb(pool, metrics));
    assert.equal(await preparationStore.queuePreparation(
      preparationBatch.batchId,"11111111-1111-4111-8111-111111111111",
    ),true);
    const prePauseClaim = await preparationStore.claimNextChunk({
      batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
      chunkSize:25,leaseSeconds:30,
    });
    assert.equal(prePauseClaim?.items.length,25);
    assert.ok(prePauseClaim);
    const activePreparationClaim = await preparationStore.claimNextChunk({
      batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
      chunkSize:25,leaseSeconds:30,
    });
    assert.equal(activePreparationClaim,undefined,"a second worker must not steal a live preparation lease");
    assert.equal(await preparationStore.pausePreparation(
      preparationBatch.batchId,"11111111-1111-4111-8111-111111111111",
    ),true,"employee pause must invalidate the active preparation lease");
    await assert.rejects(
      preparationStore.renewLease({
        batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
        leaseToken:prePauseClaim.leaseToken,itemIds:prePauseClaim.items.map(item=>item.id),leaseSeconds:30,
      }),
      /lease/i,
      "a paused worker cannot renew its invalidated lease",
    );
    const pausedState=await pool.query(
      "SELECT preparation_status,preparation_lease_token FROM bulk_publication_batches WHERE id=$1::uuid",
      [preparationBatch.batchId],
    );
    assert.equal(pausedState.rows[0]?.preparation_status,"PAUSED");
    assert.equal(pausedState.rows[0]?.preparation_lease_token,null);
    assert.equal(await preparationStore.queuePreparation(
      preparationBatch.batchId,"11111111-1111-4111-8111-111111111111",
    ),true,"paused preparation can resume from pending rows");
    const abandonedPreparationClaim = await preparationStore.claimNextChunk({
      batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
      chunkSize:25,leaseSeconds:30,
    });
    assert.equal(abandonedPreparationClaim?.items.length,25);
    assert.ok(abandonedPreparationClaim);
    await pool.query(
      `UPDATE bulk_publication_batches
       SET preparation_lease_expires_at=now()-interval '1 second'
       WHERE id=$1::uuid`,
      [preparationBatch.batchId],
    );
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET preparation_lease_expires_at=now()-interval '1 second'
       WHERE batch_id=$1::uuid AND preparation_claim_token=$2::uuid
         AND preparation_status='PROCESSING'`,
      [preparationBatch.batchId,abandonedPreparationClaim.leaseToken],
    );
    const resumedPreparationClaim = await preparationStore.claimNextChunk({
      batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
      chunkSize:25,leaseSeconds:30,
    });
    assert.ok(resumedPreparationClaim);
    assert.equal(resumedPreparationClaim.items.length,25);
    assert.equal(resumedPreparationClaim.items[0]?.attempts,3,"initial claim, pause/resume claim and expired-lease recovery are each recorded");
    const staleResults = resumedPreparationClaim.items.map((item,index)=>({
      itemId:item.id,status:index===0?"BLOCKED" as const:"GENERATED_NEEDS_REVIEW" as const,
    }));
    await assert.rejects(
      () => preparationStore.completeChunk({
        batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
        leaseToken:abandonedPreparationClaim.leaseToken,results:staleResults,
      }),
      /stale|expired|not owned/i,
      "a stale worker cannot complete a chunk after lease recovery",
    );
    const firstPreparationResults = resumedPreparationClaim.items.map((item,index)=>({
      itemId:item.id,
      status:index===0?"BLOCKED" as const:index===1?"FAILED" as const:"GENERATED_NEEDS_REVIEW" as const,
      errorCode:index===0?"PASSPORT_REVIEW_REQUIRED":index===1?"DRAFT_GENERATION_FAILED":undefined,
      issues:index<2?[{code:index===0?"passport_review_required":"draft_generation_failed",message:"Synthetic acceptance failure."}]:[],
      result:index<2?{}:{reviewRequired:true,unverified:true},
    }));
    const firstPreparationCompletion = await preparationStore.completeChunk({
      batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
      leaseToken:resumedPreparationClaim.leaseToken,results:firstPreparationResults,
    });
    assert.equal(firstPreparationCompletion.status,"QUEUED");
    assert.equal(firstPreparationCompletion.nextSequence,26);
    for(let chunkIndex=0;chunkIndex<3;chunkIndex+=1){
      const claim=await preparationStore.claimNextChunk({
        batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
        chunkSize:25,leaseSeconds:30,
      });
      assert.ok(claim);
      assert.equal(claim.items.length,25);
      const completion=await preparationStore.completeChunk({
        batchId:preparationBatch.batchId,userId:"11111111-1111-4111-8111-111111111111",
        leaseToken:claim.leaseToken,
        results:claim.items.map(item=>({
          itemId:item.id,status:"GENERATED_NEEDS_REVIEW" as const,
          result:{reviewRequired:true,unverified:true},
        })),
      });
      if(chunkIndex===2)assert.equal(completion.status,"COMPLETED");
    }
    const preparationProgress=await preparationStore.getProgress(
      preparationBatch.batchId,"11111111-1111-4111-8111-111111111111",
    );
    assert.equal(preparationProgress?.status,"COMPLETED");
    assert.equal(preparationProgress?.totalItems,100);
    assert.equal(preparationProgress?.nextSequence,101);
    assert.deepEqual(preparationProgress?.counts,{
      GENERATED_NEEDS_REVIEW:98,BLOCKED:1,FAILED:1,
    });
    const preparationEvents=await pool.query(
      `SELECT event_type,COUNT(*)::int AS count
       FROM bulk_publication_batch_events WHERE batch_id=$1::uuid
       GROUP BY event_type`,
      [preparationBatch.batchId],
    );
    const preparationEventCounts=Object.fromEntries(
      preparationEvents.rows.map(row=>[String(row.event_type),Number(row.count)]),
    );
    assert.equal(preparationEventCounts.BATCH_PREPARATION_QUEUED,1);
    assert.equal(preparationEventCounts.BATCH_PREPARATION_RESUMED_AFTER_AUTHORIZATION,1);
    assert.equal(preparationEventCounts.BATCH_PREPARATION_CHUNK_CLAIMED,6);
    assert.equal(preparationEventCounts.BATCH_PREPARATION_COMPLETED,1);
    assert.equal(preparationEventCounts.BULK_OBJECT_PREPARATION_COMPLETED,100);
    assert.equal(preparationEventCounts.BULK_OBJECT_PREPARATION_CHUNK_COMPLETED,4);
    assert.equal((await preparationStore.listRunnableBatches()).length,0,
      "a completed preparation batch must not be reprocessed");

    // Exercise two real PostgreSQL sessions that overlap identity binding and heartbeat renewal.
    const reviewerId="11111111-1111-4111-8111-111111111111";
    const propertyId=randomUUID();
    const passportId=randomUUID();
    const leaseToken=randomUUID();
    await pool.query("UPDATE content_studio_users SET role='reviewer' WHERE id=$1::uuid",[reviewerId]);
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)",[propertyId]);
    await pool.query(
      "INSERT INTO passport_documents(id,property_id,status,reviewed_fields) VALUES ($1::uuid,$2::uuid,'REVIEWED','{}'::jsonb)",
      [passportId,propertyId],
    );
    await pool.query(
      "UPDATE passport_documents SET reviewed_fields=$2::jsonb WHERE id=$1::uuid",
      [passportId,JSON.stringify({rooms:"2"})],
    );
    await pool.query("INSERT INTO content_studio_property_grants(user_id,property_id) VALUES ($1::uuid,$2::uuid)",[reviewerId,propertyId]);
    const snapshotRow=await pool.query(
      "SELECT snapshot_sha256 FROM bulk_publication_batch_mapping_snapshots WHERE batch_id=$1::uuid",
      [preparationBatch.batchId],
    );
    assert.ok(snapshotRow.rows[0]?.snapshot_sha256,"concurrency fixture requires the immutable mapping snapshot");
    const firstItem=await pool.query(
      "SELECT id::text,source_id FROM bulk_publication_batch_items WHERE batch_id=$1::uuid ORDER BY sequence_no LIMIT 1",
      [preparationBatch.batchId],
    );
    assert.ok(firstItem.rows[0]?.id);
    const concurrencyItemId=String(firstItem.rows[0].id);
    const concurrencySourceId=String(firstItem.rows[0].source_id);
    await pool.query(
      `UPDATE bulk_publication_batches
       SET preparation_status='RUNNING',preparation_lease_token=$2::uuid,
           preparation_lease_expires_at=clock_timestamp()+interval '60 seconds'
       WHERE id=$1::uuid`,
      [preparationBatch.batchId,leaseToken],
    );
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET preparation_status='PROCESSING',preparation_claim_token=$2::uuid,
           preparation_lease_expires_at=clock_timestamp()+interval '60 seconds',
           preparation_property_id=NULL,preparation_passport_id=NULL,
           mapping_snapshot_sha256=$3
       WHERE id=$1::uuid`,
      [concurrencyItemId,leaseToken,String(snapshotRow.rows[0].snapshot_sha256)],
    );
    const baseConcurrencyDb=createStoreDb(pool,metrics);
    let begunTransactions=0;
    let releaseBothTransactions!:()=>void;
    const bothTransactionsBegun=new Promise<void>(resolve=>{releaseBothTransactions=resolve;});
    const synchronizedDb:BulkBatchDb={
      query:(sql,params=[])=>baseConcurrencyDb.query(sql,params),
      async connect(){
        const client=await baseConcurrencyDb.connect();
        return {
          async query(sql:string,params:unknown[]=[]):Promise<BulkBatchQueryResult>{
            const result=await client.query(sql,params);
            if(sql==="BEGIN"){
              begunTransactions+=1;
              if(begunTransactions===2)releaseBothTransactions();
              await bothTransactionsBegun;
            }
            return result;
          },
          release(){client.release();},
        };
      },
    };
    const concurrentPreparationStore=new PostgresBulkPublicationPreparationStore(synchronizedDb);
    const bindPromise=concurrentPreparationStore.bindResolvedIdentity(
      {batchId:preparationBatch.batchId,itemId:concurrencyItemId,userId:reviewerId,batchLeaseToken:leaseToken,itemClaimToken:leaseToken},
      {propertyId,passportId},
      {sourceNamespace:"acceptance-9000",sourceId:concurrencySourceId},
    );
    const heartbeatPromise=concurrentPreparationStore.renewLease({
      batchId:preparationBatch.batchId,userId:reviewerId,leaseToken,itemIds:[concurrencyItemId],leaseSeconds:60,
    });
    let concurrencyTimeout:ReturnType<typeof setTimeout>|undefined;
    try {
      await Promise.race([
        Promise.all([bindPromise,heartbeatPromise]),
        new Promise<never>((_,reject)=>{
          concurrencyTimeout=setTimeout(()=>reject(new Error("PostgreSQL identity-bind/heartbeat lock-order race timed out")),10_000);
        }),
      ]);
    } finally {
      if(concurrencyTimeout)clearTimeout(concurrencyTimeout);
    }
    const bound=await pool.query(
      "SELECT preparation_property_id::text,preparation_passport_id::text FROM bulk_publication_batch_items WHERE id=$1::uuid",
      [concurrencyItemId],
    );
    assert.deepEqual(bound.rows[0],{preparation_property_id:propertyId,preparation_passport_id:passportId});

    // Revocation wins if it deletes the grant before final save acquires FOR SHARE.
    const makeSaveInput=(versionId:string,itemId=concurrencyItemId,contextLeaseToken=leaseToken)=>{
      const saveContext={
        batchId:preparationBatch.batchId,itemId,userId:reviewerId,
        batchLeaseToken:contextLeaseToken,itemClaimToken:contextLeaseToken,
      };
      const now=new Date().toISOString();
      const property={id:propertyId,propertyType:"apartment",status:"UNKNOWN",features:[],advantages:[],
        disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},
        createdAt:now,updatedAt:now} as any;
      const version={id:versionId,propertyId,title:"Проверенный заголовок",description:"Описание для теста",
        sellingPoints:[],claims:[],generator:{},complianceStatus:"PENDING",createdAt:now} as any;
      const resultPayload={model:"test",generatedAt:now,propertyId,saved:true,variants:[{id:versionId}]} as any;
      return {property,version,audit:{
        generatedByUserId:reviewerId,passportId,model:"test",inputSha256:"b".repeat(64),
        generatedVersionIds:[versionId],idempotencyKey:"bulk-preparation:"+preparationBatch.batchId+":"+itemId,
        resultPayload,reviewedPassportFields:{rooms:"2"},verifiedFacts:[],strictExistingProperty:true,
        bulkPreparation:saveContext,
      }};
    };
    const createSaveDb=(grantHook:(client:any,sql:string,params:unknown[])=>Promise<any>)=>({
      query:(sql:string,params:unknown[]=[])=>(pool!.query(sql,params) as any),
      async connect(){
        const client=await pool!.connect();
        return {
          async query(sql:string,params:unknown[]=[]){
            if(sql==="BEGIN"){
              const result=await client.query(sql,params);
              await client.query("SET LOCAL lock_timeout='5s'");
              return result;
            }
            if(sql.includes("FROM content_studio_property_grants")&&sql.includes("FOR SHARE")){
              return grantHook(client,sql,params);
            }
            return client.query(sql,params);
          },
          release(){client.release();},
        };
      },
    });
    const revokedVersionId=randomUUID();
    const revokedInput=makeSaveInput(revokedVersionId);
    let grantQueryStartedResolve!:()=>void;
    const grantQueryStarted=new Promise<void>(resolve=>{grantQueryStartedResolve=resolve;});
    const revokeFirstStore=new PostgresContentStudioStore(createSaveDb(async(client)=>{
      grantQueryStartedResolve();
      return client.query(
        "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
        [reviewerId,propertyId],
      );
    }) as any);
    const revokeFirstClient=await pool!.connect();
    try{
      await revokeFirstClient.query("BEGIN");
      await revokeFirstClient.query("SET LOCAL lock_timeout='5s'");
      await revokeFirstClient.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid",
        [reviewerId,propertyId],
      );
      const deniedSave=revokeFirstStore.saveDraft(
        revokedInput.property,[revokedInput.version],{},revokedInput.audit,
      );
      await grantQueryStarted;
      await revokeFirstClient.query("COMMIT");
      await assert.rejects(deniedSave,error=>(error as Error).name==="BulkPreparationAuthorizationError");
    }finally{
      await revokeFirstClient.query("ROLLBACK").catch(()=>undefined);
      revokeFirstClient.release();
    }
    const deniedWrites=await pool.query(
      "SELECT (SELECT COUNT(*)::int FROM content_versions WHERE id=$1::uuid) AS versions,(SELECT COUNT(*)::int FROM content_generation_audit WHERE idempotency_key=$2) AS audits",
      [revokedVersionId,revokedInput.audit.idempotencyKey],
    );
    assert.deepEqual(deniedWrites.rows[0],{versions:0,audits:0});

    // If final save locks the grant first, a concurrent revoke waits until the save commits.
    await pool.query(
      "INSERT INTO content_studio_property_grants(user_id,property_id) VALUES($1::uuid,$2::uuid) ON CONFLICT DO NOTHING",
      [reviewerId,propertyId],
    );
    const savedVersionId=randomUUID();
    const savedInput=makeSaveInput(savedVersionId);
    let grantLockedResolve!:()=>void;
    const grantLocked=new Promise<void>(resolve=>{grantLockedResolve=resolve;});
    let releaseSaveResolve!:()=>void;
    const releaseSave=new Promise<void>(resolve=>{releaseSaveResolve=resolve;});
    const saveFirstStore=new PostgresContentStudioStore(createSaveDb(async(client,sql,params)=>{
      const result=await client.query(sql,params);
      grantLockedResolve();
      await releaseSave;
      return result;
    }) as any);
    const authorizedSave=saveFirstStore.saveDraft(
      savedInput.property,[savedInput.version],{},savedInput.audit,
    );
    await grantLocked;
    let revokeStartedResolve!:()=>void;
    const revokeStarted=new Promise<void>(resolve=>{revokeStartedResolve=resolve;});
    const revokeAfterSave=(async()=>{
      const client=await pool!.connect();
      try{
        await client.query("BEGIN");
        await client.query("SET LOCAL lock_timeout='5s'");
        revokeStartedResolve();
        const deleted=await client.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid RETURNING user_id",
          [reviewerId,propertyId],
        );
        await client.query("COMMIT");
        return deleted.rowCount??deleted.rows.length;
      }catch(error){await client.query("ROLLBACK").catch(()=>undefined);throw error;}
      finally{client.release();}
    })();
    await revokeStarted;
    releaseSaveResolve();
    assert.equal(await authorizedSave,true);
    assert.equal(await revokeAfterSave,1);
    const allowedWrites=await pool.query(
      "SELECT (SELECT COUNT(*)::int FROM content_versions WHERE id=$1::uuid) AS versions,(SELECT COUNT(*)::int FROM content_generation_audit WHERE idempotency_key=$2) AS audits",
      [savedVersionId,savedInput.audit.idempotencyKey],
    );
    assert.deepEqual(allowedWrites.rows[0],{versions:1,audits:1});
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET preparation_status='GENERATED_NEEDS_REVIEW',preparation_claim_token=NULL,
           preparation_lease_expires_at=NULL
       WHERE id=$1::uuid`,
      [concurrencyItemId],
    );

    // A worker that returns after another worker reclaims its expired lease must not persist.
    await pool.query(
      "INSERT INTO content_studio_property_grants(user_id,property_id) VALUES($1::uuid,$2::uuid) ON CONFLICT DO NOTHING",
      [reviewerId,propertyId],
    );
    const secondItemResult=await pool.query(
      "SELECT id::text FROM bulk_publication_batch_items WHERE batch_id=$1::uuid AND sequence_no=2",
      [preparationBatch.batchId],
    );
    assert.ok(secondItemResult.rows[0]?.id);
    const staleItemId=String(secondItemResult.rows[0].id);
    const staleLeaseToken=randomUUID();
    await pool.query(
      `UPDATE bulk_publication_batches
       SET preparation_status='RUNNING',preparation_next_sequence=2,
           preparation_lease_token=$2::uuid,
           preparation_lease_expires_at=clock_timestamp()+interval '60 seconds'
       WHERE id=$1::uuid`,
      [preparationBatch.batchId,staleLeaseToken],
    );
    await pool.query(
      `UPDATE bulk_publication_batch_items
       SET preparation_status='PROCESSING',preparation_claim_token=$2::uuid,
           preparation_lease_expires_at=clock_timestamp()+interval '60 seconds',
           preparation_property_id=$3::uuid,preparation_passport_id=$4::uuid
       WHERE id=$1::uuid`,
      [staleItemId,staleLeaseToken,propertyId,passportId],
    );
    const staleVersionId=randomUUID();
    const staleInput=makeSaveInput(staleVersionId,staleItemId,staleLeaseToken);
    let staleLeaseCheckStartedResolve!:()=>void;
    const staleLeaseCheckStarted=new Promise<void>(resolve=>{staleLeaseCheckStartedResolve=resolve;});
    let releaseStaleSaveResolve!:()=>void;
    const releaseStaleSave=new Promise<void>(resolve=>{releaseStaleSaveResolve=resolve;});
    const staleSaveStore=new PostgresContentStudioStore({
      query:(sql:string,params:unknown[]=[])=>(pool!.query(sql,params) as any),
      async connect(){
        const client=await pool!.connect();
        return {
          async query(sql:string,params:unknown[]=[]){
            if(sql==="BEGIN"){const result=await client.query(sql,params);await client.query("SET LOCAL lock_timeout='5s'");return result;}
            if(sql.includes("FROM bulk_publication_batches")&&sql.includes("FOR UPDATE")){
              staleLeaseCheckStartedResolve();
              await releaseStaleSave;
            }
            return client.query(sql,params);
          },
          release(){client.release();},
        };
      },
    } as any);
    const lateSave=staleSaveStore.saveDraft(
      staleInput.property,[staleInput.version],{},staleInput.audit,
    );
    try{
      await staleLeaseCheckStarted;
      await pool.query(
        "UPDATE bulk_publication_batches SET preparation_lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1::uuid",
        [preparationBatch.batchId],
      );
      await pool.query(
        "UPDATE bulk_publication_batch_items SET preparation_lease_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1::uuid",
        [staleItemId],
      );
      const reclaimed=await preparationStore.claimNextChunk({
        batchId:preparationBatch.batchId,userId:reviewerId,chunkSize:1,leaseSeconds:30,
      });
      assert.ok(reclaimed);
      assert.equal(reclaimed.items[0]?.id,staleItemId);
      assert.notEqual(reclaimed.leaseToken,staleLeaseToken);
    }finally{
      releaseStaleSaveResolve();
    }
    await assert.rejects(lateSave,error=>(error as Error).name==="BulkPreparationLeaseLostError");
    const staleWrites=await pool.query(
      "SELECT (SELECT COUNT(*)::int FROM content_versions WHERE id=$1::uuid) AS versions,(SELECT COUNT(*)::int FROM content_generation_audit WHERE idempotency_key=$2) AS audits",
      [staleVersionId,staleInput.audit.idempotencyKey],
    );
    assert.deepEqual(staleWrites.rows[0],{versions:0,audits:0});
  } finally {
    await pool?.end();
    if (databaseCreated) {
      await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1", [database]);
      await admin.query('DROP DATABASE "' + database + '"');
    }
    await admin.end();
  }
});
