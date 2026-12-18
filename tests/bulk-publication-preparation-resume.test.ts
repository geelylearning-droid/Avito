import assert from "node:assert/strict";
import test from "node:test";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

const BATCH_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "11111111-1111-4111-8111-111111111111";
const PROPERTY_ID = "55555555-5555-4555-8555-555555555555";

function fakeDb(nextSequence: number | null) {
  const statements: Array<{ sql: string; params: unknown[] }> = [];
  const client = {
    async query(sql: string, params: unknown[] = []) {
      statements.push({ sql, params });
      if (sql.includes("SELECT id,role FROM content_studio_users")) return { rows: [{ id: USER_ID, role: "reviewer" }] };
      if (sql.includes("SELECT DISTINCT item.mapped_payload")) return { rows: [{ property_id: PROPERTY_ID }] };
      if (sql.includes("FROM content_studio_property_grants")) return { rows: [{ property_id: PROPERTY_ID }] };
      if (sql.includes("SELECT status, mapping_status, preparation_status")) {
        return { rows: [{ status: "COMPLETED", mapping_status: "COMPLETED", preparation_status: "PAUSED" }] };
      }
      if (sql.includes("SELECT MIN(sequence_no)::int AS next_sequence")) return { rows: [{ next_sequence: nextSequence }] };
      return { rows: [] };
    },
    release() {},
  };
  const db = {
    async query(sql: string, params: unknown[] = []) { statements.push({ sql, params }); return { rows: [] }; },
    async connect() { return client; },
  };
  return { db, statements };
}

test("authorization-paused preparation resumes only rows blocked by authorization revocation", async () => {
  const { db, statements } = fakeDb(17);
  const store = new PostgresBulkPublicationPreparationStore(db);
  assert.equal(await store.queuePreparation(BATCH_ID, USER_ID), true);
  const reset = statements.find(entry => entry.sql.includes("UPDATE bulk_publication_batch_items"));
  assert.ok(reset);
  assert.ok(reset.sql.includes("preparation_status='BLOCKED'"));
  assert.ok(reset.sql.includes("preparation_issues @>"));
  assert.ok(reset.sql.includes("employee_authorization_revoked"));
  assert.ok(!reset.sql.trim().endsWith("WHERE batch_id=$1::uuid"));
  const batchUpdate = statements.find(entry => entry.sql.includes("UPDATE bulk_publication_batches") && entry.sql.includes("preparation_next_sequence=$2"));
  assert.ok(batchUpdate);
  assert.equal(batchUpdate.params[1], 17);
  assert.ok(statements.some(entry => entry.sql.includes("BATCH_PREPARATION_RESUMED_AFTER_AUTHORIZATION")));
});

test("authorization-paused preparation stays paused when no pending rows remain", async () => {
  const { db, statements } = fakeDb(null);
  const store = new PostgresBulkPublicationPreparationStore(db);
  assert.equal(await store.queuePreparation(BATCH_ID, USER_ID), false);
  assert.equal(statements.some(entry => entry.sql.includes("preparation_status='QUEUED'")), false);
});
