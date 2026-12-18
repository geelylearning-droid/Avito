import assert from "node:assert/strict";
import test from "node:test";
import {
  PostgresPropertyKnowledgeStore,
  type PropertyKnowledgeDb,
} from "../src/infrastructure/db/postgres-property-knowledge-store.js";

class FakeDb implements PropertyKnowledgeDb {
  readonly calls: Array<{ sql: string; params: unknown[] }> = [];
  async query(sql: string, params: unknown[] = []): Promise<{ rows: any[] }> {
    this.calls.push({ sql, params });
    if (sql.includes("RETURNING id, access_review_status")) {
      return { rows: [{ id: "source-id", access_review_status: "pending" }] };
    }
    if (sql.includes("RETURNING id")) return { rows: [{ id: "generated-id" }] };
    if (sql.includes("SELECT property_id")) return { rows: [{ property_id: "property-id" }] };
    return { rows: [] };
  }
}

test("new facts are always persisted as pending_review", async () => {
  const db = new FakeDb();
  const store = new PostgresPropertyKnowledgeStore(db);

  const id = await store.createFact({
    propertyId: "property-id",
    scope: "unit",
    fieldKey: "area_m2",
    value: 47.15,
    normalizedValue: "47.15",
    confidence: 0.99,
  });

  assert.equal(id, "generated-id");
  assert.match(db.calls[0]?.sql ?? "", /'pending_review'/);
  assert.equal(db.calls[0]?.params[3], "47.15");
});

test("source registration cannot approve a source and changes reset approval", async () => {
  const db = new FakeDb();
  const store = new PostgresPropertyKnowledgeStore(db);

  await store.registerSource({
    sourceKey: "developer-site",
    displayName: "Developer website",
    sourceType: "developer",
    accessMode: "public",
  });

  const sql = db.calls[0]?.sql ?? "";
  assert.match(sql, /access_review_status = 'pending'/);
  assert.match(sql, /reviewed_at = NULL/);
});

test("undefined fact values are rejected before reaching the database", async () => {
  const db = new FakeDb();
  const store = new PostgresPropertyKnowledgeStore(db);

  await assert.rejects(() => store.createFact({
    propertyId: "property-id",
    scope: "unit",
    fieldKey: "area_m2",
    value: undefined,
    normalizedValue: "unknown",
  }), /JSON-serializable/);

  assert.equal(db.calls.length, 0);
});

test("source evidence must retain a provenance pointer", async () => {
  const db = new FakeDb();
  const store = new PostgresPropertyKnowledgeStore(db);

  await assert.rejects(() => store.addEvidence({
    factId: "fact-id",
    observedAt: "2026-12-16T00:00:00.000Z",
  }), /must reference a registered source/);

  assert.equal(db.calls.length, 0);
});
