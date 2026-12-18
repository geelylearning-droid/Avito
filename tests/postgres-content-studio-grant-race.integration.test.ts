import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

const connectionString = process.env.TEST_DATABASE_URL;

test("final reviewed-draft persistence serializes with concurrent property-grant revocation", {
  skip: !connectionString ? "TEST_DATABASE_URL is not configured" : false,
  timeout: 60000,
}, async () => {
  const pool = new pg.Pool({ connectionString });
  const admin = await pool.connect();
  const schema = "draft_grant_race_" + randomUUID().replace(/-/g, "");
  const propertyId = randomUUID();
  const employeeId = randomUUID();
  const passportId = randomUUID();
  const factId = randomUUID();
  const versionId = randomUUID();
  const reviewedFields = { area: "47.15" };
  const now = new Date();
  const iso = now.toISOString();

  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    await admin.query(`SET search_path TO "${schema}"`);
    await admin.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    await admin.query(`CREATE TABLE content_studio_users (
      id uuid PRIMARY KEY, role text NOT NULL, is_active boolean NOT NULL DEFAULT true
    )`);
    await admin.query(`CREATE TABLE content_studio_property_grants (
      user_id uuid NOT NULL, property_id uuid NOT NULL, PRIMARY KEY(user_id,property_id)
    )`);
    await admin.query(`CREATE TABLE passport_documents (
      id uuid PRIMARY KEY, property_id uuid NOT NULL, status text NOT NULL, reviewed_fields jsonb
    )`);
    await admin.query(`CREATE TABLE knowledge_sources (
      id uuid PRIMARY KEY, access_review_status text NOT NULL DEFAULT 'pending'
    )`);
    await admin.query(`CREATE TABLE property_facts (
      id uuid PRIMARY KEY, property_id uuid NOT NULL, scope text NOT NULL, field_key text NOT NULL,
      normalized_value text NOT NULL, status text NOT NULL, verified_at timestamptz, valid_until timestamptz
    )`);
    await admin.query(`CREATE TABLE property_fact_evidence (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fact_id uuid NOT NULL, source_id uuid,
      source_record_id uuid, source_url text, observed_at timestamptz NOT NULL, evidence_role text NOT NULL
    )`);
    await admin.query(`CREATE TABLE property_fact_reviews (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fact_id uuid NOT NULL, decision text NOT NULL,
      resulting_status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    )`);
    await admin.query(`CREATE TABLE content_versions (
      id uuid PRIMARY KEY, property_id uuid NOT NULL, listing_id uuid, title text NOT NULL,
      description text NOT NULL, audience text, selling_points jsonb NOT NULL, claims jsonb NOT NULL,
      generator jsonb NOT NULL, compliance_status text NOT NULL, created_at timestamptz NOT NULL
    )`);
    await admin.query(`CREATE TABLE content_generation_audit (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL, generated_by_user_id uuid NOT NULL,
      passport_id uuid, model text NOT NULL, input_sha256 text NOT NULL, generated_version_ids jsonb NOT NULL
    )`);

    await admin.query("INSERT INTO properties(id) VALUES($1)", [propertyId]);
    await admin.query("INSERT INTO content_studio_users(id,role,is_active) VALUES($1,'reviewer',true)", [employeeId]);
    await admin.query("INSERT INTO content_studio_property_grants(user_id,property_id) VALUES($1,$2)", [employeeId, propertyId]);
    await admin.query(
      "INSERT INTO passport_documents(id,property_id,status,reviewed_fields) VALUES($1,$2,'REVIEWED',$3::jsonb)",
      [passportId, propertyId, JSON.stringify(reviewedFields)],
    );
    await admin.query(
      "INSERT INTO property_facts(id,property_id,scope,field_key,normalized_value,status,verified_at) VALUES($1,$2,'unit','area','47.15','confirmed',$3)",
      [factId, propertyId, now],
    );
    await admin.query(
      "INSERT INTO property_fact_evidence(fact_id,source_url,observed_at,evidence_role) VALUES($1,$2,$3,'supports')",
      [factId, "passport-document:" + passportId, now],
    );
    await admin.query(
      "INSERT INTO property_fact_reviews(fact_id,decision,resulting_status,created_at) VALUES($1,'confirm','confirmed',$2)",
      [factId, now],
    );

    let signalInsertReached!: () => void;
    const insertReached = new Promise<void>(resolve => { signalInsertReached = resolve; });
    let releaseInsert!: () => void;
    const insertGate = new Promise<void>(resolve => { releaseInsert = resolve; });
    let pauseOnce = true;
    const db = {
      async query(sql: string, params?: unknown[]) {
        return admin.query(sql, params);
      },
      async connect() {
        const client = await pool.connect();
        await client.query(`SET search_path TO "${schema}"`);
        return {
          async query(sql: string, params?: unknown[]) {
            if (pauseOnce && sql.includes("INSERT INTO content_versions")) {
              pauseOnce = false;
              signalInsertReached();
              await insertGate;
            }
            return client.query(sql, params);
          },
          release() { client.release(); },
        };
      },
    };
    const store = new PostgresContentStudioStore(db);
    const property = {
      id: propertyId, propertyType: "apartment", status: "AVAILABLE" as const,
      features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
      targetAudiences: ["Покупатели"], provenance: {}, createdAt: iso, updatedAt: iso,
    };
    const version = {
      id: versionId, propertyId, title: "Квартира 47,15 м²", description: "Проверенный черновик",
      sellingPoints: [], claims: [], complianceStatus: "REVIEW" as const, createdAt: iso,
    };
    const audit = {
      generatedByUserId: employeeId, passportId, reviewedPassportFields: reviewedFields,
      model: "integration-test", inputSha256: "a".repeat(64), generatedVersionIds: [versionId],
      verifiedFacts: [{
        key: "areaM2", value: 47.15,
        provenance: { source: "operator" as const, sourceRecordId: "passport:" + passportId, observedAt: iso, verifiedAt: iso },
      }],
      strictExistingProperty: true,
    };

    const savePromise = store.saveDraft(property as any, [version as any], {}, audit);
    await insertReached;

    const revoker = await pool.connect();
    try {
      await revoker.query(`SET search_path TO "${schema}"`);
      await revoker.query("SET lock_timeout='100ms'");
      await assert.rejects(
        () => revoker.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2",
          [employeeId, propertyId],
        ),
        (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "55P03",
        "revocation must wait while final draft persistence holds the reviewer grant FOR SHARE",
      );
      releaseInsert();
      assert.equal(await savePromise, true);
      await revoker.query("RESET lock_timeout");
      const revoked = await revoker.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1 AND property_id=$2 RETURNING user_id",
        [employeeId, propertyId],
      );
      assert.equal(revoked.rowCount, 1, "revocation must succeed immediately after draft transaction commits");

      const revokedVersionId = randomUUID();
      await assert.rejects(
        () => store.saveDraft(
          property as any,
          [{ ...version, id: revokedVersionId } as any],
          {},
          { ...audit, generatedVersionIds: [revokedVersionId] },
        ),
        /current property grant is missing/,
        "a subsequent draft save must fail after the grant has been revoked",
      );
      const persisted = await admin.query("SELECT count(*)::int AS count FROM content_versions");
      assert.equal(persisted.rows[0]?.count, 1, "no second draft version may persist after revocation");
    } finally {
      await revoker.query("RESET lock_timeout").catch(() => undefined);
      await revoker.query("SET search_path TO public").catch(() => undefined);
      revoker.release();
    }
  } finally {
    await admin.query("SET search_path TO public").catch(() => undefined);
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => undefined);
    admin.release();
    await pool.end();
  }
});
