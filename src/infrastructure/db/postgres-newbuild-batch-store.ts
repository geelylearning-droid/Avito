import { createHash, randomUUID } from "node:crypto";
import type { NewBuildBatchCheckpoint } from "../../application/content/newbuild-batch-generation.js";

interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}
interface DbPool {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<DbClient>;
}

export interface CreateNewBuildBatchRunInput {
  passportId: string;
  passportVersion: number;
  constructionStage: "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN";
  generationContextHash: string;
  generationContext: Record<string, unknown>;
  selectedLotIds: readonly string[];
}
export interface NewBuildBatchRun {
  batchId: string;
  passportId: string;
  passportVersion: number;
  constructionStage: CreateNewBuildBatchRunInput["constructionStage"];
  generationContextHash: string;
  generationContext: Record<string, unknown>;
  selectedLotIds: string[];
  status: "QUEUED" | "RUNNING" | "PARTIAL" | "COMPLETED" | "FAILED";
  requestedCount: number;
  uniqueCount: number;
  createdAt: string;
  updatedAt: string;
}
export interface NewBuildBatchLotCheckpoint {
  lotId: string;
  idempotencyKey: string;
  status: "PENDING" | "RUNNING" | "GENERATED" | "BLOCKED" | "FAILED";
  error?: string;
  contentVersionIds: string[];
  attemptCount: number;
}
export interface PersistNewBuildBatchLotInput {
  batchId: string;
  lotId: string;
  idempotencyKey: string;
  leaseToken: string;
  status: "GENERATED" | "BLOCKED";
  contentVersionIds?: readonly string[];
  errorMessage?: string;
}
function iso(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("Database returned an invalid batch timestamp.");
  return date.toISOString();
}
function rowToRun(row: Record<string, unknown>): NewBuildBatchRun {
  return {
    batchId: String(row.batch_id),
    passportId: String(row.passport_id),
    passportVersion: Number(row.passport_version),
    constructionStage: String(row.construction_stage) as NewBuildBatchRun["constructionStage"],
    generationContextHash: String(row.generation_context_hash),
    generationContext: row.generation_context && typeof row.generation_context === "object" && !Array.isArray(row.generation_context)
      ? row.generation_context as Record<string, unknown> : {},
    selectedLotIds: Array.isArray(row.selected_lot_ids) ? row.selected_lot_ids.map(String) : [],
    status: String(row.status) as NewBuildBatchRun["status"],
    requestedCount: Number(row.requested_count),
    uniqueCount: Number(row.unique_count),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}
function batchIdempotencyKey(input: CreateNewBuildBatchRunInput): string {
  const canonical = JSON.stringify({
    passportId: input.passportId.trim(),
    passportVersion: input.passportVersion,
    constructionStage: input.constructionStage,
    generationContextHash: input.generationContextHash,
    selectedLotIds: input.selectedLotIds.map((id) => id.trim()),
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * PostgreSQL-backed durable checkpoints for the existing batch orchestrator.
 * It stores operational state and references only; generated content remains in
 * the canonical Content Studio content_versions table.
 */
export class PostgresNewBuildBatchStore {
  constructor(private readonly pool: DbPool) {}

  async createOrResumeRun(input: CreateNewBuildBatchRunInput): Promise<NewBuildBatchRun> {
    if (!input.passportId.trim()) throw new Error("passportId is required");
    if (!Number.isInteger(input.passportVersion) || input.passportVersion < 1) throw new Error("passportVersion must be positive");
    if (!/^[a-f0-9]{64}$/.test(input.generationContextHash)) throw new Error("generationContextHash must be a SHA-256 hex digest");
    if (!input.selectedLotIds.length || input.selectedLotIds.length > 500) throw new Error("Batch must contain 1–500 lots");
    const uniqueIds = [...new Set(input.selectedLotIds.map((id) => id.trim()))];
    if (uniqueIds.some((id) => !id || id.length > 160)) throw new Error("Lot IDs must contain 1–160 characters");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const key = batchIdempotencyKey(input);
      const inserted = await client.query(
        `INSERT INTO newbuild_batch_runs
          (batch_id,idempotency_key,passport_id,passport_version,construction_stage,generation_context_hash,generation_context,selected_lot_ids,status,requested_count,unique_count)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,'QUEUED',$9,$10)
         ON CONFLICT (idempotency_key) DO UPDATE SET updated_at=now()
         RETURNING *`,
        [randomUUID(), key, input.passportId.trim(), input.passportVersion, input.constructionStage,
          input.generationContextHash, JSON.stringify(input.generationContext), JSON.stringify(input.selectedLotIds.map((id) => id.trim())), input.selectedLotIds.length, uniqueIds.length],
      );
      const row = inserted.rows[0];
      if (!row) throw new Error("Could not create or resume the batch run.");
      const run = rowToRun(row);
      if (run.passportId !== input.passportId.trim() || run.passportVersion !== input.passportVersion ||
          run.constructionStage !== input.constructionStage ||
          run.generationContextHash !== input.generationContextHash ||
          JSON.stringify(run.selectedLotIds) !== JSON.stringify(input.selectedLotIds.map((id) => id.trim()))) {
        throw new Error("Batch idempotency key collision or immutable input mismatch.");
      }
      const lotIdempotencyKeys = uniqueIds.map((lotId) =>
        [run.passportId, run.passportVersion, lotId, run.constructionStage, run.generationContextHash]
          .map((part) => encodeURIComponent(String(part).trim())).join(":"),
      );
      await client.query(
        `INSERT INTO newbuild_batch_lot_checkpoints(batch_id,lot_id,idempotency_key,status)
         SELECT $1, item.lot_id, item.idempotency_key, 'PENDING'
         FROM unnest($2::text[], $3::text[]) AS item(lot_id,idempotency_key)
         ON CONFLICT(batch_id,lot_id) DO NOTHING`,
        [run.batchId, uniqueIds, lotIdempotencyKeys],
      );
      await client.query("COMMIT");
      return run;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listRecoverableRuns(limit = 50): Promise<NewBuildBatchRun[]> {
    const result = await this.pool.query(
      `SELECT * FROM newbuild_batch_runs
       WHERE status IN ('QUEUED','RUNNING')
          OR (
            status IN ('PARTIAL','FAILED')
            AND EXISTS (
              SELECT 1 FROM newbuild_batch_lot_checkpoints item
              WHERE item.batch_id=newbuild_batch_runs.batch_id
                AND item.status='FAILED'
                AND item.attempt_count < 3
            )
          )
       ORDER BY created_at ASC
       LIMIT $1`,
      [Math.max(1, Math.min(200, Math.trunc(limit)))],
    );
    return result.rows.map(rowToRun);
  }

  async getRun(batchId: string): Promise<NewBuildBatchRun | undefined> {
    const result = await this.pool.query("SELECT * FROM newbuild_batch_runs WHERE batch_id=$1", [batchId]);
    return result.rows[0] ? rowToRun(result.rows[0]) : undefined;
  }

  async loadCheckpoints(batchId: string): Promise<NewBuildBatchLotCheckpoint[]> {
    const result = await this.pool.query(
      `SELECT item.lot_id,item.idempotency_key,item.status,item.error_message,item.content_version_ids,item.attempt_count
       FROM newbuild_batch_lot_checkpoints item WHERE item.batch_id=$1 ORDER BY
       (SELECT MIN(ids.ordinality) FROM jsonb_array_elements_text(
         (SELECT selected_lot_ids FROM newbuild_batch_runs WHERE batch_id=$1)
       ) WITH ORDINALITY AS ids(value, ordinality) WHERE ids.value=item.lot_id),item.lot_id`,
      [batchId],
    );
    return result.rows.map((row) => ({
      lotId: String(row.lot_id),
      idempotencyKey: String(row.idempotency_key),
      status: String(row.status) as NewBuildBatchLotCheckpoint["status"],
      ...(typeof row.error_message === "string" && row.error_message ? { error: row.error_message } : {}),
      contentVersionIds: Array.isArray(row.content_version_ids) ? row.content_version_ids.map(String) : [],
      attemptCount: Number(row.attempt_count ?? 0),
    }));
  }

  async loadResumeCheckpoints(batchId: string): Promise<NewBuildBatchCheckpoint[]> {
    const checkpoints = await this.loadCheckpoints(batchId);
    return checkpoints
      .filter((item) => item.status === "GENERATED" || item.status === "BLOCKED" || item.status === "FAILED")
      .map(({ lotId, idempotencyKey, status }) => ({
        lotId, idempotencyKey, status: status as NewBuildBatchCheckpoint["status"],
      }));
  }

  async claimLot(batchId: string, lotId: string): Promise<string | null> {
    const leaseToken = randomUUID();
    const claimed = await this.pool.query(
      `UPDATE newbuild_batch_lot_checkpoints
       SET status='RUNNING',lease_token=$3,attempt_count=attempt_count+1,started_at=now(),lease_expires_at=now()+interval '30 minutes',completed_at=NULL,
           error_message=NULL,updated_at=now()
       WHERE batch_id=$1 AND lot_id=$2
         AND (status='PENDING' OR
              (status='FAILED' AND attempt_count < 3) OR
              (status='RUNNING' AND (lease_expires_at IS NULL OR lease_expires_at < now())))
       RETURNING lot_id`,
      [batchId, lotId, leaseToken],
    );
    if (claimed.rowCount !== 1) return null;
    await this.pool.query(
      "UPDATE newbuild_batch_runs SET status='RUNNING',updated_at=now(),completed_at=NULL WHERE batch_id=$1",
      [batchId],
    );
    return leaseToken;
  }

  async heartbeatLot(batchId: string, lotId: string, leaseToken: string): Promise<void> {
    const result = await this.pool.query(
      `UPDATE newbuild_batch_lot_checkpoints
       SET lease_expires_at=now()+interval '30 minutes',updated_at=now()
       WHERE batch_id=$1 AND lot_id=$2 AND status='RUNNING' AND lease_token=$3
         AND lease_expires_at >= now()`,
      [batchId, lotId, leaseToken],
    );
    if (result.rowCount !== 1) throw new Error("Cannot refresh a batch lot lease that is not running.");
  }

  /** Compatibility wrapper for single-process callers; concurrent callers should use claimLot. */
  async markLotStarted(batchId: string, lotId: string): Promise<string> {
    const leaseToken = await this.claimLot(batchId, lotId);
    if (!leaseToken) throw new Error("Batch lot is already claimed or completed.");
    return leaseToken;
  }

  async persistLotResult(input: PersistNewBuildBatchLotInput): Promise<void> {
    const result = await this.pool.query(
      `UPDATE newbuild_batch_lot_checkpoints
       SET status=$3,content_version_ids=$4::jsonb,error_message=$7,lease_token=NULL,lease_expires_at=NULL,completed_at=now(),updated_at=now()
       WHERE batch_id=$1 AND lot_id=$2 AND idempotency_key=$5 AND lease_token=$6
         AND status='RUNNING' AND lease_expires_at >= now()`,
      [input.batchId, input.lotId, input.status, JSON.stringify(input.contentVersionIds ?? []), input.idempotencyKey,
        input.leaseToken, input.errorMessage?.slice(0, 4000) ?? null],
    );
    if (result.rowCount !== 1) throw new Error("Batch lot checkpoint was not found or its idempotency key did not match.");
  }

  async recordLotFailure(batchId: string, lotId: string, leaseToken: string, error: string): Promise<void> {
    const result = await this.pool.query(
      `UPDATE newbuild_batch_lot_checkpoints
       SET status='FAILED',lease_token=NULL,lease_expires_at=NULL,error_message=$4,completed_at=NULL,updated_at=now()
       WHERE batch_id=$1 AND lot_id=$2 AND status='RUNNING' AND lease_token=$3
         AND lease_expires_at >= now()`,
      [batchId, lotId, leaseToken, error.slice(0, 4000)],
    );
    if (result.rowCount !== 1) throw new Error("Batch lot checkpoint was not found.");
  }

  /** Mark only unclaimed work as failed when batch-level preflight aborts. Active leases remain untouched. */
  async failPendingLots(batchId: string, error: string): Promise<number> {
    const result = await this.pool.query(
      `UPDATE newbuild_batch_lot_checkpoints
       SET status='FAILED',attempt_count=attempt_count+1,error_message=$2,lease_token=NULL,lease_expires_at=NULL,completed_at=now(),updated_at=now()
       WHERE batch_id=$1 AND status='PENDING'`,
      [batchId, error.slice(0, 4000)],
    );
    return result.rowCount ?? 0;
  }

  async finalizeRun(batchId: string): Promise<NewBuildBatchRun["status"]> {
    const result = await this.pool.query(
      `UPDATE newbuild_batch_runs run SET
         status=CASE
           WHEN EXISTS (SELECT 1 FROM newbuild_batch_lot_checkpoints item WHERE item.batch_id=run.batch_id AND item.status IN ('PENDING','RUNNING'))
             THEN 'RUNNING'
           WHEN NOT EXISTS (SELECT 1 FROM newbuild_batch_lot_checkpoints item WHERE item.batch_id=run.batch_id AND item.status='FAILED')
             THEN 'COMPLETED'
           WHEN EXISTS (SELECT 1 FROM newbuild_batch_lot_checkpoints item WHERE item.batch_id=run.batch_id AND item.status IN ('GENERATED','BLOCKED'))
             THEN 'PARTIAL'
           ELSE 'FAILED'
         END,
         completed_at=CASE
           WHEN NOT EXISTS (SELECT 1 FROM newbuild_batch_lot_checkpoints item WHERE item.batch_id=run.batch_id AND item.status IN ('PENDING','RUNNING','FAILED'))
             THEN now() ELSE NULL END,
         updated_at=now()
       WHERE run.batch_id=$1 RETURNING status`,
      [batchId],
    );
    if (!result.rows[0]) throw new Error("Batch run not found.");
    return String(result.rows[0].status) as NewBuildBatchRun["status"];
  }
}
