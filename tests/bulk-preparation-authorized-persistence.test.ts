import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PROPERTY_ID = "22222222-2222-4222-8222-222222222222";
const PASSPORT_ID = "33333333-3333-4333-8333-333333333333";
const VERSION_ID = "44444444-4444-4444-8444-444444444444";
const FACT_ID = "55555555-5555-4555-8555-555555555555";
const INPUT_HASH = "a".repeat(64);
const REVIEWED_FIELDS = { area: "42" };
const VERIFIED_FACTS = [{ key: "areaM2", value: 42, provenance: {
  source: "operator", sourceRecordId: "passport:" + PASSPORT_ID,
  observedAt: "2026-12-17T10:00:00.000Z", verifiedAt: "2026-12-17T10:00:00.000Z",
} }];

function property() {
  return {
    id: PROPERTY_ID, propertyType: "apartment", status: "UNKNOWN" as const,
    areaM2: 42, features: [], advantages: [], disadvantages: [],
    infrastructureFacts: [], transportFacts: [], targetAudiences: [],
    provenance: {}, createdAt: "2026-12-17T10:00:00.000Z", updatedAt: "2026-12-17T10:00:00.000Z",
  };
}

function version() {
  return {
    id: VERSION_ID, propertyId: PROPERTY_ID, title: "Квартира 42 м²",
    description: "Проверяемый черновик", sellingPoints: [], claims: [],
    complianceStatus: "REVIEW" as const, createdAt: "2026-12-17T10:01:00.000Z",
  };
}

function createDb(options: {
  role?: "admin" | "reviewer" | "reader";
  active?: boolean;
  grant?: boolean;
  propertyExists?: boolean;
  passportExists?: boolean;
  idempotentRow?: Record<string, unknown> | null;
} = {}) {
  const calls: Array<{ sql: string; params: unknown[] }> = [];
  const settings = {
    role: options.role ?? "reviewer",
    active: options.active ?? true,
    grant: options.grant ?? true,
    propertyExists: options.propertyExists ?? true,
    passportExists: options.passportExists ?? true,
    idempotentRow: options.idempotentRow ?? null,
  };
  const client = {
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      if (sql.includes("FROM content_studio_users")) {
        return { rows: settings.active && settings.role !== "reader" ? [{ id: USER_ID, role: settings.role }] : [] };
      }
      if (sql.includes("FROM content_studio_property_grants")) {
        return { rows: settings.grant ? [{ user_id: USER_ID }] : [] };
      }
      if (sql.includes("SELECT id FROM properties")) {
        return { rows: settings.propertyExists ? [{ id: PROPERTY_ID }] : [] };
      }
      if (sql.includes("SELECT id FROM passport_documents")) {
        return { rows: settings.passportExists ? [{ id: PASSPORT_ID }] : [] };
      }
      if (sql.includes("SELECT id,reviewed_fields FROM passport_documents")) {
        return { rows: settings.passportExists ? [{ id: PASSPORT_ID, reviewed_fields: REVIEWED_FIELDS }] : [] };
      }
      if (sql.includes("SELECT id, field_key, normalized_value FROM property_facts")) {
        return { rows: [{ id: FACT_ID, field_key: "area", normalized_value: "42" }] };
      }
      if (sql.includes("SELECT f.id, f.status, f.field_key")) {
        return { rows: [{
          id: FACT_ID, status: "confirmed", field_key: "area", valid_until: null,
          verified_at: "2026-12-17T10:00:00.000Z", evidence_id: "66666666-6666-4666-8666-666666666666",
          observed_at: "2026-12-17T10:00:00.000Z", evidence_role: "supports",
          source_url: "passport-document:" + PROPERTY_ID + ":" + PASSPORT_ID,
          source_record_id: null, access_review_status: null,
          latest_review_decision: "confirm", latest_review_status: "confirmed",
          latest_review_at: "2026-12-17T10:00:00.000Z", active_value_count: 1,
        }] };
      }
      if (sql.includes("FROM content_generation_audit WHERE idempotency_key=$1")) {
        return { rows: settings.idempotentRow ? [settings.idempotentRow] : [] };
      }
      if (sql.includes("INSERT INTO content_generation_audit")) {
        settings.idempotentRow = {
          input_sha256: INPUT_HASH, result_payload: { propertyId: PROPERTY_ID, saved: true },
          generated_by_user_id: USER_ID, property_id: PROPERTY_ID, passport_id: PASSPORT_ID,
        };
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    async query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return { rows: [], rowCount: 0 };
    },
    async connect() { return client; },
  };
  return { db, calls };
}

