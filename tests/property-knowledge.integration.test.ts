import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";
import { verifyFactForListingClaim } from "../src/application/content/fact-verification.js";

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
    const reviewMigration = await readFile(
      join(process.cwd(), "migrations", "0062_property_fact_reviews.sql"),
      "utf8",
    );
    await client.query(reviewMigration);
    const employeeAuthMigration = await readFile(
      join(process.cwd(), "migrations", "0063_content_studio_employee_auth.sql"),
      "utf8",
    );
    await client.query(employeeAuthMigration);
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

    const reviewerUserId = randomUUID();
    await client.query(
      "INSERT INTO content_studio_users(id,login_normalized,display_name,password_hash,role) VALUES($1,'reviewer.test','Test Reviewer',$2,'reviewer')",
      [reviewerUserId, "x".repeat(80)],
    );
    await client.query(
      "INSERT INTO content_studio_property_grants(user_id,property_id,granted_by) VALUES($1,$2,$1)",
      [reviewerUserId, propertyId],
    );

    const conflictReview = await store.reviewFact({
      factId: first,
      reviewerId: "employee-test",
      reviewerUserId,
      decision: "confirm",
      note: "Checking conflict behavior.",
    });
    assert.equal(conflictReview.status, "conflict");

    const afterConflict = await client.query(
      "SELECT id,status FROM property_facts WHERE property_id=$1 ORDER BY normalized_value",
      [propertyId],
    );
    assert.ok(afterConflict.rows.every(row => row.status === "conflict"));

    const rejected = await store.reviewFact({
      factId: corrected,
      reviewerId: "employee-test",
      reviewerUserId,
      decision: "reject",
      note: "The passport note is superseded by the verified table.",
    });
    assert.equal(rejected.status, "rejected");

    const confirmed = await store.reviewFact({
      factId: first,
      reviewerId: "employee-test",
      reviewerUserId,
      decision: "confirm",
      note: "The conflicting value was rejected after document review.",
    });
    assert.equal(confirmed.status, "confirmed");

    const audit = await client.query(
      "SELECT reviewer_id,decision,resulting_status FROM property_fact_reviews WHERE fact_id=$1 ORDER BY created_at",
      [first],
    );
    assert.equal(audit.rows.length, 2);
    assert.ok(audit.rows.every(row => row.reviewer_id === "employee-test"));

    // A PKP fact review holds the grant row lock through the caller's transaction.
    // A concurrent revocation must wait, then succeed after review commits.
    const revokeClient = await pool.connect();
    try {
      await revokeClient.query(`SET search_path TO "${schema}"`);
      await revokeClient.query("SET lock_timeout='100ms'");
      await client.query("BEGIN");
      const concurrentReview = await store.reviewFact({
        factId: first,
        reviewerId: "employee-test",
        reviewerUserId,
        decision: "confirm",
        note: "Concurrent grant-revocation serialization check.",
      });
      assert.equal(concurrentReview.status, "confirmed");
      await assert.rejects(
        () => revokeClient.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2",
          [reviewerUserId, propertyId],
        ),
        (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "55P03",
        "grant revocation must wait while a PKP fact review holds FOR SHARE",
      );
      await client.query("COMMIT");
      await revokeClient.query("RESET lock_timeout");
      const revoked = await revokeClient.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2 RETURNING user_id",
        [reviewerUserId, propertyId],
      );
      assert.equal(revoked.rowCount, 1, "revocation must succeed after PKP review commits");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await revokeClient.query("SET search_path TO public").catch(() => undefined);
      revokeClient.release();
    }
    await assert.rejects(() => store.reviewFact({
      factId: first,
      reviewerId: "employee-test",
      reviewerUserId,
      decision: "confirm",
      note: "This must fail after the property grant is revoked.",
    }), /Fact was not reviewable/);

    const claimCheck = await verifyFactForListingClaim(client, first, {
      asOf: new Date("2026-12-17T00:00:00.000Z"),
    });
    assert.equal(claimCheck.eligible, true);
    assert.deepEqual(claimCheck.reasons, []);

    await assert.rejects(
      () => client.query("UPDATE property_fact_reviews SET review_note='tampered' WHERE fact_id=$1", [first]),
      /append-only/,
    );
    await assert.rejects(
      () => client.query("DELETE FROM property_fact_reviews WHERE fact_id=$1", [first]),
      /append-only/,
    );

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
