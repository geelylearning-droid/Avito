import type { BulkImportIssue } from "./csv-import.js";
import type {
  BulkBatchItemCompletion,
  ClaimedBulkBatchChunk,
  PostgresBulkPublicationBatchStore,
} from "../../infrastructure/db/postgres-bulk-publication-batch-store.js";

export interface BulkIntakeWorkerStore {
  listRunnableBatches(limit?: number): Promise<Array<{ batchId: string; userId: string }>>;
  claimNextChunk(input: { batchId: string; userId: string; chunkSize?: number; leaseSeconds?: number }): Promise<ClaimedBulkBatchChunk | undefined>;
  completeChunk(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    results: readonly BulkBatchItemCompletion[];
  }): Promise<{ completedItems: number; nextSequence: number; batchStatus: string }>;
}

export interface BulkIntakeWorkerResult {
  scannedBatches: number;
  claimedChunks: number;
  completedItems: number;
  completedBatches: number;
}

/**
 * The first worker stage is intentionally an intake gate, not listing generation.
 * Without a versioned field mapping, passport-to-property association and inventory
 * reconciliation, imported rows must never be promoted to READY.
 */
export function assessBulkIntakeItem(item: ClaimedBulkBatchChunk["items"][number]): BulkBatchItemCompletion {
  const issues: BulkImportIssue[] = [...item.issues];
  if (item.action === "CONFLICT" || issues.length > 0) {
    if (issues.length === 0) {
      issues.push({ code: "source_id_missing", message: "The row is conflicted and cannot proceed." });
    }
    return { itemId: item.id, status: "BLOCKED", issues, errorCode: "IMPORT_ROW_INVALID" };
  }

  issues.push(
    { code: "property_mapping_required", message: "A versioned property-field mapping must be selected before preparation." },
    { code: "passport_link_required", message: "The row is not yet linked to a reviewed property passport." },
    { code: "inventory_reconciliation_required", message: "The internal property inventory has not been reconciled; CREATE/UPDATE remain preview candidates." },
  );
  return { itemId: item.id, status: "NEEDS_REVIEW", issues, errorCode: "PREPARATION_GATES_PENDING" };
}

export async function runBulkIntakeWorkerOnce(
  store: BulkIntakeWorkerStore,
  options: { batchLimit?: number; maxChunks?: number; chunkSize?: number } = {},
): Promise<BulkIntakeWorkerResult> {
  const batchLimit = options.batchLimit ?? 10;
  const maxChunks = options.maxChunks ?? 100;
  const chunkSize = options.chunkSize ?? 100;
  if (!Number.isInteger(maxChunks) || maxChunks < 1 || maxChunks > 500) {
    throw new Error("maxChunks must be between 1 and 500.");
  }
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) {
    throw new Error("chunkSize must be between 1 and 250.");
  }

  const batches = await store.listRunnableBatches(batchLimit);
  const result: BulkIntakeWorkerResult = {
    scannedBatches: batches.length,
    claimedChunks: 0,
    completedItems: 0,
    completedBatches: 0,
  };

  for (const batch of batches) {
    while (result.claimedChunks < maxChunks) {
      const claim = await store.claimNextChunk({
        batchId: batch.batchId,
        userId: batch.userId,
        chunkSize,
        leaseSeconds: 300,
      });
      if (!claim) {
        result.completedBatches += 1;
        break;
      }
      const completions = claim.items.map(assessBulkIntakeItem);
      try {
        const completed = await store.completeChunk({
          batchId: claim.batchId,
          userId: batch.userId,
          leaseToken: claim.leaseToken,
          results: completions,
        });
        result.claimedChunks += 1;
        result.completedItems += completed.completedItems;
        if (completed.batchStatus === "COMPLETED") result.completedBatches += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (/lease is stale|lease.*expired|not owned/i.test(message)) break;
        throw error;
      }
    }
    if (result.claimedChunks >= maxChunks) break;
  }
  return result;
}

// Keep the concrete store import type-only; this assertion helps catch accidental interface drift.
type _StoreCompatibility = PostgresBulkPublicationBatchStore extends BulkIntakeWorkerStore ? true : never;
