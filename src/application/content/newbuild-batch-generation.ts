/**
 * Bounded, resumable orchestration for independent new-build lot generations.
 *
 * This service deliberately does not publish to Avito. The caller supplies the
 * existing passport-backed single-lot generation and persistence operations.
 * A lot is complete only after its result has been persisted under the stable
 * idempotency key supplied here.
 */

export type NewBuildBatchLotStatus =
  | "GENERATED"
  | "BLOCKED"
  | "FAILED"
  | "SKIPPED_ALREADY_COMPLETED"
  | "SKIPPED_ALREADY_CLAIMED"
  | "SKIPPED_DUPLICATE_INPUT";

export interface NewBuildBatchCheckpoint {
  lotId: string;
  idempotencyKey: string;
  status: "GENERATED" | "BLOCKED" | "FAILED";
}

export interface NewBuildBatchLotResult<TResult> {
  lotId: string;
  idempotencyKey: string;
  status: NewBuildBatchLotStatus;
  result?: TResult;
  error?: string;
}

export interface GenerateNewBuildBatchInput<TResult> {
  passportId: string;
  passportVersion: number;
  selectedLotIds: readonly string[];
  constructionStage: string;
  generationContextHash?: string;
  concurrency?: number;
  previousResults?: readonly NewBuildBatchCheckpoint[];
  /** Uses the existing single-lot generator; never combines facts across lots. */
  generateLot: (lotId: string, leaseToken?: string) => Promise<TResult>;
  /** Must persist idempotently by idempotencyKey before a lot is counted complete. */
  persistLot: (args: { lotId: string; idempotencyKey: string; leaseToken?: string; result: TResult; status: "GENERATED" | "BLOCKED" }) => Promise<void>;
  /** Atomically claim a pending lot; false means another worker owns or completed it. */
  claimLot?: (args: { lotId: string; idempotencyKey: string }) => Promise<string | boolean | null>;
  /** Persist per-lot failures so a resumed batch retries only unfinished lots. */
  recordFailure?: (args: { lotId: string; idempotencyKey: string; leaseToken?: string; error: string }) => Promise<void>;
  /** Release worker-local resources only after result/failure checkpointing finishes. */
  releaseLot?: (args: { lotId: string; leaseToken?: string }) => void;
  /** A blocked result is persisted but is not retried on an unchanged batch. */
  isBlocked?: (result: TResult) => boolean;
}

export interface GenerateNewBuildBatchResult<TResult> {
  passportId: string;
  passportVersion: number;
  requestedCount: number;
  uniqueCount: number;
  results: NewBuildBatchLotResult<TResult>[];
  summary: Record<NewBuildBatchLotStatus, number>;
}

const MAX_BATCH_SIZE = 500;
const DEFAULT_CONCURRENCY = 4;
const MAX_CONCURRENCY = 8;

export function newBuildBatchIdempotencyKey(
  passportId: string,
  passportVersion: number,
  lotId: string,
  constructionStage: string,
  generationContextHash = "",
): string {
  return [passportId, passportVersion, lotId, constructionStage, generationContextHash]
    .map((part) => encodeURIComponent(String(part).trim()))
    .join(":");
}

/**
 * Generates each unique lot independently with bounded concurrency.
 * Successful and blocked checkpoints are not repeated on resume; failed lots
 * are retried. Duplicate IDs in the incoming inventory are reported, not run.
 */
