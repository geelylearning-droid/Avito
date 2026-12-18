import { randomUUID } from "node:crypto";
import { fingerprintBulkHeaders } from "../../application/bulk-publication/field-mapping.js";
import type {
  BulkImportAction,
  BulkImportPlanItem,
  BulkImportIssue,
} from "../../application/bulk-publication/csv-import.js";

export interface BulkBatchQueryResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
}

export interface BulkBatchClient {
  query(sql: string, params?: unknown[]): Promise<BulkBatchQueryResult>;
  release(): void;
}

export interface BulkBatchDb {
  query(sql: string, params?: unknown[]): Promise<BulkBatchQueryResult>;
  connect(): Promise<BulkBatchClient>;
}

export type BulkBatchStatus =
  | "IMPORTED" | "QUEUED" | "RUNNING" | "PAUSED"
  | "COMPLETED" | "FAILED" | "CANCELLED";

export type BulkBatchItemStatus =
  | "PENDING" | "PROCESSING" | "READY" | "NEEDS_REVIEW"
  | "BLOCKED" | "NOOP" | "FAILED";

export type BulkBatchMappingStatus = "NOT_QUEUED" | "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED";
export type BulkBatchItemMappingStatus = "PENDING" | "APPLIED" | "BLOCKED" | "SKIPPED";

export interface CreateBulkBatchInput {
  createdByUserId: string;
  idempotencyKey: string;
  sourceFileName: string;
  sourceFormat: "CSV" | "XLSX";
  sourceSha256: string;
  batchFingerprint: string;
  sourceHeaders?: readonly string[];
  items: readonly BulkImportPlanItem[];
  chunkSize?: number;
}

export interface CreateBulkBatchResult {
  batchId: string;
  created: boolean;
  status: BulkBatchStatus;
  totalItems: number;
  actionCounts: Record<BulkImportAction, number>;
}

export interface BulkBatchItemRecord {
  id: string;
  sequenceNo: number;
  rowNumber: number;
  sourceId?: string;
  contentHash: string;
  action: BulkImportAction;
  status: BulkBatchItemStatus;
  values: Record<string, string>;
  issues: BulkImportIssue[];
  attempts: number;
  mappingStatus?: BulkBatchItemMappingStatus;
  mappedFields?: Record<string, unknown>;
  fieldProvenance?: Record<string, unknown>;
  mappingIssues?: Array<{ code: string; message: string; targetField?: string }>;
  mappingSnapshotSha256?: string;
}

export interface BulkBatchSummary {
  id: string;
  status: BulkBatchStatus;
  sourceFileName: string;
  sourceFormat: "CSV" | "XLSX";
  totalItems: number;
  nextSequence: number;
  chunkSize: number;
  actionCounts: Record<BulkImportAction, number>;
  statusCounts: Partial<Record<BulkBatchItemStatus, number>>;
  mappingStatus?: BulkBatchMappingStatus;
  mappingNextSequence?: number;
  mappingCounts?: Partial<Record<BulkBatchItemMappingStatus, number>>;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface ClaimedBulkBatchChunk {
  batchId: string;
  leaseToken: string;
  leaseExpiresAt: string;
  items: readonly BulkBatchItemRecord[];
}

export interface BulkBatchItemCompletion {
  itemId: string;
  status: "READY" | "NEEDS_REVIEW" | "BLOCKED" | "FAILED";
  issues?: readonly BulkImportIssue[];
  errorCode?: string;
}

const ACTIONS: readonly BulkImportAction[] = ["CREATE", "UPDATE_CANDIDATE", "NOOP", "CONFLICT"];
const TERMINAL_ITEM_STATUSES: readonly BulkBatchItemStatus[] = [
  "READY", "NEEDS_REVIEW", "BLOCKED", "NOOP", "FAILED",
];

function requiredText(value: string, field: string, maxLength: number): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`${field} must contain between 1 and ${maxLength} characters.`);
  }
  return normalized;
}

