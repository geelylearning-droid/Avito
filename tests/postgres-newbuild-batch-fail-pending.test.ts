import test from "node:test";
import assert from "node:assert/strict";
import { PostgresNewBuildBatchStore } from "../src/infrastructure/db/postgres-newbuild-batch-store.js";

test("batch preflight failure marks only pending lots failed and preserves active leases", async () => {
  let statement = "";
  let parameters: unknown[] = [];
  const store = new PostgresNewBuildBatchStore({
    async query(sql: string, values?: unknown[]) {
      statement = sql;
      parameters = values ?? [];
      return { rows: [], rowCount: 3 };
    },
    async connect() {
      throw new Error("connect should not be used");
    },
  });

  const changed = await store.failPendingLots("batch-1", "OpenAI key is unavailable");

  assert.equal(changed, 3);
  assert.match(statement, /UPDATE newbuild_batch_lot_checkpoints/);
  assert.match(statement, /SET status='FAILED'/);
  assert.match(statement, /WHERE batch_id=\$1 AND status='PENDING'/);
  assert.doesNotMatch(statement, /status IN \('PENDING','RUNNING'\)/);
  assert.deepEqual(parameters, ["batch-1", "OpenAI key is unavailable"]);
});

test("batch preflight failure truncates stored error details", async () => {
  let parameters: unknown[] = [];
  const store = new PostgresNewBuildBatchStore({
    async query(_sql: string, values?: unknown[]) {
      parameters = values ?? [];
      return { rows: [], rowCount: 1 };
    },
    async connect() {
      throw new Error("connect should not be used");
    },
  });

  await store.failPendingLots("batch-2", "x".repeat(5000));

  assert.equal(String(parameters[1]).length, 4000);
});
