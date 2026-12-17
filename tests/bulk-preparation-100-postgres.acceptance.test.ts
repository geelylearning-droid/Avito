import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import pg from "pg";
import { buildBulkImportPlan, parseBulkCsv } from "../src/application/bulk-publication/csv-import.js";
import { runBulkIntakeWorkerOnce } from "../src/application/bulk-publication/intake-worker.js";
import { runBulkMappingApplicationWorkerOnce } from "../src/application/bulk-publication/mapping-application-worker.js";
import { createReviewedDraftBatchItemProcessor, runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import { NotionInventoryExportIdentityResolver } from "../src/application/bulk-publication/notion-inventory-export-identity-resolver.js";
import { PostgresBulkPublicationBatchStore, type BulkBatchClient, type BulkBatchDb, type BulkBatchQueryResult } from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";
import { PostgresBulkPublicationMappingApplicationStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-application-store.js";
import { PostgresBulkPublicationMappingTemplateStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-template-store.js";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();
const USER_ID = "11111111-1111-4111-8111-111111111111";
const fixtureDirectory = new URL("./fixtures/bulk-preparation-100/", import.meta.url);

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = "/" + database;
  return url.toString();
}
async function fixtureFile(name: string): Promise<string> {
  return readFile(new URL(name, fixtureDirectory), "utf8");
}
function createStoreDb(pool: pg.Pool): BulkBatchDb {
  const wrap = (client: pg.PoolClient): BulkBatchClient => ({
    async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
      const result = await client.query(sql, params as any[]);
      return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount ?? 0 };
    },
    release() { client.release(); },
  });
  return {
    async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
      const result = await pool.query(sql, params as any[]);
      return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount ?? 0 };
    },
    async connect(): Promise<BulkBatchClient> {
      return wrap(await pool.connect());
    },
  };
}

