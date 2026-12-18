import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { isMigrationFile } from "../src/infrastructure/db/migration-file-filter.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = "/" + database;
  return url.toString();
}

async function runMigrations(url: string): Promise<{ code: number | null; output: string }> {
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  return { code, output };
}

test("complete migration chain installs cleanly and is checksum-idempotent", {
  skip: !baseUrl ? "TEST_DATABASE_URL is not configured" : false,
  timeout: 240_000,
}, async () => {
  const parsed = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname), "migration acceptance is restricted to localhost PostgreSQL");

  const database = "migration_chain_test_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  try {
    await admin.query('CREATE DATABASE "' + database + '"');

    const expectedFiles = (await readdir(resolve("migrations"))).filter(isMigrationFile).sort();
    assert.ok(expectedFiles.length > 0, "migration directory must not be empty");
    for (const filename of [
      "0055_listing_media_storage.sql", "0056_listing_media_cover.sql",
      "0057_competitor_gallery_media.sql", "0058_competitor_photo_intelligence.sql",
      "0059_passport_documents.sql", "0060_passport_reviewed_fields.sql",
      "0061_property_knowledge_profile.sql", "0062_property_fact_reviews.sql",
      "0063_content_studio_employee_auth.sql", "0064_passport_property_binding.sql",
      "0065_passport_document_review_audit.sql", "0066_financial_revision_append_only.sql",
      "0067_content_generation_audit.sql", "0068_bulk_publication_batches.sql", "0069_bulk_publication_mapping_templates.sql", "0070_bulk_publication_mapping_application.sql", "0071_bulk_publication_preparation.sql",
    ]) assert.ok(expectedFiles.includes(filename), "missing required migration " + filename);

    const first = await runMigrations(url);
    assert.equal(first.code, 0, "fresh-database migration run failed:\n" + first.output);

    const pool = new pg.Pool({ connectionString: url, max: 1 });
    let firstSnapshot: Array<{ filename: string; checksum: string }> = [];
    try {
      const applied = await pool.query<{ filename: string; checksum: string }>(
        "SELECT filename, checksum FROM schema_migrations ORDER BY filename",
      );
      firstSnapshot = applied.rows;
      assert.deepEqual(firstSnapshot.map(row => row.filename), expectedFiles,
        "every numbered migration must be applied in deterministic filename order");
      assert.ok(firstSnapshot.every(row => /^[0-9a-f]{64}$/.test(row.checksum)),
        "every applied migration must have a persisted SHA-256 checksum");

      const requiredTables = [
        "properties", "listing_media", "competitor_listing_galleries", "competitor_listing_media",
        "passport_documents", "property_knowledge_profiles", "knowledge_sources", "property_facts",
        "property_fact_evidence", "property_fact_reviews", "content_studio_users",
        "content_studio_sessions", "content_studio_property_grants", "passport_document_reviews",
        "content_generation_audit", "bulk_publication_batches", "bulk_publication_batch_items",
        "bulk_publication_batch_events", "bulk_publication_mapping_templates", "bulk_publication_batch_mapping_snapshots",
      ];
      const tables = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      );
      const tableNames = new Set(tables.rows.map(row => row.table_name));
      for (const table of requiredTables) assert.ok(tableNames.has(table),
        "full migration chain must create required table " + table);

      const columns = await pool.query<{ table_name: string; column_name: string }>(
        "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND ((table_name='listing_media' AND column_name IN ('property_id','storage_key','is_cover')) OR (table_name='competitor_listing_media' AND column_name IN ('analysis_status','visual_quality_score')) OR (table_name='passport_documents' AND column_name IN ('reviewed_fields','property_id')))",
      );
      const columnKeys = new Set(columns.rows.map(row => row.table_name + "." + row.column_name));
      const bulkMappingColumns = await pool.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='bulk_publication_batches' AND column_name IN ('source_headers','source_header_fingerprint')",
      );
      const bulkMappingColumnNames = new Set(bulkMappingColumns.rows.map(row => row.column_name));
      assert.ok(bulkMappingColumnNames.has("source_headers") && bulkMappingColumnNames.has("source_header_fingerprint"),
        "migration 0069 must persist original source headers and their fingerprint on each batch");
      for (const key of [
        "listing_media.property_id", "listing_media.storage_key", "listing_media.is_cover",
        "competitor_listing_media.analysis_status", "competitor_listing_media.visual_quality_score",
        "passport_documents.reviewed_fields", "passport_documents.property_id",
      ]) assert.ok(columnKeys.has(key), "missing migrated column " + key);
      const auditTrigger = await pool.query<{ trigger_name: string }>(
        "SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table='deal_financial_outcome_revisions' AND trigger_name='deal_financial_outcome_revisions_immutable'",
      );
      assert.equal(auditTrigger.rowCount, 1, "migration 0066 must install the append-only financial revision trigger");
      const bulkEventTrigger = await pool.query<{ trigger_name: string }>(
        "SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table='bulk_publication_batch_events' AND trigger_name='bulk_publication_batch_events_append_only'",
      );
      assert.equal(bulkEventTrigger.rowCount, 1, "migration 0068 must install the append-only batch event trigger");
      const mappingTemplateTrigger = await pool.query<{ trigger_name: string }>(
        "SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table='bulk_publication_mapping_templates' AND trigger_name='bulk_publication_mapping_templates_immutable'",
      );
      assert.equal(mappingTemplateTrigger.rowCount, 1, "migration 0069 must install the immutable mapping template trigger");
      const mappingSnapshotTrigger = await pool.query<{ trigger_name: string }>(
        "SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table='bulk_publication_batch_mapping_snapshots' AND trigger_name='bulk_publication_batch_mapping_snapshots_immutable'",
      );
      assert.equal(mappingSnapshotTrigger.rowCount, 1, "migration 0069 must install the immutable batch mapping snapshot trigger");
      const testUserId = "11111111-1111-4111-8111-111111111111";
      await pool.query(
        "INSERT INTO content_studio_users (id,login_normalized,display_name,password_hash,role) VALUES ($1,'migration-test-user','Migration Test User',$2,'admin')",
        [testUserId,"x".repeat(80)],
      );
      await pool.query(
        "INSERT INTO bulk_publication_mapping_templates (owner_user_id,template_key,template_version,name,source_namespace,header_fingerprint,source_headers,mapping_definition,definition_sha256,created_by_user_id) VALUES ($1,$2,1,'Migration Test','migration-test',$3,$4::jsonb,$5::jsonb,$6,$1)",
        [testUserId,"test-template","a".repeat(64),JSON.stringify(["external_id"]),JSON.stringify({templateId:"test"}),"b".repeat(64)],
      );
      await assert.rejects(
        () => pool.query("UPDATE bulk_publication_mapping_templates SET name='tampered' WHERE template_key='test-template'"),
        /immutable|new version/i,
        "mapping template versions must reject UPDATE",
      );
      await assert.rejects(
        () => pool.query("DELETE FROM bulk_publication_mapping_templates WHERE template_key='test-template'"),
        /immutable|new version/i,
        "mapping template versions must reject DELETE",
      );
      const testBatchId = "55555555-5555-4555-8555-555555555555";
      await pool.query(
        "INSERT INTO bulk_publication_batches (id,created_by_user_id,idempotency_key,source_file_name,source_format,source_sha256,batch_fingerprint,total_items,action_counts,source_headers,source_header_fingerprint) VALUES ($1,$2,'migration-test-batch','inventory.csv','CSV',$3,$4,1,'{}'::jsonb,$5::jsonb,$6)",
        [testBatchId,testUserId,"c".repeat(64),"d".repeat(64),JSON.stringify(["external_id"]),"a".repeat(64)],
      );
      await pool.query(
        "INSERT INTO bulk_publication_batch_mapping_snapshots (batch_id,owner_user_id,template_id,template_version,source_header_fingerprint,source_headers,mapping_definition,template_definition_sha256,snapshot_sha256,created_by_user_id) SELECT $1,$2,id,1,$3,$4::jsonb,$5::jsonb,$6,$7,$2 FROM bulk_publication_mapping_templates WHERE template_key='test-template'",
        [testBatchId,testUserId,"a".repeat(64),JSON.stringify(["external_id"]),JSON.stringify({}),"b".repeat(64),"c".repeat(64)],
      );
      await assert.rejects(
        () => pool.query("UPDATE bulk_publication_batch_mapping_snapshots SET snapshot_sha256=$2 WHERE batch_id=$1",
          [testBatchId,"e".repeat(64)]),
        /immutable/i,
        "batch mapping snapshots must reject UPDATE",
      );
      await assert.rejects(
        () => pool.query("DELETE FROM bulk_publication_batch_mapping_snapshots WHERE batch_id=$1",[testBatchId]),
        /immutable/i,
        "batch mapping snapshots must reject DELETE",
      );
      const generationAuditTrigger = await pool.query<{ trigger_name: string }>(
        "SELECT DISTINCT trigger_name FROM information_schema.triggers WHERE trigger_schema='public' AND event_object_table='content_generation_audit' AND trigger_name='content_generation_audit_append_only'",
      );
      assert.equal(generationAuditTrigger.rowCount, 1, "migration 0067 must install the append-only content generation audit trigger");
      const preparationColumns = await pool.query<{ table_name:string; column_name:string }>(
        "SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND ((table_name='content_generation_audit' AND column_name IN ('idempotency_key','result_payload')) OR (table_name='bulk_publication_batches' AND column_name IN ('preparation_status','preparation_next_sequence','preparation_lease_token')) OR (table_name='bulk_publication_batch_items' AND column_name IN ('preparation_status','preparation_result','preparation_attempts')))",
      );
      const preparationColumnKeys = new Set(preparationColumns.rows.map(row => row.table_name + "." + row.column_name));
      for (const key of [
        "content_generation_audit.idempotency_key","content_generation_audit.result_payload",
        "bulk_publication_batches.preparation_status","bulk_publication_batches.preparation_next_sequence",
        "bulk_publication_batches.preparation_lease_token","bulk_publication_batch_items.preparation_status",
        "bulk_publication_batch_items.preparation_result","bulk_publication_batch_items.preparation_attempts",
      ]) assert.ok(preparationColumnKeys.has(key), "migration 0071 must create " + key);
      const idempotencyIndex = await pool.query<{ indexname:string }>(
        "SELECT indexname FROM pg_indexes WHERE schemaname='public' AND tablename='content_generation_audit' AND indexname='content_generation_audit_idempotency_key_uidx'",
      );
      assert.equal(idempotencyIndex.rowCount,1,"migration 0071 must enforce unique generation idempotency keys");
    } finally {
      await pool.end();
    }

    const second = await runMigrations(url);
    assert.equal(second.code, 0, "second migration run must be idempotent:\n" + second.output);
    const verify = new pg.Pool({ connectionString: url, max: 1 });
    try {
      const applied = await verify.query<{ filename: string; checksum: string }>(
        "SELECT filename, checksum FROM schema_migrations ORDER BY filename",
      );
      assert.deepEqual(applied.rows, firstSnapshot,
        "re-running migrations must not add, mutate or reorder migration records");
    } finally {
      await verify.end();
    }
  } finally {
    await admin.query('DROP DATABASE IF EXISTS "' + database + '"').catch((error: unknown) => {
      console.error("Could not clean up migration acceptance database", database, error);
    });
    await admin.end();
  }
});
