import assert from "node:assert/strict";
import test from "node:test";
import {
  fingerprintBulkHeaders,
  type BulkFieldMappingDefinition,
} from "../src/application/bulk-publication/field-mapping.js";
import {
  PostgresBulkPublicationMappingApplicationStore,
} from "../src/infrastructure/db/postgres-bulk-publication-mapping-application-store.js";
import type {
  BulkBatchClient,
  BulkBatchDb,
  BulkBatchQueryResult,
} from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

const batchId = "22222222-2222-4222-8222-222222222222";
const userId = "11111111-1111-4111-8111-111111111111";
const itemId = "33333333-3333-4333-8333-333333333333";
const snapshotSha = "d".repeat(64);
const headers = ["source_id", "address", "price"];
const definition: BulkFieldMappingDefinition = {
  templateId: "template-001",
  templateVersion: 1,
  sourceNamespace: "agency",
  headerFingerprint: fingerprintBulkHeaders(headers),
  rules: [
    { targetField: "sourceId", sourceColumn: "source_id", transformation: { type: "trim" } },
    { targetField: "address", sourceColumn: "address", transformation: { type: "normalize_whitespace" } },
    { targetField: "priceKopecks", sourceColumn: "price", transformation: { type: "integer" } },
  ],
  requiredFields: ["sourceId", "address", "priceKopecks"],
};

class FakeClient implements BulkBatchClient {
  readonly calls: Array<{ sql: string; params: unknown[] }> = [];
  constructor(private readonly respond: (sql: string, params: unknown[]) => BulkBatchQueryResult) {}
  async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
    this.calls.push({ sql, params });
    return this.respond(sql, params);
  }
  release() {}
}
class FakeDb implements BulkBatchDb {
  readonly client: FakeClient;
  constructor(respond: (sql: string, params: unknown[]) => BulkBatchQueryResult) {
    this.client = new FakeClient(respond);
  }
  async query(sql: string, params: unknown[] = []): Promise<BulkBatchQueryResult> {
    return this.client.query(sql, params);
  }
  async connect(): Promise<BulkBatchClient> { return this.client; }
}

test("applies the immutable snapshot, persists canonical values and field-level provenance", async () => {
  const db = new FakeDb((sql) => {
    if (sql.includes("FROM bulk_publication_batches b")) return { rows: [{
      id: batchId, created_by_user_id: userId, source_file_name: "agency.csv", source_format: "CSV",
      source_sha256: "a".repeat(64), total_items: 1, mapping_next_sequence: 1,
      source_headers: headers, source_header_fingerprint: fingerprintBulkHeaders(headers),
      mapping_definition: definition, snapshot_sha256: snapshotSha, snapshot_template_version: 1,
      template_definition_sha256: "e".repeat(64), template_key: "template-001", stored_template_version: 1,
    }] };
    if (sql.includes("FROM bulk_publication_batch_items") && sql.includes("mapping_status='PENDING'")) return { rows: [{
      id: itemId, sequence_no: 1, row_number: 2, action: "CREATE", status: "NEEDS_REVIEW",
      value_payload: { source_id: " flat-001 ", address: "  Main   Street  1 ", price: "12500000" },
      issues: [
        { code: "property_mapping_required", message: "Map required." },
        { code: "passport_link_required", message: "Passport link required." },
        { code: "inventory_reconciliation_required", message: "Inventory reconciliation required." },
      ],
    }] };
    if (sql.includes("COUNT(*)::int AS count")) return { rows: [{ count: 0 }] };
    return { rows: [], rowCount: 1 };
  });
  const store = new PostgresBulkPublicationMappingApplicationStore(db);
  const result = await store.processNextChunk(100);
  assert.deepEqual(result, { batchId, processedItems: 1, nextSequence: 2, completed: true });

  const write = db.client.calls.find((call) => call.sql.includes("SET mapping_status=$3, status=$4"));
  assert.ok(write);
  assert.equal(write.params[2], "APPLIED");
  assert.equal(write.params[3], "NEEDS_REVIEW");
  assert.deepEqual(JSON.parse(String(write.params[4])), {
    sourceId: "flat-001", address: "Main Street 1", priceKopecks: 12500000,
  });
  const provenance = JSON.parse(String(write.params[5]));
  assert.equal(provenance.address.sourceColumn, "address");
  assert.equal(provenance.address.rawValue, "  Main   Street  1 ");
  assert.equal(provenance.address.sourceFileName, "agency.csv");
  assert.equal(provenance.address.sourceRowNumber, 2);
  assert.equal(provenance.address.mappingSnapshotSha256, snapshotSha);
  assert.equal(provenance.address.reviewStatus, "UNVERIFIED_SOURCE_VALUE");
  const retainedIssues = JSON.parse(String(write.params[8]));
  assert.deepEqual(retainedIssues.map((issue: { code: string }) => issue.code), [
    "passport_link_required", "inventory_reconciliation_required",
  ]);
  assert.ok(db.client.calls.some((call) => call.params.includes("BATCH_MAPPING_COMPLETED")));
  assert.ok(db.client.calls.some((call) => call.sql.includes("duplicate_ids")));
  assert.equal(db.client.calls.at(-1)?.sql, "COMMIT");
});

test("fails closed when the persisted source header fingerprint no longer matches the snapshot", async () => {
  const db = new FakeDb((sql) => sql.includes("FROM bulk_publication_batches b")
    ? { rows: [{
        id: batchId, created_by_user_id: userId, total_items: 1, mapping_next_sequence: 1,
        source_headers: ["different"], source_header_fingerprint: fingerprintBulkHeaders(["different"]),
        mapping_definition: definition, snapshot_sha256: snapshotSha, snapshot_template_version: 1,
        template_definition_sha256: "e".repeat(64), template_key: "template-001", stored_template_version: 1,
      }] }
    : { rows: [], rowCount: 1 });
  const store = new PostgresBulkPublicationMappingApplicationStore(db);
  const result = await store.processNextChunk(50);
  assert.deepEqual(result, { batchId, processedItems: 0, nextSequence: 1, completed: false });
  assert.ok(db.client.calls.some((call) => call.sql.includes("mapping_status='FAILED'")));
  assert.ok(db.client.calls.some((call) => call.sql.includes("BATCH_MAPPING_FAILED")));
  assert.equal(db.client.calls.at(-1)?.sql, "COMMIT");
});

test("mapping chunk size is bounded", async () => {
  const db = new FakeDb(() => ({ rows: [] }));
  const store = new PostgresBulkPublicationMappingApplicationStore(db);
  await assert.rejects(() => store.processNextChunk(251), /chunkSize/);
});