function audit() {
  return {
    generatedByUserId: USER_ID, passportId: PASSPORT_ID, model: "test-model",
    inputSha256: INPUT_HASH, generatedVersionIds: [VERSION_ID],
    idempotencyKey: "bulk-preparation:test-item-0001",
    resultPayload: { propertyId: PROPERTY_ID, saved: true } as any,
    reviewedPassportFields: REVIEWED_FIELDS,
    verifiedFacts: VERIFIED_FACTS as any,
    strictExistingProperty: true,
  };
}

test("bulk persistence rejects a reviewer whose property grant was revoked before save", async () => {
  const { db, calls } = createDb({ role: "reviewer", grant: false });
  const store = new PostgresContentStudioStore(db as any);

  await assert.rejects(() => store.saveDraft(property() as any, [version() as any], {}, audit()), {
    name: "BulkPreparationAuthorizationError",
  });

  assert.ok(calls.some(call => call.sql.includes("content_studio_property_grants") && call.sql.includes("FOR SHARE")));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO content_versions")));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO content_generation_audit")));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO properties")));
});

test("bulk persistence fails closed when the resolved property does not exist", async () => {
  const { db, calls } = createDb({ role: "admin", propertyExists: false });
  const store = new PostgresContentStudioStore(db as any);

  await assert.rejects(() => store.saveDraft(property() as any, [version() as any], {}, audit()), /existing canonical property/);

  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO properties")));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO content_versions")));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO content_generation_audit")));
});

test("idempotent result lookup never discloses a payload generated by another employee", async () => {
  const payload = { propertyId: PROPERTY_ID, saved: true };
  const { db, calls } = createDb({
    role: "admin",
    idempotentRow: {
      input_sha256: INPUT_HASH, result_payload: payload,
      generated_by_user_id: OTHER_USER_ID, property_id: PROPERTY_ID, passport_id: PASSPORT_ID,
    },
  });
  const store = new PostgresContentStudioStore(db as any);

  await assert.rejects(() => store.findIdempotentDraft!({
    idempotencyKey: "bulk-preparation:test-item-0001",
    inputSha256: INPUT_HASH,
    generatedByUserId: USER_ID,
    propertyId: PROPERTY_ID,
    passportId: PASSPORT_ID,
    reviewedPassportFields: REVIEWED_FIELDS,
    verifiedFacts: VERIFIED_FACTS as any,
  }), /not available for this employee and property/);

  assert.ok(calls.some(call => call.sql.includes("FROM content_generation_audit") && call.sql.includes("FOR SHARE")));
});

test("bulk persistence checks current active role and locks the employee row", async () => {
  const { db, calls } = createDb({ role: "reviewer", grant: true });
  const store = new PostgresContentStudioStore(db as any);

  await store.saveDraft(property() as any, [version() as any], {}, audit());

  const employeeLock = calls.find(call => call.sql.includes("FROM content_studio_users"));
  assert.match(employeeLock?.sql ?? "", /is_active=true/);
  assert.match(employeeLock?.sql ?? "", /role IN \('admin','reviewer'\)/);
  assert.match(employeeLock?.sql ?? "", /FOR SHARE/);
  assert.ok(calls.some(call => call.sql.includes("pg_advisory_xact_lock") && call.params[0] === "bulk-preparation:test-item-0001"));
  assert.ok(calls.some(call => call.sql.includes("pg_advisory_xact_lock") && call.params[0] === "pkp:" + PROPERTY_ID));
  assert.ok(!calls.some(call => call.sql.includes("INSERT INTO properties")));
});


test("content versions cannot be persisted under a property different from the authorized target", async () => {
  const { db, calls } = createDb({ role: "admin" });
  const store = new PostgresContentStudioStore(db as any);
  const foreignVersion = { ...version(), propertyId: "77777777-7777-4777-8777-777777777777" };

  await assert.rejects(() => store.saveDraft(property() as any, [foreignVersion as any], {}, audit()),
    /exact property being saved/);

  assert.equal(calls.length, 0, "scope mismatch must fail before opening a database transaction");
});
