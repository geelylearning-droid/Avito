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

test("full migration chain installs cleanly and passport registry is immutable/idempotent", {
  skip: !baseUrl ? "TEST_DATABASE_URL is not configured" : false,
  timeout: 240_000,
}, async () => {
  const parsed = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname),
    "migration acceptance is restricted to localhost PostgreSQL");

  const database = "passport_migration_test_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });

  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    const expectedFiles = (await readdir(resolve("migrations"))).filter(isMigrationFile).sort();
    assert.ok(expectedFiles.includes("0055_property_passport_storage.sql"));
    assert.ok(expectedFiles.includes("0056_property_passport_upload_artifacts.sql"));
    assert.ok(expectedFiles.includes("0057_property_passport_fact_registry.sql"));

    const first = await runMigrations(url);
    assert.equal(first.code, 0, "fresh-database migration run failed:\\n" + first.output);

    const pool = new pg.Pool({ connectionString: url, max: 1 });
    let firstSnapshot: Array<{ filename: string; checksum: string }> = [];
    try {
      const applied = await pool.query<{ filename: string; checksum: string }>(
        "SELECT filename, checksum FROM schema_migrations ORDER BY filename",
      );
      firstSnapshot = applied.rows;
      assert.deepEqual(firstSnapshot.map(row => row.filename), expectedFiles,
        "every migration must be applied in deterministic filename order");
      assert.ok(firstSnapshot.every(row => /^[0-9a-f]{64}$/.test(row.checksum)),
        "every applied migration must have a persisted SHA-256 checksum");

      const requiredTables = [
        "property_passport_versions",
        "property_source_artifacts",
        "property_passport_upload_artifacts",
        "property_passport_subjects",
        "property_passport_sources",
        "property_passport_artifacts",
        "property_passport_evidence",
        "property_passport_facts",
        "property_passport_applicability",
        "property_passport_applicability_targets",
        "property_passport_media",
      ];
      const tables = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      );
      const tableNames = new Set(tables.rows.map(row => row.table_name));
      for (const table of requiredTables) {
        assert.ok(tableNames.has(table), "missing migrated passport table " + table);
      }

      const views = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.views WHERE table_schema='public' AND table_name='property_passport_latest_facts'",
      );
      assert.equal(views.rowCount, 1, "migration 0057 must create the latest-facts read view");

      const immutableTables = [
        "property_passport_versions",
        "property_source_artifacts",
        "property_passport_upload_artifacts",
        "property_passport_subjects",
        "property_passport_sources",
        "property_passport_artifacts",
        "property_passport_evidence",
        "property_passport_facts",
        "property_passport_applicability",
        "property_passport_applicability_targets",
        "property_passport_media",
      ];
      const triggerRows = await pool.query<{ event_object_table: string; trigger_name: string }>(
        "SELECT DISTINCT event_object_table, trigger_name FROM information_schema.triggers WHERE trigger_schema='public'",
      );
      const triggerKeys = new Set(triggerRows.rows.map(row => row.event_object_table + "." + row.trigger_name));
      for (const table of immutableTables) {
        assert.ok(triggerKeys.has(table + "." + table + "_immutable"),
          "missing append-only trigger for " + table);
      }

      const passportId = "migration-passport-" + randomUUID();
      await pool.query(
        "INSERT INTO property_passport_versions (version_id,passport_id,version,status,snapshot,created_at,created_by) VALUES ($1,$2,1,'DRAFT','{}'::jsonb,now(),'migration-test')",
        ["version-" + randomUUID(), passportId],
      );
      await assert.rejects(
        () => pool.query("UPDATE property_passport_versions SET created_by='tampered' WHERE passport_id=$1", [passportId]),
        /append-only/i,
        "passport snapshots must reject UPDATE",
      );
      await pool.query(
        "INSERT INTO property_passport_subjects (passport_id,passport_version,subject_scope,subject_id,parent_scope,parent_subject_id,display_name) VALUES ($1,1,'COMPLEX','complex-1',NULL,NULL,'Migration test complex')",
        [passportId],
      );
      await assert.rejects(
        () => pool.query("DELETE FROM property_passport_subjects WHERE passport_id=$1", [passportId]),
        /append-only/i,
        "normalized passport projections must reject DELETE",
      );
    } finally {
      await pool.end();
    }

    const second = await runMigrations(url);
    assert.equal(second.code, 0, "second migration run must be idempotent:\\n" + second.output);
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
      process.stderr.write("Could not clean up migration acceptance database " + database + ": " + String(error) + "\\n");
    });
    await admin.end();
  }
});
