import assert from "node:assert/strict";
import test from "node:test";
import { runBulkIntakePipelineOnce } from "../src/application/bulk-publication/intake-pipeline-worker.js";

test("bulk pipeline completes intake before applying the immutable field mapping", async () => {
  let intakeCompleted = false;
  let mappingCompleted = false;
  let intakeClaims = 0;
  let mappingClaims = 0;

  const intakeStore = {
    async listRunnableBatches() {
      return intakeCompleted ? [] : [{ batchId: "batch-1", userId: "employee-1" }];
    },
    async claimNextChunk() {
      if (intakeCompleted) return undefined;
      intakeClaims += 1;
      return {
        batchId: "batch-1",
        userId: "employee-1",
        leaseToken: "11111111-1111-4111-8111-111111111111",
        items: [{
          id: "22222222-2222-4222-8222-222222222222",
          sequenceNo: 1,
          rowNumber: 2,
          sourceId: "agency-001",
          contentHash: "a".repeat(64),
          action: "CREATE",
          status: "PENDING",
          values: { object_id: "agency-001" },
          issues: [],
          attempts: 1,
        }],
      } as any;
    },
    async completeChunk(input: { results: readonly { status: string }[] }) {
      assert.equal(input.results.length, 1);
      assert.equal(input.results[0]?.status, "NEEDS_REVIEW");
      intakeCompleted = true;
      return { completedItems: 1, nextSequence: 2, batchStatus: "COMPLETED" as const };
    },
  };

  const mappingStore = {
    async processNextChunk() {
      assert.equal(intakeCompleted, true,
        "mapping must not run while intake still owns a queued/incomplete batch");
      mappingClaims += 1;
      if (mappingCompleted) return undefined;
      mappingCompleted = true;
      return {
        batchId: "batch-1",
        processedItems: 1,
        nextSequence: 2,
        completed: true,
      };
    },
  };

  const result = await runBulkIntakePipelineOnce(intakeStore, mappingStore, {
    batchLimit: 10,
    maxChunks: 10,
    chunkSize: 5,
  });

  assert.equal(intakeClaims, 1);
  assert.equal(mappingClaims, 2, "mapping worker must drain the completed batch and then observe an empty queue");
  assert.equal(result.intake.completedItems, 1);
  assert.equal(result.mapping.processedItems, 1);
  assert.equal(result.mapping.completedBatches, 1);
  assert.equal(result.remainingWork, false);
});