async function runBaselinePass(pass: number): Promise<void> {
  assert.ok(baseUrl);
  const parsedBase = new URL(baseUrl);
  const baseDatabase = decodeURIComponent(parsedBase.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsedBase.hostname), "Acceptance is restricted to localhost PostgreSQL");

  const database = "bulk_fixture_" + randomUUID().replace(/-/g, "");
  const admin = new pg.Pool({ connectionString: databaseUrl(baseUrl, "postgres"), max: 1 });
  let pool: pg.Pool | undefined;
  let databaseCreated = false;
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    databaseCreated = true;
    pool = new pg.Pool({ connectionString: databaseUrl(baseUrl, database), max: 6 });

    await pool.query("CREATE TABLE content_studio_users (id uuid PRIMARY KEY, role text NOT NULL DEFAULT 'admin', is_active boolean NOT NULL DEFAULT true)");
    await pool.query("CREATE TABLE content_studio_property_grants (user_id uuid NOT NULL, property_id uuid NOT NULL, PRIMARY KEY(user_id,property_id))");
    await pool.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await pool.query("CREATE TABLE passport_documents (id uuid PRIMARY KEY, property_id uuid NOT NULL, status text NOT NULL, reviewed_fields jsonb NOT NULL DEFAULT '{}'::jsonb)");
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
    await pool.query("CREATE TABLE knowledge_sources (id uuid PRIMARY KEY, access_review_status text)");
    await pool.query(`CREATE TABLE property_facts (
      id uuid PRIMARY KEY, property_id uuid NOT NULL, scope text NOT NULL, field_key text NOT NULL,
      value jsonb NOT NULL, normalized_value text NOT NULL, status text NOT NULL,
      verified_at timestamptz, valid_until timestamptz
    )`);
    await pool.query(`CREATE TABLE property_fact_evidence (
      id uuid PRIMARY KEY, fact_id uuid NOT NULL, source_id uuid, source_record_id uuid,
      source_url text, excerpt text, observed_at timestamptz NOT NULL, evidence_role text NOT NULL
    )`);
    await pool.query(`CREATE TABLE property_fact_reviews (
      id uuid PRIMARY KEY, fact_id uuid NOT NULL, reviewer_id text NOT NULL, decision text NOT NULL,
      resulting_status text NOT NULL, review_note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      reviewer_user_id uuid
    )`);
    await pool.query(`CREATE TABLE passport_document_reviews (
      id uuid PRIMARY KEY, passport_id uuid NOT NULL, property_id uuid NOT NULL, reviewer_user_id uuid NOT NULL,
      decision text NOT NULL, reviewed_fields jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await pool.query("INSERT INTO content_studio_users(id,role,is_active) VALUES ($1::uuid,'admin',true)", [USER_ID]);

    for (const migration of [
      "0011_listing_media.sql",
      "0055_listing_media_storage.sql",
      "0056_listing_media_cover.sql",
      "0067_content_generation_audit.sql",
      "0068_bulk_publication_batches.sql",
      "0069_bulk_publication_mapping_templates.sql",
      "0070_bulk_publication_mapping_application.sql",
      "0071_bulk_publication_preparation.sql",
      "0072_bulk_preparation_idempotency_fence.sql",
    ]) {
      await pool.query(await readFile("migrations/" + migration, "utf8"));
    }

    const csv = await fixtureFile("fixture.csv");
    const parsed = parseBulkCsv(csv);
    const outcomes = JSON.parse(await fixtureFile("expected-outcomes.json")) as {
      rows: Array<{ test_case_id: string; expected_case_group: string; expected_final_disposition: string; expected_persisted_versions: number }>;
    };
    const baselineIds = new Set(outcomes.rows.filter((row) => row.expected_case_group === "baseline").map((row) => row.test_case_id));
    assert.equal(baselineIds.size, 60);
    const baselineRows = parsed.rows.filter((row) => typeof row.values.test_case_id === "string" && baselineIds.has(row.values.test_case_id));
    assert.equal(baselineRows.length, 60);
    const baselineParsed = { ...parsed, rows: baselineRows };
    const plan = buildBulkImportPlan(baselineParsed, "source_record_id");
    assert.equal(plan.items.length, 60);
    assert.equal(plan.counts.CREATE, 60);
    assert.equal(plan.counts.CONFLICT, 0);

    const db = createStoreDb(pool);
    const batchStore = new PostgresBulkPublicationBatchStore(db);
    const created = await batchStore.createBatch({
      createdByUserId: USER_ID,
      idempotencyKey: "fixture-baseline-60-pass-" + pass,
      sourceFileName: "bulk-preparation-100-baseline.csv",
      sourceFormat: "CSV",
      sourceSha256: createHash("sha256").update(csv, "utf8").digest("hex"),
      batchFingerprint: plan.batchFingerprint,
      sourceHeaders: parsed.headers,
      items: plan.items,
      chunkSize: 25,
    });
    assert.equal(created.created, true);
    assert.equal(created.totalItems, 60);

    // Attach the immutable mapping snapshot while the batch is still IMPORTED.
    // Queueing intake changes the batch status, after which snapshot application is forbidden.
    const definition = JSON.parse(await fixtureFile("mapping-template.json"));
    const templateStore = new PostgresBulkPublicationMappingTemplateStore(db);
    await templateStore.createVersion({
      ownerUserId: USER_ID,
      createdByUserId: USER_ID,
      templateKey: definition.templateId,
      expectedLatestVersion: 0,
      name: "Synthetic Notion inventory acceptance fixture",
      sourceHeaders: parsed.headers,
      definition,
    });
    await templateStore.applyToBatch({
      ownerUserId: USER_ID,
      createdByUserId: USER_ID,
      batchId: created.batchId,
      templateKey: definition.templateId,
      version: 1,
    });

    assert.equal(await batchStore.queueBatch(created.batchId, USER_ID), true);
    await runBulkIntakeWorkerOnce(batchStore, { batchLimit: 10, maxChunks: 10, chunkSize: 25 });
    const mappingStore = new PostgresBulkPublicationMappingApplicationStore(db);
    const mappingResult = await runBulkMappingApplicationWorkerOnce(mappingStore, { maxChunks: 10, chunkSize: 25 });
    assert.equal(mappingResult.remainingWork, false);

    const now = new Date();
    for (const row of baselineRows) {
      const propertyId = row.values.verified_property_id;
      const passportId = row.values.verified_passport_id;
      const area = row.values.area_total_m2;
      const canonicalArea = String(Number(area));
      assert.ok(Number.isFinite(Number(area)), "Fixture area must be a valid number.");
      // Passport review stores normalized values, matching the decimal mapping output.
      const reviewedFields = JSON.stringify({ area: canonicalArea });
      const factId = randomUUID();
      await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [propertyId]);
      await pool.query(
        "INSERT INTO passport_documents(id,property_id,status,reviewed_fields) VALUES ($1::uuid,$2::uuid,'REVIEWED',$3::jsonb)",
        [passportId, propertyId, reviewedFields],
      );
      await pool.query(
        "INSERT INTO passport_document_reviews(id,passport_id,property_id,reviewer_user_id,decision,reviewed_fields) VALUES ($1::uuid,$2::uuid,$3::uuid,$4::uuid,'CONFIRM_EXTRACTED_FIELDS',$5::jsonb)",
        [randomUUID(), passportId, propertyId, USER_ID, reviewedFields],
      );
      await pool.query(
        "INSERT INTO content_studio_property_grants(user_id,property_id) VALUES ($1::uuid,$2::uuid)",
        [USER_ID, propertyId],
      );
      await pool.query(
        `INSERT INTO property_facts(id,property_id,scope,field_key,value,normalized_value,status,verified_at)
         VALUES ($1::uuid,$2::uuid,'unit','area',$3::jsonb,$4,'confirmed',$5::timestamptz)`,
        [factId, propertyId, JSON.stringify(canonicalArea), canonicalArea, now.toISOString()],
      );
      await pool.query(
        `INSERT INTO property_fact_evidence(id,fact_id,source_url,excerpt,observed_at,evidence_role)
         VALUES ($1::uuid,$2::uuid,$3,$4,$5::timestamptz,'supports')`,
        [randomUUID(), factId, "passport-document:" + passportId, "Synthetic reviewed area field", now.toISOString()],
      );
      await pool.query(
        `INSERT INTO property_fact_reviews(id,fact_id,reviewer_id,decision,resulting_status,review_note,reviewer_user_id)
         VALUES ($1::uuid,$2::uuid,'synthetic-operator-01','confirm','confirmed','Synthetic acceptance fixture review',$3::uuid)`,
        [randomUUID(), factId, USER_ID],
      );
    }

    const preparationStore = new PostgresBulkPublicationPreparationStore(db);
    assert.equal(await preparationStore.queuePreparation(created.batchId, USER_ID), true);
    let modelCalls = 0;
    const contentStore = new PostgresContentStudioStore(pool);
    const processor = createReviewedDraftBatchItemProcessor({
      db: pool,
      contentStore,
      modelFactory: () => ({
        generate: async (input) => {
          modelCalls += 1;
          const area = String(input.allowedFacts.areaM2);
          const title = "Квартира " + area + " м²";
          const description = "Площадь квартиры — " + area + " м². Остальные характеристики объекта необходимо сверить с паспортом перед публикацией. Черновик подготовлен для проверки сотрудником.";
          return input.requiredAngles.map((angle) => ({
            angle,
            title,
            description,
            usedFactKeys: ["areaM2"],
          }));
        },
      }),
      apiKeyConfigured: true,
      modelName: "fixture-deterministic",
      identityResolver: new NotionInventoryExportIdentityResolver(),
      identityBinder: {
        bind: (context, identity, sourceIdentity) => preparationStore.bindResolvedIdentity(context, identity, sourceIdentity),
      },
    });
    const workerResult = await runBulkPreparationWorkerOnce(preparationStore, processor, {
      batchLimit: 10,
      maxChunks: 100,
      chunkSize: 5,
      leaseSeconds: 300,
    });
    assert.equal(workerResult.remainingWork, false);

    const itemCounts = await pool.query(
      `SELECT preparation_status,COUNT(*)::int AS count
       FROM bulk_publication_batch_items WHERE batch_id=$1::uuid
       GROUP BY preparation_status ORDER BY preparation_status`,
      [created.batchId],
    );
    const issueCounts = await pool.query(
      `SELECT issue->>'code' AS code,issue->>'message' AS message,COUNT(*)::int AS count
       FROM bulk_publication_batch_items item
       CROSS JOIN LATERAL jsonb_array_elements(item.preparation_issues) issue
       WHERE item.batch_id=$1::uuid
       GROUP BY issue->>'code',issue->>'message' ORDER BY issue->>'code'`,
      [created.batchId],
    );
    const blockedSample = await pool.query(
      `SELECT preparation_status,source_id,mapped_payload->>'areaM2' AS mapped_area,
              preparation_property_id::text,preparation_passport_id::text,
              preparation_issues
       FROM bulk_publication_batch_items
       WHERE batch_id=$1::uuid AND preparation_status IN ('BLOCKED','FAILED')
       ORDER BY sequence_no LIMIT 5`,
      [created.batchId],
    );
    assert.equal(modelCalls, 60, JSON.stringify({
      workerResult,
      itemCounts: itemCounts.rows,
      issueCounts: issueCounts.rows,
      blockedSample: blockedSample.rows,
    }));
    assert.deepEqual(
      itemCounts.rows,
      [{ preparation_status: "GENERATED_NEEDS_REVIEW", count: 60 }],
      JSON.stringify({ workerResult, itemCounts: itemCounts.rows, issueCounts: issueCounts.rows, diagnosticSample: blockedSample.rows }),
    );
    const versionCount = await pool.query("SELECT COUNT(*)::int AS count FROM content_versions");
    const auditCount = await pool.query("SELECT COUNT(*)::int AS count FROM content_generation_audit");
    assert.equal(versionCount.rows[0]?.count, 180);
    assert.equal(auditCount.rows[0]?.count, 60);

    const batchStatus = await pool.query(
      "SELECT preparation_status FROM bulk_publication_batches WHERE id=$1::uuid",
      [created.batchId],
    );
    assert.equal(batchStatus.rows[0]?.preparation_status, "COMPLETED");
    assert.equal(outcomes.rows.filter((row) => baselineIds.has(row.test_case_id) && row.expected_final_disposition === "GENERATED_NEEDS_REVIEW" && row.expected_persisted_versions === 3).length, 60);
  } finally {
    if (pool) await pool.end();
    if (databaseCreated) await admin.query('DROP DATABASE "' + database + '"');
    await admin.end();
  }
}

test("B1g: executes the 60 baseline fixture rows through the PostgreSQL preparation worker twice", {
  skip: !baseUrl,
  timeout: 240_000,
}, async () => {
  await runBaselinePass(1);
  await runBaselinePass(2);
});
