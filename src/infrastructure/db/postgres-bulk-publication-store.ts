import { randomUUID } from "node:crypto";
import type { BulkImportPlan } from "../../application/bulk-publication/csv-import.js";

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
}
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<{
    query(sql: string, params?: unknown[]): Promise<QueryResult>;
    release(): void;
  }>;
}

export type BulkBatchFormat = "CSV" | "XLSX";
export type BulkBatchStatus =
  | "IMPORTED" | "QUEUED" | "RUNNING" | "PAUSED"
  | "COMPLETED" | "FAILED" | "CANCELLED";
export type BulkItemStatus =
  | "PENDING" | "PROCESSING" | "READY" | "NEEDS_REVIEW"
  | "BLOCKED" | "NOOP" | "FAILED";

export interface CreateBulkBatchInput {
  ownerUserId: string;
  idempotencyKey: string;
  sourceFileName: string;
  sourceFormat: BulkBatchFormat;
  sourceSha256: string;
  plan: BulkImportPlan;
  chunkSize?: number;
}

export interface BulkBatchSummary {
  id: string;
  status: BulkBatchStatus;
  totalItems: number;
  nextSequence: number;
  counts: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface ClaimedBulkItem {
  id: string;
  sequence: number;
  rowNumber: number;
  sourceId?: string;
  action: "CREATE" | "UPDATE_CANDIDATE" | "NOOP" | "CONFLICT";
  values: Record<string, string>;
  issues: Array<{ code: string; message: string }>;
  contentHash: string;
}

export interface BulkItemOutcome {
  itemId: string;
  status: Exclude<BulkItemStatus, "PENDING" | "PROCESSING">;
  issues?: readonly { code: string; message: string }[];
  errorCode?: string;
}

function requiredText(value: string, field: string, max: number): string {
  const result = value.trim();
  if (!result || result.length > max) throw new Error(field + " is invalid.");
  return result;
}
function assertSha256(value: string, field: string): void {
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error(field + " must be a lowercase SHA-256 digest.");
}
function json(value: unknown): string {
  const result = JSON.stringify(value);
  if (result === undefined) throw new Error("Bulk batch payload must be JSON serializable.");
  return result;
}
function iso(value: unknown): string {
  return new Date(String(value)).toISOString();
}

/**
 * Owner-scoped persistence for offline bulk imports. It stores a preview and
 * resumable work state only; it never creates/updates property or Avito records.
 */
export class PostgresBulkPublicationStore {
  constructor(private readonly db: DbClient) {}

  async createImportedBatch(input: CreateBulkBatchInput): Promise<{ id: string; created: boolean }> {
    const owner = requiredText(input.ownerUserId, "ownerUserId", 80);
    const idempotencyKey = requiredText(input.idempotencyKey, "idempotencyKey", 160);
    const fileName = requiredText(input.sourceFileName, "sourceFileName", 180);
    assertSha256(input.sourceSha256, "sourceSha256");
    assertSha256(input.plan.batchFingerprint, "batchFingerprint");
    if (input.plan.items.length < 1 || input.plan.items.length > 9000) {
      throw new Error("A bulk batch must contain between 1 and 9,000 rows.");
    }
    const chunkSize = input.chunkSize ?? 250;
    if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 250) {
      throw new Error("chunkSize must be an integer between 1 and 250.");
    }

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const inserted = await client.query(
        `INSERT INTO bulk_publication_batches
          (created_by_user_id,idempotency_key,source_file_name,source_format,source_sha256,
           batch_fingerprint,status,total_items,action_counts,chunk_size)
         VALUES ($1::uuid,$2,$3,$4,$5,$6,'IMPORTED',$7,$8::jsonb,$9)
         ON CONFLICT (created_by_user_id,idempotency_key) DO NOTHING
         RETURNING id`,
        [owner,idempotencyKey,fileName,input.sourceFormat,input.sourceSha256,
         input.plan.batchFingerprint,input.plan.items.length,json(input.plan.counts),chunkSize],
      );
      if (!inserted.rows[0]) {
        const previous = await client.query(
          `SELECT id,source_sha256,batch_fingerprint,source_format,total_items
           FROM bulk_publication_batches
           WHERE created_by_user_id=$1::uuid AND idempotency_key=$2
           FOR UPDATE`,
          [owner,idempotencyKey],
        );
        const row = previous.rows[0];
        if (!row) throw new Error("Idempotent bulk batch lookup failed.");
        if (row.source_sha256 !== input.sourceSha256
          || row.batch_fingerprint !== input.plan.batchFingerprint
          || row.source_format !== input.sourceFormat
          || Number(row.total_items) !== input.plan.items.length) {
          throw new Error("Idempotency key was already used for a different source batch.");
        }
        await client.query("COMMIT");
        return { id: String(row.id), created: false };
      }

