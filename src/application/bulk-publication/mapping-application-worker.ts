import type { ProcessedBulkMappingChunk } from "../../infrastructure/db/postgres-bulk-publication-mapping-application-store.js";

export interface BulkMappingApplicationWorkerStore {
  processNextChunk(chunkSize?: number): Promise<ProcessedBulkMappingChunk | undefined>;
}

export interface BulkMappingApplicationWorkerResult {
  processedChunks: number;
  processedItems: number;
  completedBatches: number;
  remainingWork: boolean;
}

/** One-shot bounded worker. The database transaction/cursor owns recovery and concurrency. */
export async function runBulkMappingApplicationWorkerOnce(
  store: BulkMappingApplicationWorkerStore,
  options: { maxChunks?: number; chunkSize?: number } = {},
): Promise<BulkMappingApplicationWorkerResult> {
  const maxChunks = options.maxChunks ?? 100;
  const chunkSize = options.chunkSize ?? 100;
  if (!Number.isInteger(maxChunks) || maxChunks < 1 || maxChunks > 500) {
    throw new Error("maxChunks must be between 1 and 500.");
  }
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) {
    throw new Error("chunkSize must be between 1 and 250.");
  }
  const result: BulkMappingApplicationWorkerResult = {
    processedChunks: 0,
    processedItems: 0,
    completedBatches: 0,
    remainingWork: false,
  };
  while (result.processedChunks < maxChunks) {
    const chunk = await store.processNextChunk(chunkSize);
    if (!chunk) break;
    result.processedChunks += 1;
    result.processedItems += chunk.processedItems;
    if (chunk.completed) result.completedBatches += 1;
  }
  if (result.processedChunks === maxChunks) result.remainingWork = true;
  return result;
}
