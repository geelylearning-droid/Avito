import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentVersionStore } from "../src/infrastructure/db/postgres-content-version-store.js";

test("current listing content prefers the active assignment and keeps legacy fallback", async () => {
  let captured = "";
  let params: unknown[] | undefined;
  const db = {
    async query(sql: string, values?: unknown[]) {
      captured = sql;
      params = values;
      return { rows: [{
        id: "version-active", property_id: "property-1", listing_id: null,
        title: "Актуальный заголовок", description: "Текущий текст",
        selling_points: [], claims: [], compliance_status: "PASSED",
        created_at: "2026-11-08T12:00:00.000Z",
      }] };
    },
  };
  const store = new PostgresContentVersionStore(db);
  const version = await store.getCurrentForListing("listing-1");
  assert.match(captured,/listing_content_assignments/);
  assert.match(captured,/ends_at IS NULL/);
  assert.match(captured,/ORDER BY created_at DESC LIMIT 1/);
  assert.deepEqual(params,["listing-1"]);
  assert.equal(version?.id,"version-active");
  assert.equal(version?.listingId,"listing-1");
});