      const batchId = String(inserted.rows[0].id);
      for (let offset = 0; offset < input.plan.items.length; offset += chunkSize) {
        const slice = input.plan.items.slice(offset, offset + chunkSize);
        const values: unknown[] = [];
        const tuples = slice.map((item, index) => {
          const base = index * 9;
          const status: BulkItemStatus = item.action === "CONFLICT"
            ? "BLOCKED" : item.action === "NOOP" ? "NOOP" : "PENDING";
          values.push(
            batchId,offset + index + 1,item.rowNumber,item.sourceId ?? null,
            item.contentHash ?? "0".repeat(64),item.action,status,
            json(item.values),json(item.issues),
          );
          return `($${base+1}::uuid,$${base+2},$${base+3},$${base+4},$${base+5},$${base+6},$${base+7},$${base+8}::jsonb,$${base+9}::jsonb)`;
        });
        await client.query(
          `INSERT INTO bulk_publication_batch_items
            (batch_id,sequence_no,row_number,source_id,content_hash,action,status,value_payload,issues)
           VALUES ${tuples.join(",")}`,
          values,
        );
      }
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES($1::uuid,$2::uuid,'BATCH_IMPORTED',$3::jsonb)`,
        [batchId,owner,json({ totalItems: input.plan.items.length, sourceFormat: input.sourceFormat,
          batchFingerprint: input.plan.batchFingerprint })],
      );
      await client.query("COMMIT");
      return { id: batchId, created: true };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async listBatches(ownerUserId: string, limit = 50): Promise<BulkBatchSummary[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("limit must be 1..100");
    const result = await this.db.query(
      `SELECT b.id,b.status,b.total_items,b.next_sequence,b.created_at,b.updated_at,
        COALESCE(jsonb_object_agg(i.status,i.status_count) FILTER (WHERE i.status IS NOT NULL),'{}'::jsonb) AS counts
       FROM bulk_publication_batches b
       LEFT JOIN (
         SELECT batch_id,status,COUNT(*)::int AS status_count
         FROM bulk_publication_batch_items GROUP BY batch_id,status
       ) i ON i.batch_id=b.id
       WHERE b.created_by_user_id=$1::uuid
       GROUP BY b.id
       ORDER BY b.created_at DESC,b.id DESC LIMIT $2`,
      [ownerUserId,limit],
    );
    return result.rows.map((row) => ({
      id:String(row.id),status:row.status as BulkBatchStatus,totalItems:Number(row.total_items),
      nextSequence:Number(row.next_sequence),counts:(row.counts ?? {}) as Record<string,number>,
      createdAt:iso(row.created_at),updatedAt:iso(row.updated_at),
    }));
  }

  async getBatch(ownerUserId: string, batchId: string): Promise<{
    batch: BulkBatchSummary;
    items: Array<ClaimedBulkItem & { status: BulkItemStatus }>;
  } | undefined> {
    const result = await this.db.query(
      `SELECT b.id,b.status,b.total_items,b.next_sequence,b.created_at,b.updated_at,
        COALESCE((SELECT jsonb_object_agg(x.status,x.n) FROM
          (SELECT status,COUNT(*)::int AS n FROM bulk_publication_batch_items
           WHERE batch_id=b.id GROUP BY status) x),'{}'::jsonb) AS counts
       FROM bulk_publication_batches b
       WHERE b.id=$1::uuid AND b.created_by_user_id=$2::uuid`,
      [batchId,ownerUserId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    const itemsResult = await this.db.query(
      `SELECT id,sequence_no,row_number,source_id,action,status,value_payload,issues,content_hash
       FROM bulk_publication_batch_items
       WHERE batch_id=$1::uuid ORDER BY sequence_no LIMIT 9000`,
      [batchId],
    );
    return {
      batch:{
        id:String(row.id),status:row.status as BulkBatchStatus,totalItems:Number(row.total_items),
        nextSequence:Number(row.next_sequence),counts:(row.counts ?? {}) as Record<string,number>,
        createdAt:iso(row.created_at),updatedAt:iso(row.updated_at),
      },
      items:itemsResult.rows.map((item)=>({
        id:String(item.id),sequence:Number(item.sequence_no),rowNumber:Number(item.row_number),
        ...(item.source_id == null ? {} : {sourceId:String(item.source_id)}),
        action:item.action as ClaimedBulkItem["action"],status:item.status as BulkItemStatus,
        values:(item.value_payload ?? {}) as Record<string,string>,
        issues:(item.issues ?? []) as Array<{code:string;message:string}>,
        contentHash:String(item.content_hash),
      })),
    };
  }

  /** Claim one bounded chunk. An expired lease is safely returned to PENDING first. */
  async claimNextChunk(ownerUserId: string,batchId: string,leaseSeconds = 120): Promise<{
    leaseToken: string;
    items: ClaimedBulkItem[];
  } | undefined> {
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 900) {
      throw new Error("leaseSeconds must be between 15 and 900.");
    }
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT id,status,chunk_size,lease_token,lease_expires_at
         FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
         FOR UPDATE`,
        [batchId,ownerUserId],
      );
      const batch = locked.rows[0];
      if (!batch || ["COMPLETED","FAILED","CANCELLED","PAUSED"].includes(String(batch.status))) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.lease_token && batch.lease_expires_at
        && new Date(String(batch.lease_expires_at)).getTime() > Date.now()) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.lease_token) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET status='PENDING',claim_token=NULL,lease_expires_at=NULL,updated_at=now()
           WHERE batch_id=$1::uuid AND status='PROCESSING' AND claim_token=$2::uuid`,
          [batchId,batch.lease_token],
        );
      }
      const token = randomUUID();
      const claimed = await client.query(
        `WITH candidates AS (
           SELECT id FROM bulk_publication_batch_items
           WHERE batch_id=$1::uuid AND status='PENDING'
           ORDER BY sequence_no
           LIMIT $2
           FOR UPDATE SKIP LOCKED
         )
         UPDATE bulk_publication_batch_items i
         SET status='PROCESSING',claim_token=$3::uuid,
             lease_expires_at=now()+($4::int * interval '1 second'),
             attempts=attempts+1,updated_at=now()
         FROM candidates c WHERE i.id=c.id
         RETURNING i.id,i.sequence_no,i.row_number,i.source_id,i.action,
                   i.value_payload,i.issues,i.content_hash`,
        [batchId,Number(batch.chunk_size),token,leaseSeconds],
      );
      if (!claimed.rows.length) {
        const remaining = await client.query(
          `SELECT COUNT(*)::int AS n FROM bulk_publication_batch_items
           WHERE batch_id=$1::uuid AND status IN ('PENDING','PROCESSING')`,
          [batchId],
        );
        const done = Number(remaining.rows[0]?.n ?? 0) === 0;
        await client.query(
          `UPDATE bulk_publication_batches
           SET status=$2,lease_token=NULL,lease_expires_at=NULL,
               next_sequence=total_items+1,completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE completed_at END,
               updated_at=now()
           WHERE id=$1::uuid`,
          [batchId,done ? "COMPLETED" : "QUEUED"],
        );
        await client.query("COMMIT");
        return undefined;
      }
      await client.query(
        `UPDATE bulk_publication_batches
         SET status='RUNNING',lease_token=$2::uuid,
             lease_expires_at=now()+($3::int * interval '1 second'),
             started_at=COALESCE(started_at,now()),updated_at=now()
         WHERE id=$1::uuid`,
        [batchId,token,leaseSeconds],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES($1::uuid,$2::uuid,'CHUNK_CLAIMED',$3::jsonb)`,
        [batchId,ownerUserId,json({ leaseToken:token,itemCount:claimed.rows.length,
          firstSequence:Math.min(...claimed.rows.map((x)=>Number(x.sequence_no))),
          lastSequence:Math.max(...claimed.rows.map((x)=>Number(x.sequence_no))) })],
      );
      await client.query("COMMIT");
      return {
        leaseToken:token,
        items:claimed.rows.map((item)=>({
          id:String(item.id),sequence:Number(item.sequence_no),rowNumber:Number(item.row_number),
          ...(item.source_id == null ? {} : {sourceId:String(item.source_id)}),
          action:item.action as ClaimedBulkItem["action"],
          values:(item.value_payload ?? {}) as Record<string,string>,
          issues:(item.issues ?? []) as Array<{code:string;message:string}>,
          contentHash:String(item.content_hash),
        })),
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** Complete only rows held by the current lease; stale workers cannot overwrite a retry. */
  async completeClaimedItems(ownerUserId:string,batchId:string,leaseToken:string,
    outcomes:readonly BulkItemOutcome[]):Promise<{accepted:number;remaining:number;status:BulkBatchStatus}> {
    if (!outcomes.length || outcomes.length>250) throw new Error("A completion must contain 1..250 item outcomes.");
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const batch=await client.query(
        `SELECT id,lease_token FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid FOR UPDATE`,
        [batchId,ownerUserId],
      );
      if (!batch.rows[0] || String(batch.rows[0].lease_token)!==leaseToken) {
        throw new Error("Bulk batch lease is no longer owned by this worker.");
      }
      let accepted=0;
      for (const outcome of outcomes) {
        const updated=await client.query(
          `UPDATE bulk_publication_batch_items
           SET status=$4,issues=$5::jsonb,last_error_code=$6,
               claim_token=NULL,lease_expires_at=NULL,processed_at=now(),updated_at=now()
           WHERE id=$1::uuid AND batch_id=$2::uuid AND claim_token=$3::uuid AND status='PROCESSING'
           RETURNING id`,
          [outcome.itemId,batchId,leaseToken,outcome.status,json(outcome.issues ?? []),outcome.errorCode ?? null],
        );
        if (updated.rows.length) accepted+=1;
        else throw new Error("One or more outcomes do not belong to the active chunk lease.");
      }
      // Any rows in this chunk that did not receive an outcome return to PENDING.
      // This prevents a partial response from stranding PROCESSING rows after the lease is released.
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET status='PENDING',claim_token=NULL,lease_expires_at=NULL,updated_at=now()
         WHERE batch_id=$1::uuid AND status='PROCESSING' AND claim_token=$2::uuid`,
        [batchId,leaseToken],
      );
      const state=await client.query(
        `SELECT
          COUNT(*) FILTER (WHERE status IN ('PENDING','PROCESSING'))::int AS remaining,
          MIN(sequence_no) FILTER (WHERE status IN ('PENDING','PROCESSING'))::int AS next_sequence,
          COUNT(*) FILTER (WHERE status='PROCESSING' AND claim_token=$2::uuid)::int AS leased
         FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
        [batchId,leaseToken],
      );
      const remaining=Number(state.rows[0]?.remaining ?? 0);
      const status:BulkBatchStatus=remaining===0?"COMPLETED":"QUEUED";
      await client.query(
        `UPDATE bulk_publication_batches
         SET status=$2,next_sequence=COALESCE($3,total_items+1),
             lease_token=NULL,lease_expires_at=NULL,
             completed_at=CASE WHEN $2='COMPLETED' THEN now() ELSE completed_at END,
             updated_at=now()
         WHERE id=$1::uuid`,
        [batchId,status,state.rows[0]?.next_sequence ?? null],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES($1::uuid,$2::uuid,'CHUNK_COMPLETED',$3::jsonb)`,
        [batchId,ownerUserId,json({leaseToken,accepted,remaining,status})],
      );
      await client.query("COMMIT");
      return {accepted,remaining,status};
    } catch(error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async pauseBatch(ownerUserId:string,batchId:string):Promise<boolean> {
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const result=await client.query(
        `UPDATE bulk_publication_batches
         SET status='PAUSED',lease_token=NULL,lease_expires_at=NULL,updated_at=now()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status IN ('IMPORTED','QUEUED','RUNNING')
         RETURNING id`,
        [batchId,ownerUserId],
      );
      if (!result.rows.length) { await client.query("ROLLBACK"); return false; }
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET status='PENDING',claim_token=NULL,lease_expires_at=NULL,updated_at=now()
         WHERE batch_id=$1::uuid AND status='PROCESSING'`,
        [batchId],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type)
         VALUES($1::uuid,$2::uuid,'BATCH_PAUSED')`,
        [batchId,ownerUserId],
      );
      await client.query("COMMIT");
      return true;
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  async resumeBatch(ownerUserId:string,batchId:string):Promise<boolean> {
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const result=await client.query(
        `UPDATE bulk_publication_batches
         SET status='QUEUED',updated_at=now()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid AND status='PAUSED'
         RETURNING id`,
        [batchId,ownerUserId],
      );
      if (!result.rows.length) { await client.query("ROLLBACK"); return false; }
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET status='PENDING',claim_token=NULL,lease_expires_at=NULL,updated_at=now()
         WHERE batch_id=$1::uuid AND status='PROCESSING'`,
        [batchId],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type)
         VALUES($1::uuid,$2::uuid,'BATCH_RESUMED')`,
        [batchId,ownerUserId],
      );
      await client.query("COMMIT");
      return true;
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
}
