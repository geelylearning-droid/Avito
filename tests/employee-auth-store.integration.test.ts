import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import pg from "pg";
import {
  createOpaqueSessionToken,
  hashEmployeePassword,
  sha256Hex,
} from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();
function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = "/" + database;
  return url.toString();
}

test("employee auth schema supports safe bootstrap, opaque sessions and explicit property grants", {
  skip: !baseUrl,
  timeout: 120_000,
}, async () => {
  const parsed = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname), "integration test is restricted to localhost PostgreSQL");

  const database = "employee_auth_test_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  let pool: pg.Pool | undefined;
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    pool = new pg.Pool({ connectionString: url, max: 2 });
    await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    await pool.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await pool.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");

    for (const filename of [
      "0061_property_knowledge_profile.sql",
      "0062_property_fact_reviews.sql",
      "0063_content_studio_employee_auth.sql",
    ]) {
      const sql = await readFile(join(process.cwd(), "migrations", filename), "utf8");
      await pool.query(sql);
    }

    const store = new PostgresEmployeeAuthStore(pool);
    const passwordHash = await hashEmployeePassword("test-admin-password-2026");
    const employee = await store.createInitialAdmin({
      login: "  Admin.Test  ",
      displayName: "Test Administrator",
      passwordHash,
    });
    assert.equal(employee.login, "admin.test");
    assert.equal(employee.role, "admin");

    await assert.rejects(() => store.createInitialAdmin({
      login: "second.admin",
      displayName: "Second Administrator",
      passwordHash,
    }), /administrator already exists/);

    const account = await store.findActiveUserByLogin("ADMIN.TEST");
    assert.equal(account?.id, employee.id);
    assert.equal(account?.passwordHash, passwordHash);

    const propertyId = randomUUID();
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [propertyId]);
    assert.equal(await store.hasPropertyGrant(employee.id, propertyId), false);
    await store.grantProperty({ userId: employee.id, propertyId, grantedBy: employee.id });
    assert.equal(await store.hasPropertyGrant(employee.id, propertyId), true);

    const rawSessionToken = createOpaqueSessionToken();
    const rawCsrfToken = createOpaqueSessionToken();
    const tokenHash = sha256Hex(rawSessionToken);
    const csrfHash = sha256Hex(rawCsrfToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await store.createSession({
      userId: employee.id,
      tokenHash,
      csrfTokenHash: csrfHash,
      expiresAt,
    });

    const resolved = await store.resolveSession(tokenHash);
    assert.equal(resolved?.user.id, employee.id);
    assert.equal(resolved?.csrfTokenHash, csrfHash);

    const persisted = await pool.query(
      "SELECT token_hash, csrf_token_hash FROM content_studio_sessions WHERE user_id=$1::uuid",
      [employee.id],
    );
    assert.equal(persisted.rows.length, 1);
    assert.equal(persisted.rows[0].token_hash, tokenHash);
    assert.notEqual(persisted.rows[0].token_hash, rawSessionToken);
    assert.equal(persisted.rows[0].csrf_token_hash, csrfHash);

    assert.equal(await store.revokeSession(tokenHash), true);
    assert.equal(await store.resolveSession(tokenHash), undefined);

    const auditColumn = await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name='property_fact_reviews' AND column_name='reviewer_user_id'",
    );
    assert.equal(auditColumn.rowCount, 1);
  } finally {
    await pool?.end();
    // Do not forcibly terminate sessions during test cleanup: that can surface as
    // an uncaught pg Pool error and hide the original test result. A plain DROP
    // also makes any leaked connection visible instead of masking it.
    await admin.query('DROP DATABASE IF EXISTS "' + database + '"').catch((error: unknown) => {
      console.error("Could not clean up employee auth test database", database, error);
    });
    await admin.end();
  }
});
