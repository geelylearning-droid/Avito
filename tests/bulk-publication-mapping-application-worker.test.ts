import assert from "node:assert/strict";
import test from "node:test";
import {
  runBulkMappingApplicationWorkerOnce,
  type BulkMappingApplicationWorkerStore,
} from "../src/application/bulk-publication/mapping-application-worker.js";

test("worker processes bounded chunks and reports resumable remaining work", async () => {
  const calls: number[] = [];
  let cursor = 0;
  const store: BulkMappingApplicationWorkerStore = {
    async processNextChunk(size = 100) {
      calls.push(size);
      if (cursor >= 3) return undefined;
      cursor += 1;
      return {
        batchId: "22222222-2222-4222-8222-222222222222",
        processedItems: size,
        nextSequence: cursor * size + 1,
        completed: cursor === 3,
      };
    },
  };
  const first = await runBulkMappingApplicationWorkerOnce(store, { maxChunks: 2, chunkSize: 250 });
  assert.deepEqual(first, {
    processedChunks: 2, processedItems: 500, completedBatches: 0, remainingWork: true,
  });
  const second = await runBulkMappingApplicationWorkerOnce(store, { maxChunks: 2, chunkSize: 250 });
  assert.deepEqual(second, {
    processedChunks: 1, processedItems: 250, completedBatches: 1, remainingWork: false,
  });
  assert.deepEqual(calls, [250, 250, 250, 250]);
});

test("worker rejects unbounded or invalid execution settings", async () => {
  const store: BulkMappingApplicationWorkerStore = {
    async processNextChunk() { return undefined; },
  };
  await assert.rejects(() => runBulkMappingApplicationWorkerOnce(store, { maxChunks: 501 }), /maxChunks/);
  await assert.rejects(() => runBulkMappingApplicationWorkerOnce(store, { chunkSize: 251 }), /chunkSize/);
});
