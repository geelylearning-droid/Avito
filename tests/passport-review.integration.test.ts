import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import { hashEmployeePassword } from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";
import { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";
import { reviewAndImportPassportDocument } from "../src/application/content/passport-knowledge-import.js";
import {
  PassportReviewError,
  requireReviewedPassportDocument,
  reviewPassportDocument,
} from "../src/application/content/passport-review.js";

const connectionString = process.env.TEST_DATABASE_URL;

test("passport review audit is append-only, records the authenticated employee and preserves every reviewed snapshot", {
  skip: !connectionString ? "TEST_DATABASE_URL is not configured" : false,
  timeout: 60000,
}, async () => {
  const pool = new pg.Pool({ connectionString });
  const client = await pool.connect();
  const schema = "passport_it_" + randomUUID().replace(/-/g, "");
  const propertyId = randomUUID();
  const passportId = randomUUID();
  const extractedFields = { city: "Воронеж", area: "47.15", price: "6500000" };

  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET search_path TO "${schema}"`);
    await client.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await client.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
    for (const migration of [
      "0059_passport_documents.sql",
      "0060_passport_reviewed_fields.sql",
      "0061_property_knowledge_profile.sql",
      "0062_property_fact_reviews.sql",
      "0063_content_studio_employee_auth.sql",
      "0064_passport_property_binding.sql",
      "0065_passport_document_review_audit.sql",
    ]) {
      const sql = await readFile(join(process.cwd(), "migrations", migration), "utf8");
      await client.query(sql);
    }
    await client.query("INSERT INTO properties(id) VALUES ($1)", [propertyId]);
    const authStore = new PostgresEmployeeAuthStore(client);
    const employee = await authStore.createInitialAdmin({
      login: "passport.audit.admin",
      displayName: "Passport Audit Admin",
      passwordHash: await hashEmployeePassword("passport-audit-admin-password-2026"),
    });
    await client.query(
      "INSERT INTO passport_documents (id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status) VALUES ($1,$2,'passport.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',10,$3,$4,'Город: Воронеж', $5::jsonb,'test','EXTRACTED')",
      [passportId, propertyId, "a".repeat(64), passportId + ".docx", JSON.stringify(extractedFields)],
    );

    await assert.rejects(
      requireReviewedPassportDocument(client, passportId, propertyId, extractedFields),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    const confirmed = { city: "Воронеж", area: "47.15", price: "6700000" };
    assert.deepEqual(
      await reviewPassportDocument(client, passportId, propertyId, confirmed, employee.id),
      confirmed,
    );
    assert.deepEqual(
      await requireReviewedPassportDocument(client, passportId, propertyId, confirmed),
      confirmed,
    );

    await assert.rejects(
      requireReviewedPassportDocument(client, passportId, propertyId, { ...confirmed, price: "6500000" }),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    const corrected = { ...confirmed, price: "6600000" };
    assert.deepEqual(
      await reviewPassportDocument(client, passportId, propertyId, corrected, employee.id),
      corrected,
    );
    assert.deepEqual(
      await requireReviewedPassportDocument(client, passportId, propertyId, corrected),
      corrected,
    );

    await assert.rejects(
      requireReviewedPassportDocument(client, passportId, randomUUID(), corrected),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    const row = await client.query("SELECT status,reviewed_fields FROM passport_documents WHERE id=$1", [passportId]);
    assert.equal(row.rows[0]?.status, "REVIEWED");
    assert.deepEqual(row.rows[0]?.reviewed_fields, corrected);

    const audit = await client.query(
      "SELECT reviewer_user_id::text,property_id::text,decision,reviewed_fields FROM passport_document_reviews WHERE passport_id=$1 ORDER BY created_at,id",
      [passportId],
    );
    assert.equal(audit.rows.length, 2, "each successful review must append a new audit event");
    assert.ok(audit.rows.every(entry => entry.reviewer_user_id === employee.id));
    assert.ok(audit.rows.every(entry => entry.property_id === propertyId));
    assert.ok(audit.rows.every(entry => entry.decision === "CONFIRM_EXTRACTED_FIELDS"));
    assert.deepEqual(audit.rows[0]?.reviewed_fields, confirmed);
    assert.deepEqual(audit.rows[1]?.reviewed_fields, corrected);

    await assert.rejects(
      client.query("UPDATE passport_document_reviews SET decision='CONFIRM_EXTRACTED_FIELDS' WHERE passport_id=$1", [passportId]),
      /append-only/,
    );
    await assert.rejects(
      client.query("DELETE FROM passport_document_reviews WHERE passport_id=$1", [passportId]),
      /append-only/,
    );
    const afterMutationAttempts = await client.query(
      "SELECT count(*)::int AS count FROM passport_document_reviews WHERE passport_id=$1",
      [passportId],
    );
    assert.equal(afterMutationAttempts.rows[0]?.count, 2, "failed mutations must not alter audit history");

    // Reviewer access is checked again inside the passport mutation statement.
    // A prior route-level grant check must not survive a concurrent revocation.
    const reviewerUserId = randomUUID();
    await client.query(
      "INSERT INTO content_studio_users(id,login_normalized,display_name,password_hash,role) VALUES($1,'passport.reviewer','Passport Reviewer',$2,'reviewer')",
      [reviewerUserId, "x".repeat(80)],
    );
    await client.query(
      "INSERT INTO content_studio_property_grants(user_id,property_id,granted_by) VALUES($1,$2,$3)",
      [reviewerUserId, propertyId, employee.id],
    );
    const reviewerPassportId = randomUUID();
    await client.query(
      "INSERT INTO passport_documents (id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status) VALUES ($1,$2,'reviewer.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',10,$3,$4,'Город: Воронеж',$5::jsonb,'test','EXTRACTED')",
      [reviewerPassportId, propertyId, "b".repeat(64), reviewerPassportId + ".docx", JSON.stringify(extractedFields)],
    );
    assert.deepEqual(
      await reviewPassportDocument(client, reviewerPassportId, propertyId, extractedFields, reviewerUserId),
      extractedFields,
    );
    await client.query(
      "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2",
      [reviewerUserId, propertyId],
    );
    await assert.rejects(
      reviewPassportDocument(client, reviewerPassportId, propertyId, { ...extractedFields, price: "6800000" }, reviewerUserId),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    // A direct passport review must hold the grant row lock until its caller's transaction commits.
    await authStore.grantProperty({ userId: reviewerUserId, propertyId, grantedBy: employee.id });
    const reviewRacePassportId = randomUUID();
    await client.query(
      "INSERT INTO passport_documents (id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status) VALUES ($1,$2,'review-race.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',10,$3,$4,'Город: Воронеж',$5::jsonb,'test','EXTRACTED')",
      [reviewRacePassportId, propertyId, "d".repeat(64), reviewRacePassportId + ".docx", JSON.stringify(extractedFields)],
    );
    const reviewRevoker = await pool.connect();
    try {
      await reviewRevoker.query(`SET search_path TO "${schema}"`);
      await reviewRevoker.query("SET lock_timeout='100ms'");
      await client.query("BEGIN");
      assert.deepEqual(
        await reviewPassportDocument(client, reviewRacePassportId, propertyId, extractedFields, reviewerUserId),
        extractedFields,
      );
      await assert.rejects(
        () => reviewRevoker.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2",
          [reviewerUserId, propertyId],
        ),
        (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "55P03",
        "grant revocation must wait while a direct passport review holds FOR SHARE",
      );
      await client.query("COMMIT");
      await reviewRevoker.query("RESET lock_timeout");
      const revoked = await reviewRevoker.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2 RETURNING user_id",
        [reviewerUserId, propertyId],
      );
      assert.equal(revoked.rowCount, 1, "revocation must succeed after passport review commits");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await reviewRevoker.query("SET search_path TO public").catch(() => undefined);
      reviewRevoker.release();
    }

    // Keep the grant lock through the complete passport + PKP import transaction.
    // A concurrent revoke must wait until all derived facts have committed.
    await authStore.grantProperty({ userId: reviewerUserId, propertyId, grantedBy: employee.id });
    const concurrentPassportId = randomUUID();
    await client.query(
      "INSERT INTO passport_documents (id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status) VALUES ($1,$2,'concurrent-review.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',10,$3,$4,'Город: Воронеж',$5::jsonb,'test','EXTRACTED')",
      [concurrentPassportId, propertyId, "c".repeat(64), concurrentPassportId + ".docx", JSON.stringify(extractedFields)],
    );
    const revokeClient = await pool.connect();
    try {
      await revokeClient.query(`SET search_path TO "${schema}"`);
      await client.query("BEGIN");
      const imported = await reviewAndImportPassportDocument(
        client,
        new PostgresPropertyKnowledgeStore(client),
        concurrentPassportId,
        propertyId,
        extractedFields,
        reviewerUserId,
      );
      assert.equal(imported.importedFactIds.length, 3);
      await revokeClient.query("SET lock_timeout='100ms'");
      await assert.rejects(
        () => revokeClient.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2",
          [reviewerUserId, propertyId],
        ),
        (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "55P03",
        "grant revocation must wait while passport review and all PKP upserts hold the grant lock",
      );
      await client.query("COMMIT");
      await revokeClient.query("RESET lock_timeout");
      const revoked = await revokeClient.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2 RETURNING user_id",
        [reviewerUserId, propertyId],
      );
      assert.equal(revoked.rowCount, 1, "revocation must succeed after the review/import transaction commits");
      const importedFacts = await client.query(
        "SELECT count(*)::int AS count FROM property_facts WHERE property_id=$1",
        [propertyId],
      );
      assert.equal(importedFacts.rows[0]?.count, 3);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      await revokeClient.query("SET search_path TO public").catch(() => undefined);
      revokeClient.release();
    }
  } finally {
    await client.query("SET search_path TO public");
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
