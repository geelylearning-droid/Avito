import {
  runBulkIntakeWorkerOnce,
  type BulkIntakeWorkerStore,
} from "./intake-worker.js";
import {
  runBulkMappingApplicationWorkerOnce,
  type BulkMappingApplicationWorkerStore,
} from "./mapping-application-worker.js";

export interface BulkIntakePipelineOptions {
  batchLimit?: number;
  maxChunks?: number;
  chunkSize?: number;
}

export interface BulkIntakePipelineResult {
  intake: Awaited<ReturnType<typeof runBulkIntakeWorkerOnce>>;
  mapping: Awaited<ReturnType<typeof runBulkMappingApplicationWorkerOnce>>;
  remainingWork: boolean;
}

/**
 * Advances the offline import pipeline in dependency order:
 * intake first, then immutable field mapping for completed batches.
 * Each stage remains bounded and resumable through its database-backed cursor/lease.
 */
export async function runBulkIntakePipelineOnce(
  intakeStore: BulkIntakeWorkerStore,
  mappingStore: BulkMappingApplicationWorkerStore,
  options: BulkIntakePipelineOptions = {},
): Promise<BulkIntakePipelineResult> {
  const batchLimit = options.batchLimit ?? 10;
  const maxChunks = options.maxChunks ?? 100;
  const chunkSize = options.chunkSize ?? 100;

  const intake = await runBulkIntakeWorkerOnce(intakeStore, {
    batchLimit,
    maxChunks,
    chunkSize,
  });
  const mapping = await runBulkMappingApplicationWorkerOnce(mappingStore, {
    maxChunks,
    chunkSize,
  });
  const remainingIntake = (await intakeStore.listRunnableBatches(batchLimit)).length > 0;

  return {
    intake,
    mapping,
    remainingWork: remainingIntake || mapping.remainingWork,
  };
}
