import { mapBulkRows, type BulkFieldMappingDefinition, type BulkMappedRow } from "./field-mapping.js";
import type { BulkBatchItemRecord } from "../../infrastructure/db/postgres-bulk-publication-batch-store.js";

export interface ClaimedBulkMappingChunk {
  batchId: string;
  mappingRunId: string;
  leaseToken: string;
  snapshotSha256: string;
  definition: BulkFieldMappingDefinition;
  headers: readonly string[];
  items: readonly BulkBatchItemRecord[];
}

export interface BulkMappingChunkResult {
  itemId: string;
  sequenceNo: number;
  rowNumber: number;
  sourceId?: string;
  fields: BulkMappedRow["fields"];
  provenance: BulkMappedRow["provenance"];
  issues: BulkMappedRow["issues"];
  readiness: "NEEDS_REVIEW" | "BLOCKED";
  snapshotSha256: string;
}

export interface BulkMappingWorkerStore {
  startMappingRun(input: { batchId: string; userId: string; chunkSize?: number }): Promise<{ mappingRunId: string; status: string }>;
  claimNextMappingChunk(input: { batchId: string; userId: string; chunkSize?: number; leaseSeconds?: number }): Promise<ClaimedBulkMappingChunk | undefined>;
  completeMappingChunk(input: {
    batchId: string;
    userId: string;
    mappingRunId: string;
    leaseToken: string;
    results: readonly BulkMappingChunkResult[];
  }): Promise<{ processedItems: number; blockedItems: number; nextSequence: number; status: string }>;
}

export interface BulkMappingWorkerSummary {
  mappingRunId: string;
  claimedChunks: number;
  processedItems: number;
  blockedItems: number;
  status: string;
}

// These are preparation gates, not evidence that the source row is malformed.
// Keep them on the intake record; they must not turn a successfully mapped row into BLOCKED.
const INTAKE_REVIEW_GATE_CODES = new Set([
  "property_mapping_required",
  "passport_link_required",
  "inventory_reconciliation_required",
]);

/**
 * Applies the immutable mapping snapshot to persisted source rows.
 * Output is provenance-bearing and unverified; this worker never creates or updates listings.
 */
export async function runBulkMappingWorkerOnce(
  store: BulkMappingWorkerStore,
  input: { batchId: string; userId: string; chunkSize?: number; maxChunks?: number },
): Promise<BulkMappingWorkerSummary> {
  const chunkSize = input.chunkSize ?? 100;
  const maxChunks = input.maxChunks ?? 100;
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) throw new Error("chunkSize must be between 1 and 250.");
  if (!Number.isInteger(maxChunks) || maxChunks < 1 || maxChunks > 500) throw new Error("maxChunks must be between 1 and 500.");

  const started = await store.startMappingRun({ batchId: input.batchId, userId: input.userId, chunkSize });
  const summary: BulkMappingWorkerSummary = { mappingRunId: started.mappingRunId, claimedChunks: 0, processedItems: 0, blockedItems: 0, status: started.status };
  if (started.status === "COMPLETED") return summary;

  while (summary.claimedChunks < maxChunks) {
    const claim = await store.claimNextMappingChunk({
      batchId: input.batchId, userId: input.userId, chunkSize, leaseSeconds: 300,
    });
    if (!claim) break;

    const results: BulkMappingChunkResult[] = claim.items.map((item) => {
      const row = {
        rowNumber: item.rowNumber,
        values: item.values,
        issues: item.issues
          .filter((issue) => !INTAKE_REVIEW_GATE_CODES.has(issue.code))
          .map((issue) => ({ code: issue.code, message: issue.message })),
      };
      const [mapped] = mapBulkRows([row], claim.headers, claim.definition);
      if (!mapped) throw new Error("Mapping engine returned no row result.");
      const issues = [...mapped.issues];
      // The import's stable identity is authoritative for reconciliation. A template may not silently remap it.
      if (mapped.sourceId && item.sourceId && mapped.sourceId !== item.sourceId) {
        issues.push({
          code: "mapping_invalid_value",
          message: "Mapped stable ID differs from the stable ID selected during import.",
          targetField: "sourceId",
        });
      }
      if (!mapped.sourceId || !item.sourceId) {
        if (!issues.some((issue) => issue.code === "mapping_required_value_missing" && issue.targetField === "sourceId")) {
          issues.push({ code: "mapping_required_value_missing", message: "The imported stable ID is missing.", targetField: "sourceId" });
        }
      }
      const blocked = mapped.readiness === "BLOCKED" || issues.length > 0;
      return {
        itemId: item.id,
        sequenceNo: item.sequenceNo,
        rowNumber: item.rowNumber,
        ...(mapped.sourceId ? { sourceId: mapped.sourceId } : {}),
        fields: mapped.fields,
        provenance: mapped.provenance,
        issues,
        readiness: blocked ? "BLOCKED" as const : "NEEDS_REVIEW" as const,
        snapshotSha256: claim.snapshotSha256,
      };
    });

    try {
      const completed = await store.completeMappingChunk({
        batchId: claim.batchId,
        userId: input.userId,
        mappingRunId: claim.mappingRunId,
        leaseToken: claim.leaseToken,
        results,
      });
      summary.claimedChunks += 1;
      summary.processedItems += completed.processedItems;
      summary.blockedItems += completed.blockedItems;
      summary.status = completed.status;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/lease is stale|lease.*expired|not owned/i.test(message)) break;
      throw error;
    }
  }
  return summary;
}