function sha256(value: string, field: string): string {
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error(`${field} must be a lowercase SHA-256 hash.`);
  return value;
}

function serializeJson(value: unknown, field: string): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error(`${field} must be JSON-serializable.`);
  return serialized;
}

function initialItemStatus(action: BulkImportAction): BulkBatchItemStatus {
  if (action === "NOOP") return "NOOP";
  if (action === "CONFLICT") return "BLOCKED";
  return "PENDING";
}

function mapItem(row: Record<string, unknown>): BulkBatchItemRecord {
  return {
    id: String(row.id),
    sequenceNo: Number(row.sequence_no),
    rowNumber: Number(row.row_number),
    ...(row.source_id == null ? {} : { sourceId: String(row.source_id) }),
    contentHash: String(row.content_hash),
    action: String(row.action) as BulkImportAction,
    status: String(row.status) as BulkBatchItemStatus,
    values: (row.value_payload ?? {}) as Record<string, string>,
    issues: Array.isArray(row.issues) ? row.issues as BulkImportIssue[] : [],
    attempts: Number(row.attempts ?? 0),
    ...(row.mapping_status == null ? {} : { mappingStatus: String(row.mapping_status) as BulkBatchItemMappingStatus }),
    ...(row.mapped_payload == null ? {} : { mappedFields: row.mapped_payload as Record<string, unknown> }),
    ...(row.field_provenance == null ? {} : { fieldProvenance: row.field_provenance as Record<string, unknown> }),
    ...(row.mapping_issues == null ? {} : { mappingIssues: Array.isArray(row.mapping_issues) ? row.mapping_issues as Array<{ code: string; message: string; targetField?: string }> : [] }),
    ...(row.mapping_snapshot_sha256 == null ? {} : { mappingSnapshotSha256: String(row.mapping_snapshot_sha256).trim() }),
  };
}

function mapBatch(row: Record<string, unknown>, statusCounts: Partial<Record<BulkBatchItemStatus, number>> = {}): BulkBatchSummary {
  return {
    id: String(row.id),
    status: String(row.status) as BulkBatchStatus,
    sourceFileName: String(row.source_file_name),
    sourceFormat: String(row.source_format) as "CSV" | "XLSX",
    totalItems: Number(row.total_items),
    nextSequence: Number(row.next_sequence),
    chunkSize: Number(row.chunk_size),
    actionCounts: row.action_counts as Record<BulkImportAction, number>,
    statusCounts,
    ...(row.mapping_status == null ? {} : { mappingStatus: String(row.mapping_status) as BulkBatchMappingStatus }),
    ...(row.mapping_next_sequence == null ? {} : { mappingNextSequence: Number(row.mapping_next_sequence) }),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
    ...(row.completed_at == null ? {} : { completedAt: new Date(String(row.completed_at)).toISOString() }),
  };
}

/**
 * Owner-scoped persistence for offline bulk-import jobs.
 * It persists previews and a lease-protected cursor; it does not publish or mutate remote listings.
 */
export class PostgresBulkPublicationBatchStore {
  constructor(private readonly db: BulkBatchDb) {}

