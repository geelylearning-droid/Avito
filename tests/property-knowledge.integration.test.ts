import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";

const connectionString = process.env.TEST_DATABASE_URL;

test("PKP migration and passport fact import are idempotent and property-scoped", {
  skip: !connectionString ? "TEST_DATABASE_URL is not configured" : false,
}, async () => {
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();
  const schema = "pkp_it_" + randomUUID().replace(/-/g, "");
  const propertyId = randomUUID();
  const passportId = randomUUID();

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    await client.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await client.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
    const migration = await readFile(
      join(process.cwd(), "migrations", "0061_property_knowledge_profile.sql"),
      "utf8",
    );
    await client.query(migration);
    await client.query("INSERT INTO properties(id) VALUES ($1)", [propertyId]);

    const store = new PostgresPropertyKnowledgeStore(client);
    await store.ensureProfile(propertyId);

    const first = await store.upsertReviewedPassportFact({
      propertyId,
      passportId,
      scope: "unit",
      fieldKey: "area",
      value: "47.15",
      observedAt: "2026-12-16T00:00:00.000Z",
    });
    const retry = await store.upsertReviewedPassportFact({
      propertyId,
      passportId,
      scope: "unit",
      fieldKey: "area",
      value: "47.15",
      observedAt: "2026-12-16T00:01:00.000Z",
    });
    assert.equal(retry, first);

    const corrected = await store.upsertReviewedPassportFact({
      propertyId,
      passportId,
      scope: "unit",
      fieldKey: "area",
      value: "47.51",
      observedAt: "2026-12-16T00:02:00.000Z",
    });
    assert.notEqual(corrected, first);

    const facts = await client.query(
      "SELECT id,status,normalized_value FROM property_facts WHERE property_id=$1 ORDER BY normalized_value",
      [propertyId],
    );
    assert.equal(facts.rows.length, 2);
    assert.ok(facts.rows.every(row => row.status === "pending_review"));

    const evidence = await client.query(
      "SELECT fact_id,source_url FROM property_fact_evidence ORDER BY source_url",
    );
    assert.equal(evidence.rows.length, 2);
    assert.ok(evidence.rows.every(row => row.source_url.includes(propertyId)));

    const profile = await client.query(
      "SELECT property_id FROM property_knowledge_profiles WHERE property_id=$1",
      [propertyId],
    );
    assert.equal(profile.rows.length, 1);
  } finally {
    await client.query("SET search_path TO public");
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
