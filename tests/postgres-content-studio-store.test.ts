import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

test("content studio saves property and all generated variants in one transaction", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 1 }; },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property = {
    id: "11111111-1111-4111-8111-111111111111", propertyType: "apartment", status: "UNKNOWN" as const,
    rooms: 2, areaM2: 61, priceKopecks: 12_500_000_00, features: ["гардеробная"], advantages: [],
    disadvantages: [], infrastructureFacts: [], transportFacts: [], targetAudiences: ["семья"],
    provenance: {}, createdAt: "2026-11-08T10:00:00.000Z", updatedAt: "2026-11-08T10:00:00.000Z",
  };
  const version = {
    id: "22222222-2222-4222-8222-222222222222", propertyId: property.id,
    title: "Двухкомнатная квартира", description: "Описание", sellingPoints: [], claims: [],
    complianceStatus: "PASSED" as const, createdAt: "2026-11-08T10:01:00.000Z",
  };
  assert.equal(await store.saveDraft(property, [version]), true);
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[1]?.sql ?? "", /INSERT INTO properties/);
  assert.match(calls[2]?.sql ?? "", /INSERT INTO content_versions/);
  assert.equal(calls[3]?.sql, "COMMIT");
});

test("content studio marks manually edited copy for review", async () => {
  let captured: { sql: string; params?: unknown[] } | undefined;
  const db = {
    async query(sql: string, params?: unknown[]) {
      captured = { sql, params };
      return { rows: [{ id: "version-id" }], rowCount: 1 };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  assert.equal(await store.updateVersion("version-id", "Новый заголовок", "Новое описание"), true);
  assert.match(captured?.sql ?? "", /compliance_status='REVIEW'/);
  assert.deepEqual(captured?.params, ["version-id", "Новый заголовок", "Новое описание"]);
});

test("content studio returns a saved object's version history", async () => {
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM content_versions")) return { rows: [{
        id: "version-id", property_id: "property-id", title: "Заголовок", description: "Текст",
        selling_points: [], claims: [], generator: { angle: "FACT_FIRST" },
        compliance_status: "PASSED", created_at: new Date("2026-11-08T10:00:00.000Z"),
      }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const versions = await store.listVersions("property-id");
  assert.equal(versions.length, 1);
  assert.equal(versions[0]?.angle, "FACT_FIRST");
  assert.equal(versions[0]?.title, "Заголовок");
});