  async createBatch(input: CreateBulkBatchInput): Promise<CreateBulkBatchResult> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.createdByUserId)) {
      throw new Error("createdByUserId must be a valid employee UUID.");
    }
    const idempotencyKey = requiredText(input.idempotencyKey, "idempotencyKey", 160);
    if (idempotencyKey.length < 8) throw new Error("idempotencyKey must contain at least 8 characters.");
    const sourceFileName = requiredText(
      (input.sourceFileName.replace(/[\\/]/g, "/").split("/").pop() ?? "")
        .replace(/[\u0000-\u001f\u007f]/g, ""),
      "sourceFileName",
      180,
    );
    if (input.sourceFormat !== "CSV" && input.sourceFormat !== "XLSX") {
      throw new Error("sourceFormat must be CSV or XLSX.");
    }
    const sourceSha256 = sha256(input.sourceSha256, "sourceSha256");
    const batchFingerprint = sha256(input.batchFingerprint, "batchFingerprint");
    let sourceHeadersJson: string | null = null;
    let sourceHeaderFingerprint: string | null = null;
    if (input.sourceHeaders !== undefined) {
      if (!Array.isArray(input.sourceHeaders) || input.sourceHeaders.length < 1 || input.sourceHeaders.length > 128
        || input.sourceHeaders.some((header) => typeof header !== "string" || !header.trim() || header.length > 200)) {
        throw new Error("sourceHeaders must contain between 1 and 128 non-empty headers of at most 200 characters.");
      }
      const normalizedHeaders = input.sourceHeaders.map((header) => header.trim().normalize("NFKC").toLocaleLowerCase("en-US"));
      if (new Set(normalizedHeaders).size !== normalizedHeaders.length) {
        throw new Error("sourceHeaders contain duplicate normalized names.");
      }
      sourceHeadersJson = serializeJson(input.sourceHeaders, "sourceHeaders");
      sourceHeaderFingerprint = fingerprintBulkHeaders(input.sourceHeaders);
    }
    const chunkSize = input.chunkSize ?? 250;
    if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) {
      throw new Error("chunkSize must be an integer between 1 and 250.");
    }
    if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 9_000) {
      throw new Error("A bulk batch must contain between 1 and 9,000 items.");
    }

    const actionCounts: Record<BulkImportAction, number> = {
      CREATE: 0, UPDATE_CANDIDATE: 0, NOOP: 0, CONFLICT: 0,
    };
    const normalizedItems = input.items.map((item, index) => {
      if (!Number.isInteger(item.rowNumber) || item.rowNumber < 2) {
        throw new Error(`Invalid source row number at sequence ${index + 1}.`);
      }
      const action = item.action as BulkImportAction;
      if (!ACTIONS.includes(action)) throw new Error(`Invalid import action at sequence ${index + 1}.`);
      const contentHash = sha256(item.contentHash ?? "", `item ${index + 1} contentHash`);
      const valuesJson = serializeJson(item.values, `item ${index + 1} values`);
      const issuesJson = serializeJson(item.issues, `item ${index + 1} issues`);
      const values = JSON.parse(valuesJson) as Record<string, unknown>;
      const issues = JSON.parse(issuesJson) as unknown;
      if (!values || typeof values !== "object" || Array.isArray(values)
        || Object.values(values).some((value) => typeof value !== "string")) {
        throw new Error(`item ${index + 1} values must be an object containing only text values.`);
      }
      if (!Array.isArray(issues) || issues.some((issue) => !issue || typeof issue !== "object"
        || typeof (issue as Record<string, unknown>).code !== "string"
        || typeof (issue as Record<string, unknown>).message !== "string")) {
        throw new Error(`item ${index + 1} issues must be an array of code/message objects.`);
      }
      const sourceId = item.sourceId?.trim() || null;
      if (sourceId && sourceId.length > 240) throw new Error(`item ${index + 1} sourceId is too long.`);
      actionCounts[action] += 1;
      return {
        sequenceNo: index + 1,
        rowNumber: item.rowNumber,
        sourceId,
        contentHash,
        action,
        status: initialItemStatus(action),
        valuesJson,
        issuesJson,
      };
    });

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO bulk_publication_batches
          (created_by_user_id, idempotency_key, source_file_name, source_format,
           source_sha256, batch_fingerprint, status, total_items, action_counts, chunk_size,
           source_headers, source_header_fingerprint)
         VALUES ($1::uuid, $2, $3, $4, $5, $6, 'IMPORTED', $7, $8::jsonb, $9, $10::jsonb, $11)
         ON CONFLICT (created_by_user_id, idempotency_key) DO NOTHING
         RETURNING id::text, status, total_items`,
        [input.createdByUserId, idempotencyKey, sourceFileName, input.sourceFormat,
         sourceSha256, batchFingerprint, normalizedItems.length, JSON.stringify(actionCounts), chunkSize,
         sourceHeadersJson, sourceHeaderFingerprint],
      );

      if (!inserted.rows[0]) {
        const existing = await client.query(
          `SELECT id::text, status, total_items, source_format, batch_fingerprint, source_sha256, source_header_fingerprint
           FROM bulk_publication_batches
           WHERE created_by_user_id=$1::uuid AND idempotency_key=$2
           FOR UPDATE`,
          [input.createdByUserId, idempotencyKey],
        );
        const row = existing.rows[0];
        if (!row) throw new Error("Idempotent batch record could not be resolved.");
        if (String(row.batch_fingerprint) !== batchFingerprint || String(row.source_sha256) !== sourceSha256
          || String(row.source_format) !== input.sourceFormat || Number(row.total_items) !== normalizedItems.length
          || (row.source_header_fingerprint == null ? null : String(row.source_header_fingerprint).trim()) !== sourceHeaderFingerprint) {
          throw new Error("Idempotency key was already used for a different source batch.");
        }
        await client.query("COMMIT");
        return {
          batchId: String(row.id),
          created: false,
          status: String(row.status) as BulkBatchStatus,
          totalItems: Number(row.total_items),
          actionCounts,
        };
      }

      const batchId = String(inserted.rows[0].id);
      for (let offset = 0; offset < normalizedItems.length; offset += 250) {
        const chunk = normalizedItems.slice(offset, offset + 250).map((item) => ({
          sequence_no: item.sequenceNo,
          row_number: item.rowNumber,
          source_id: item.sourceId,
          content_hash: item.contentHash,
          action: item.action,
          status: item.status,
          value_payload: JSON.parse(item.valuesJson),
          issues: JSON.parse(item.issuesJson),
        }));
        await client.query(
          `INSERT INTO bulk_publication_batch_items
            (batch_id, sequence_no, row_number, source_id, content_hash, action, status, value_payload, issues)
           SELECT $1::uuid, item.sequence_no, item.row_number, item.source_id, item.content_hash,
                  item.action, item.status, item.value_payload, item.issues
           FROM jsonb_to_recordset($2::jsonb) AS item(
             sequence_no integer, row_number integer, source_id text, content_hash text,
             action text, status text, value_payload jsonb, issues jsonb
           )`,
          [batchId, JSON.stringify(chunk)],
        );
      }
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
         VALUES ($1::uuid, $2::uuid, 'BATCH_IMPORTED', $3::jsonb)`,
        [batchId, input.createdByUserId, JSON.stringify({ totalItems: normalizedItems.length, actionCounts, sourceFormat: input.sourceFormat })],
      );
      await client.query("COMMIT");
      return {
        batchId,
        created: true,
        status: "IMPORTED",
        totalItems: normalizedItems.length,
        actionCounts,
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async getBatch(batchId: string, userId: string): Promise<BulkBatchSummary | undefined> {
    const result = await this.db.query(
      `SELECT * FROM bulk_publication_batches
       WHERE id=$1::uuid AND created_by_user_id=$2::uuid`,
      [batchId, userId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const counts = await this.db.query(
      `SELECT status, COUNT(*)::int AS count
       FROM bulk_publication_batch_items
       WHERE batch_id=$1::uuid
       GROUP BY status`,
      [batchId],
    );
    const statusCounts: Partial<Record<BulkBatchItemStatus, number>> = {};
    for (const item of counts.rows) statusCounts[String(item.status) as BulkBatchItemStatus] = Number(item.count);
    const mappingCountsResult = await this.db.query(
      `SELECT mapping_status, COUNT(*)::int AS count
       FROM bulk_publication_batch_items
       WHERE batch_id=$1::uuid
       GROUP BY mapping_status`,
      [batchId],
    );
    const mappingCounts: Partial<Record<BulkBatchItemMappingStatus, number>> = {};
    for (const item of mappingCountsResult.rows) {
      mappingCounts[String(item.mapping_status) as BulkBatchItemMappingStatus] = Number(item.count);
    }
    return { ...mapBatch(row, statusCounts), mappingCounts };
  }

  async listBatches(userId: string, limit = 50): Promise<BulkBatchSummary[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("limit must be between 1 and 100.");
    const result = await this.db.query(
      `SELECT * FROM bulk_publication_batches
       WHERE created_by_user_id=$1::uuid
       ORDER BY created_at DESC, id DESC LIMIT $2`,
      [userId, limit],
    );
    return result.rows.map((row) => mapBatch(row));
  }

  async listItems(input: {
    batchId: string;
    userId: string;
    afterSequence?: number;
    limit?: number;
  }): Promise<BulkBatchItemRecord[]> {
    const afterSequence = input.afterSequence ?? 0;
    const limit = input.limit ?? 250;
    if (!Number.isInteger(afterSequence) || afterSequence < 0) throw new Error("afterSequence must be a non-negative integer.");
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("limit must be between 1 and 500.");
    const result = await this.db.query(
      `SELECT item.* FROM bulk_publication_batch_items item
       INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
       WHERE item.batch_id=$1::uuid AND batch.created_by_user_id=$2::uuid
         AND item.sequence_no>$3
       ORDER BY item.sequence_no LIMIT $4`,
      [input.batchId, input.userId, afterSequence, limit],
    );
    return result.rows.map(mapItem);
  }

  async queueBatch(batchId: string, userId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `UPDATE bulk_publication_batches
         SET status='QUEUED', updated_at=now()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid AND status IN ('IMPORTED','PAUSED')
         RETURNING id::text`,
        [batchId, userId],
      );
      if (!result.rows[0]) {
        const current = await client.query(
          `SELECT status FROM bulk_publication_batches
           WHERE id=$1::uuid AND created_by_user_id=$2::uuid`,
          [batchId, userId],
        );
        const status = current.rows[0]?.status;
        await client.query("COMMIT");
        return status === "QUEUED" || status === "RUNNING";
      }
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type)
         VALUES ($1::uuid, $2::uuid, 'BATCH_QUEUED')`,
        [batchId, userId],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async pauseBatch(batchId: string, userId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT status, lease_token::text FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid FOR UPDATE`,
        [batchId, userId],
      );
      const row = locked.rows[0];
      if (!row) {
        await client.query("COMMIT");
        return false;
      }
      if (row.status === "PAUSED") {
        await client.query("COMMIT");
        return true;
      }
      if (row.status !== "QUEUED" && row.status !== "RUNNING") {
        await client.query("COMMIT");
        return false;
      }
      if (row.lease_token) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET status='PENDING', claim_token=NULL, lease_expires_at=NULL, updated_at=now()
           WHERE batch_id=$1::uuid AND claim_token=$2::uuid AND status='PROCESSING'`,
          [batchId, row.lease_token],
        );
      }
      await client.query(
        `UPDATE bulk_publication_batches
         SET status='PAUSED', lease_token=NULL, lease_expires_at=NULL, updated_at=now()
         WHERE id=$1::uuid`,
        [batchId],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
         VALUES ($1::uuid, $2::uuid, 'BATCH_PAUSED', '{}'::jsonb)`,
        [batchId, userId],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async listRunnableBatches(limit = 10): Promise<Array<{ batchId: string; userId: string }>> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
      throw new Error("limit must be between 1 and 50.");
    }
    const result = await this.db.query(
      `SELECT id::text AS batch_id, created_by_user_id::text AS user_id
       FROM bulk_publication_batches
       WHERE status IN ('QUEUED','RUNNING')
         AND (lease_token IS NULL OR lease_expires_at <= now())
       ORDER BY updated_at ASC, id ASC
       LIMIT $1`,
      [limit],
    );
    return result.rows.map((row) => ({
      batchId: String(row.batch_id),
      userId: String(row.user_id),
    }));
  }

  async claimNextChunk(input: {
    batchId: string;
    userId: string;
    chunkSize?: number;
    leaseSeconds?: number;
  }): Promise<ClaimedBulkBatchChunk | undefined> {
    const requestedChunkSize = input.chunkSize;
    const leaseSeconds = input.leaseSeconds ?? 300;
    if (requestedChunkSize !== undefined
      && (!Number.isInteger(requestedChunkSize) || requestedChunkSize < 1 || requestedChunkSize > 250)) {
      throw new Error("chunkSize must be between 1 and 250.");
    }
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) throw new Error("leaseSeconds must be between 30 and 900.");

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT id::text, status, total_items, next_sequence, lease_token::text,
                lease_expires_at, chunk_size, (lease_expires_at > now()) AS lease_active
         FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
         FOR UPDATE`,
        [input.batchId, input.userId],
      );
      const batch = locked.rows[0];
      if (!batch || (batch.status !== "QUEUED" && batch.status !== "RUNNING")) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.lease_token && batch.lease_active === true) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.lease_token) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET status='PENDING', claim_token=NULL, lease_expires_at=NULL, updated_at=now()
           WHERE batch_id=$1::uuid AND claim_token=$2::uuid AND status='PROCESSING'`,
          [input.batchId, batch.lease_token],
        );
      }

      const pending = await client.query(
        `SELECT id::text, sequence_no, row_number, source_id, content_hash,
                action, status, value_payload, issues, attempts
         FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND status='PENDING' AND sequence_no >= $2
         ORDER BY sequence_no
         LIMIT $3
         FOR UPDATE`,
        [input.batchId, Number(batch.next_sequence), requestedChunkSize ?? Number(batch.chunk_size)],
      );
      if (pending.rows.length === 0) {
        await client.query(
          `UPDATE bulk_publication_batches
           SET status='COMPLETED', next_sequence=total_items+1,
               lease_token=NULL, lease_expires_at=NULL,
               completed_at=COALESCE(completed_at, now()), updated_at=now()
           WHERE id=$1::uuid`,
          [input.batchId],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type)
           VALUES ($1::uuid, $2::uuid, 'BATCH_COMPLETED')`,
          [input.batchId, input.userId],
        );
        await client.query("COMMIT");
        return undefined;
      }

      const leaseToken = randomUUID();
      const itemIds = pending.rows.map((row) => String(row.id));
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET status='PROCESSING', attempts=attempts+1, claim_token=$2::uuid,
             lease_expires_at=now()+($3::int * interval '1 second'), updated_at=now()
         WHERE batch_id=$1::uuid AND id=ANY($4::uuid[])`,
        [input.batchId, leaseToken, leaseSeconds, itemIds],
      );
      const batchLease = await client.query(
        `UPDATE bulk_publication_batches
         SET status='RUNNING', lease_token=$2::uuid,
             lease_expires_at=now()+($3::int * interval '1 second'),
             started_at=COALESCE(started_at, now()), updated_at=now()
         WHERE id=$1::uuid
         RETURNING lease_expires_at::text`,
        [input.batchId, leaseToken, leaseSeconds],
      );
      const leaseExpiresAt = new Date(String(batchLease.rows[0]?.lease_expires_at)).toISOString();
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
         VALUES ($1::uuid, $2::uuid, 'CHUNK_CLAIMED', $3::jsonb)`,
        [input.batchId, input.userId, JSON.stringify({ sequenceNos: pending.rows.map((row) => Number(row.sequence_no)), leaseExpiresAt })],
      );
      await client.query("COMMIT");
      return {
        batchId: input.batchId,
        leaseToken,
        leaseExpiresAt,
        items: pending.rows.map((row) => ({
          ...mapItem(row),
          status: "PROCESSING",
          attempts: Number(row.attempts ?? 0) + 1,
        })),
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async completeChunk(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    results: readonly BulkBatchItemCompletion[];
  }): Promise<{ completedItems: number; nextSequence: number; batchStatus: BulkBatchStatus }> {
    if (!/^[0-9a-f-]{36}$/i.test(input.leaseToken)) throw new Error("leaseToken must be a UUID.");
    if (!Array.isArray(input.results) || input.results.length < 1 || input.results.length > 250) {
      throw new Error("A completed chunk must contain between 1 and 250 results.");
    }
    const ids = new Set<string>();
    for (const result of input.results) {
      if (!/^[0-9a-f-]{36}$/i.test(result.itemId) || ids.has(result.itemId)) {
        throw new Error("Chunk results must contain unique item UUIDs.");
      }
      ids.add(result.itemId);
      if (!["READY", "NEEDS_REVIEW", "BLOCKED", "FAILED"].includes(result.status)) {
        throw new Error("Invalid terminal bulk item status.");
      }
      if (result.errorCode && result.errorCode.length > 120) throw new Error("errorCode is too long.");
      serializeJson(result.issues ?? [], "item issues");
    }

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT id::text, total_items FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status='RUNNING' AND lease_token=$3::uuid
           AND lease_expires_at>now()
         FOR UPDATE`,
        [input.batchId, input.userId, input.leaseToken],
      );
      const batch = locked.rows[0];
      if (!batch) throw new Error("Chunk lease is stale, expired or not owned by this employee.");
      const claimed = await client.query(
        `SELECT id::text FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND claim_token=$2::uuid AND status='PROCESSING'
         FOR UPDATE`,
        [input.batchId, input.leaseToken],
      );
      const claimedIds = new Set(claimed.rows.map((row) => String(row.id)));
      if (claimedIds.size !== ids.size || [...ids].some((id) => !claimedIds.has(id))) {
        throw new Error("Chunk completion must include every and only item claimed by this lease.");
      }

      for (const result of input.results) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET status=$3, issues=$4::jsonb, last_error_code=$5,
               claim_token=NULL, lease_expires_at=NULL,
               processed_at=now(), updated_at=now()
           WHERE id=$1::uuid AND batch_id=$2::uuid AND claim_token=$6::uuid`,
          [result.itemId, input.batchId, result.status, JSON.stringify(result.issues ?? []),
           result.errorCode ?? null, input.leaseToken],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id, item_id, actor_user_id, event_type, payload)
           VALUES ($1::uuid, $2::uuid, $3::uuid, 'ITEM_COMPLETED', $4::jsonb)`,
          [input.batchId, result.itemId, input.userId, JSON.stringify({ status: result.status, errorCode: result.errorCode ?? null })],
        );
      }

      const cursor = await client.query(
        `SELECT MIN(sequence_no) FILTER (WHERE status IN ('PENDING','PROCESSING'))::int AS next_sequence,
                COUNT(*) FILTER (WHERE status IN ('PENDING','PROCESSING'))::int AS remaining
         FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
        [input.batchId],
      );
      const remaining = Number(cursor.rows[0]?.remaining ?? 0);
      const nextSequence = cursor.rows[0]?.next_sequence == null
        ? Number(batch.total_items) + 1
        : Number(cursor.rows[0].next_sequence);
      const batchStatus: BulkBatchStatus = remaining === 0 ? "COMPLETED" : "QUEUED";
      await client.query(
        `UPDATE bulk_publication_batches
         SET status=$2, next_sequence=$3, lease_token=NULL, lease_expires_at=NULL,
             completed_at=CASE WHEN $2='COMPLETED' THEN COALESCE(completed_at, now()) ELSE NULL END,
             updated_at=now()
         WHERE id=$1::uuid`,
        [input.batchId, batchStatus, nextSequence],
      );
      if (batchStatus === "COMPLETED") {
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
           VALUES ($1::uuid, $2::uuid, 'BATCH_COMPLETED', $3::jsonb)`,
          [input.batchId, input.userId, JSON.stringify({ totalItems: Number(batch.total_items) })],
        );
      }
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id, actor_user_id, event_type, payload)
         VALUES ($1::uuid, $2::uuid, 'CHUNK_COMPLETED', $3::jsonb)`,
        [input.batchId, input.userId, JSON.stringify({ completedItems: input.results.length, nextSequence, remaining })],
      );
      await client.query("COMMIT");
      return { completedItems: input.results.length, nextSequence, batchStatus };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }
}