export async function generateNewBuildBatch<TResult>(
  input: GenerateNewBuildBatchInput<TResult>,
): Promise<GenerateNewBuildBatchResult<TResult>> {
  if (!input.passportId.trim()) throw new Error("passportId is required");
  if (!Number.isInteger(input.passportVersion) || input.passportVersion < 1) {
    throw new Error("passportVersion must be a positive integer");
  }
  if (!input.constructionStage.trim()) throw new Error("constructionStage is required");
  if (input.selectedLotIds.length === 0 || input.selectedLotIds.length > MAX_BATCH_SIZE) {
    throw new Error(`Batch must contain between 1 and ${MAX_BATCH_SIZE} lot IDs`);
  }

  const concurrency = input.concurrency ?? DEFAULT_CONCURRENCY;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) {
    throw new Error(`concurrency must be an integer from 1 to ${MAX_CONCURRENCY}`);
  }

  const seen = new Set<string>();
  const uniqueLotIds: string[] = [];
  const duplicateResults: NewBuildBatchLotResult<TResult>[] = [];
  for (const rawId of input.selectedLotIds) {
    const lotId = rawId.trim();
    if (!lotId) throw new Error("lot IDs must be non-empty strings");
    if (seen.has(lotId)) {
      duplicateResults.push({
        lotId,
        idempotencyKey: newBuildBatchIdempotencyKey(input.passportId, input.passportVersion, lotId, input.constructionStage, input.generationContextHash),
        status: "SKIPPED_DUPLICATE_INPUT",
      });
      continue;
    }
    seen.add(lotId);
    uniqueLotIds.push(lotId);
  }

  const previous = new Map((input.previousResults ?? []).map((item) => [item.idempotencyKey, item]));
  const results: NewBuildBatchLotResult<TResult>[] = [...duplicateResults];
  const pending: string[] = [];

  for (const lotId of uniqueLotIds) {
    const idempotencyKey = newBuildBatchIdempotencyKey(input.passportId, input.passportVersion, lotId, input.constructionStage, input.generationContextHash);
    const checkpoint = previous.get(idempotencyKey);
    if (checkpoint?.status === "GENERATED" || checkpoint?.status === "BLOCKED") {
      results.push({ lotId, idempotencyKey, status: "SKIPPED_ALREADY_COMPLETED" });
    } else {
      pending.push(lotId);
    }
  }

  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, pending.length) }, async () => {
    while (cursor < pending.length) {
      const lotId = pending[cursor++];
      if (!lotId) continue;
      const idempotencyKey = newBuildBatchIdempotencyKey(input.passportId, input.passportVersion, lotId, input.constructionStage, input.generationContextHash);
      let leaseToken: string | undefined;
      try {
        const claimed = await input.claimLot?.({ lotId, idempotencyKey });
        if (claimed === false || claimed === null) {
          results.push({ lotId, idempotencyKey, status: "SKIPPED_ALREADY_CLAIMED" });
          continue;
        }
        if (typeof claimed === "string") leaseToken = claimed;
        const result = await input.generateLot(lotId, leaseToken);
        // Evaluate the status predicate before persistence: if it throws, do not
        // persist a result that the batch will report as FAILED.
        const blocked = input.isBlocked?.(result) ?? false;
        const status = blocked ? "BLOCKED" : "GENERATED";
        await input.persistLot({ lotId, idempotencyKey, leaseToken, result, status });
        results.push({ lotId, idempotencyKey, status, result });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        let persistedError = message;
        try {
          await input.recordFailure?.({ lotId, idempotencyKey, leaseToken, error: message });
        } catch (checkpointError) {
          const checkpointMessage = checkpointError instanceof Error ? checkpointError.message : String(checkpointError);
          persistedError = message + "; failure checkpoint could not be saved: " + checkpointMessage;
        }
        results.push({ lotId, idempotencyKey, status: "FAILED", error: persistedError });
      } finally {
        input.releaseLot?.({ lotId, leaseToken });
      }
    }
  });
  await Promise.all(workers);

  const summary: Record<NewBuildBatchLotStatus, number> = {
    GENERATED: 0,
    BLOCKED: 0,
    FAILED: 0,
    SKIPPED_ALREADY_COMPLETED: 0,
    SKIPPED_ALREADY_CLAIMED: 0,
    SKIPPED_DUPLICATE_INPUT: 0,
  };
  for (const item of results) summary[item.status] += 1;

  // Restore deterministic inventory order for stable reports and resumable UI.
  const inputOrder = new Map<string, number>();
  input.selectedLotIds.forEach((id, index) => {
    if (!inputOrder.has(id.trim())) inputOrder.set(id.trim(), index);
  });
  results.sort((a, b) => {
    const byFirstOccurrence = (inputOrder.get(a.lotId) ?? Number.MAX_SAFE_INTEGER) -
      (inputOrder.get(b.lotId) ?? Number.MAX_SAFE_INTEGER);
    if (byFirstOccurrence) return byFirstOccurrence;
    // Keep the actual lot result before its duplicate-input diagnostics.
    return Number(a.status === "SKIPPED_DUPLICATE_INPUT") -
      Number(b.status === "SKIPPED_DUPLICATE_INPUT");
  });

  return {
    passportId: input.passportId,
    passportVersion: input.passportVersion,
    requestedCount: input.selectedLotIds.length,
    uniqueCount: uniqueLotIds.length,
    results,
    summary,
  };
}
