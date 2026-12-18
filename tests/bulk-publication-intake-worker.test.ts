import assert from "node:assert/strict";
import test from "node:test";
import {
  assessBulkIntakeItem,
  runBulkIntakeWorkerOnce,
  type BulkIntakeWorkerStore,
} from "../src/application/bulk-publication/intake-worker.js";
import type { ClaimedBulkBatchChunk } from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

const item = {
  id: "33333333-3333-4333-8333-333333333333",
  sequenceNo: 1,
  rowNumber: 2,
  sourceId: "flat-001",
  contentHash: "a".repeat(64),
  action: "CREATE" as const,
  status: "PROCESSING" as const,
  values: { source_id: "flat-001", address: "Main Street 1" },
  issues: [],
  attempts: 1,
};

function chunk(): ClaimedBulkBatchChunk {
  return {
    batchId: "22222222-2222-4222-8222-222222222222",
    leaseToken: "44444444-4444-4444-8444-444444444444",
    leaseExpiresAt: "2026-12-17T12:05:00.000Z",
    items: [item],
  };
}

test("valid imported row is never marked READY before mapping, passport and inventory gates", () => {
  const result = assessBulkIntakeItem(item);
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.deepEqual(result.issues?.map(issue => issue.code), [
    "property_mapping_required",
    "passport_link_required",
    "inventory_reconciliation_required",
  ]);
  assert.equal(result.errorCode, "PREPARATION_GATES_PENDING");
});

test("rows with import diagnostics are blocked and retain their original issues", () => {
  const result = assessBulkIntakeItem({
    ...item,
    issues: [{ code: "duplicate_source_id", message: "Duplicate source ID" }],
  });
  assert.equal(result.status, "BLOCKED");
  assert.deepEqual(result.issues, [{ code: "duplicate_source_id", message: "Duplicate source ID" }]);
  assert.equal(result.errorCode, "IMPORT_ROW_INVALID");
});

test("worker claims bounded chunks and completes them with conservative review states", async () => {
  const calls: string[] = [];
  let claimed = false;
  const store: BulkIntakeWorkerStore = {
    async listRunnableBatches(limit) {
      calls.push("scan:" + limit);
      return [{ batchId: chunk().batchId, userId: "11111111-1111-4111-8111-111111111111" }];
    },
    async claimNextChunk(input) {
      calls.push("claim:" + input.chunkSize + ":" + input.leaseSeconds);
      if (claimed) return undefined;
      claimed = true;
      return chunk();
    },
    async completeChunk(input) {
      calls.push("complete:" + input.results[0]?.status);
      assert.equal(input.leaseToken, chunk().leaseToken);
      assert.equal(input.results.length, 1);
      return { completedItems: 1, nextSequence: 2, batchStatus: "COMPLETED" };
    },
  };
  const result = await runBulkIntakeWorkerOnce(store, { batchLimit: 5, maxChunks: 10, chunkSize: 50 });
  assert.deepEqual(result, { scannedBatches: 1, claimedChunks: 1, completedItems: 1, completedBatches: 1 });
  assert.deepEqual(calls, ["scan:5", "claim:50:300", "complete:NEEDS_REVIEW", "claim:50:300"]);
});

test("worker validates its bounded execution settings", async () => {
  const store: BulkIntakeWorkerStore = {
    async listRunnableBatches() { return []; },
    async claimNextChunk() { return undefined; },
    async completeChunk() { throw new Error("not expected"); },
  };
  await assert.rejects(() => runBulkIntakeWorkerOnce(store, { maxChunks: 501 }), /maxChunks/);
  await assert.rejects(() => runBulkIntakeWorkerOnce(store, { chunkSize: 251 }), /chunkSize/);
});
