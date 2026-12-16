import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import pg from "pg";
import {
  PassportReviewError,
  requireReviewedPassportDocument,
  reviewPassportDocument,
} from "../src/application/content/passport-review.js";

const connectionString = process.env.TEST_DATABASE_URL;

test("passport review persists an exact snapshot and blocks changed values before draft generation", {
  skip: !connectionString ? "TEST_DATABASE_URL is not configured" : false,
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
    for (const migration of ["0059_passport_documents.sql", "0060_passport_reviewed_fields.sql"]) {
      const sql = await readFile(join(process.cwd(), "migrations", migration), "utf8");
      await client.query(sql);
    }
    await client.query(
      "INSERT INTO passport_documents (id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status) VALUES ($1,$2,'passport.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document',10,$3,$4,'Город: Воронеж', $5::jsonb,'test','EXTRACTED')",
      [passportId, propertyId, "a".repeat(64), passportId + ".docx", JSON.stringify(extractedFields)],
    );

    await assert.rejects(
      requireReviewedPassportDocument(client, passportId, propertyId, extractedFields),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    const confirmed = { city: "Воронеж", area: "47.15", price: "6700000" };
    assert.deepEqual(await reviewPassportDocument(client, passportId, propertyId, confirmed), confirmed);
    assert.deepEqual(
      await requireReviewedPassportDocument(client, passportId, propertyId, confirmed),
      confirmed,
    );

    await assert.rejects(
      requireReviewedPassportDocument(client, passportId, propertyId, { ...confirmed, price: "6500000" }),
      (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
    );

    const corrected = { ...confirmed, price: "6600000" };
    assert.deepEqual(await reviewPassportDocument(client, passportId, propertyId, corrected), corrected);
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
  } finally {
    await client.query("SET search_path TO public");
    await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    client.release();
    await pool.end();
  }
});
