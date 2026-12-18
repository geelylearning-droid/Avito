import { BulkPreparationAuthorizationError, BulkPreparationIdentityConflictError, BulkPreparationLeaseLostError, type BulkPreparationPersistenceContext } from "../../application/bulk-publication/preparation-contract.js";
import { randomUUID } from "node:crypto";
import type { BulkBatchDb } from "./postgres-bulk-publication-batch-store.js";

export type BulkPreparationItemStatus =
  | "PENDING" | "PROCESSING" | "GENERATED_NEEDS_REVIEW" | "BLOCKED" | "FAILED" | "SKIPPED";

export interface BulkPreparationItem {
  id: string;
  sequenceNo: number;
  rowNumber: number;
  sourceId?: string;
  sourceNamespace?: string;
  mappingSnapshotVerified?: boolean;
  claimToken?: string;
  action: string;
  sourceStatus: string;
  mappingStatus: string;
  mappedFields: Record<string, unknown>;
  fieldProvenance: Record<string, unknown>;
  mappingIssues: Array<{ code: string; message: string; targetField?: string }>;
  mappingSnapshotSha256?: string;
  attempts: number;
}

export interface ClaimedBulkPreparationChunk {
  batchId: string;
  userId: string;
  leaseToken: string;
  leaseExpiresAt: string;
  items: readonly BulkPreparationItem[];
}

export interface BulkPreparationItemCompletion {
  itemId: string;
  status: "GENERATED_NEEDS_REVIEW" | "BLOCKED" | "FAILED";
  result?: Record<string, unknown>;
  issues?: readonly { code: string; message: string }[];
  errorCode?: string;
}

export interface BulkPreparationProgress {
  batchId: string;
  status: string;
  totalItems: number;
  nextSequence: number;
  counts: Partial<Record<BulkPreparationItemStatus, number>>;
}

function json(value: unknown): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error("Preparation payload must be JSON serializable.");
  return serialized;
}

function mapItem(row: Record<string, unknown>): BulkPreparationItem {
  return {
    id: String(row.id),
    sequenceNo: Number(row.sequence_no),
    rowNumber: Number(row.row_number),
    ...(row.source_id == null ? {} : { sourceId: String(row.source_id) }),
    action: String(row.action),
    sourceStatus: String(row.status),
    mappingStatus: String(row.mapping_status),
    mappedFields: row.mapped_payload as Record<string, unknown>,
    fieldProvenance: row.field_provenance as Record<string, unknown>,
    mappingIssues: Array.isArray(row.mapping_issues)
      ? row.mapping_issues as Array<{ code: string; message: string; targetField?: string }>
      : [],
    ...(row.mapping_snapshot_sha256 == null ? {} : { mappingSnapshotSha256: String(row.mapping_snapshot_sha256).trim() }),
    ...(row.source_namespace == null ? {} : { sourceNamespace: String(row.source_namespace).trim() }),
    mappingSnapshotVerified: row.snapshot_valid === true,
    attempts: Number(row.preparation_attempts ?? 0),
  };
}

/**
 * Resumable preparation is a separate stage on the existing bulk batch ledger.
 * It deliberately does not create another queue, mutate Property rows or publish listings.
 */
export class PostgresBulkPublicationPreparationStore {
  constructor(private readonly db: BulkBatchDb) {}

  async queuePreparation(batchId: string, userId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const employee = await client.query(
        `SELECT id,role FROM content_studio_users
         WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
         FOR SHARE`,
        [userId],
      );
      const role = employee.rows[0]?.role;
      if (!role) {
        await client.query("COMMIT");
        return false;
      }
      // Preflight current property grants before taking the batch lock. The
      // identity binder and final content save re-check the grant under locks
      // immediately before binding/generation, so revocation after queue is safe.
      if (String(role) === "reviewer") {
        const candidates = await client.query(
          `SELECT DISTINCT item.mapped_payload->>'verifiedPropertyId' AS property_id
           FROM bulk_publication_batch_items item
           INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
           WHERE item.batch_id=$1::uuid AND batch.created_by_user_id=$2::uuid
             AND batch.status='COMPLETED' AND batch.mapping_status='COMPLETED'
             AND item.status='NEEDS_REVIEW' AND item.mapping_status='APPLIED'
             AND item.source_id IS NOT NULL
             AND item.mapped_payload->>'sourceId'=item.source_id
             AND NULLIF(item.mapped_payload->>'verifiedPropertyId','') IS NOT NULL
           ORDER BY property_id`,
          [batchId,userId],
        );
        const propertyIds = [...new Set(candidates.rows
          .map(row => String(row.property_id ?? "").trim().toLowerCase())
          .filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)))].sort();
        if (propertyIds.length) {
          const grants = await client.query(
            `SELECT property_id::text AS property_id
             FROM content_studio_property_grants
             WHERE user_id=$1::uuid AND property_id=ANY($2::uuid[])
             ORDER BY property_id FOR SHARE`,
            [userId,propertyIds],
          );
          const granted = new Set(grants.rows.map(row => String(row.property_id).toLowerCase()));
          if (propertyIds.some(propertyId => !granted.has(propertyId))) {
            await client.query("COMMIT");
            return false;
          }
        }
      }
      const locked = await client.query(
        `SELECT status, mapping_status, preparation_status
         FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
         FOR UPDATE`,
        [batchId, userId],
      );
      const batch = locked.rows[0];
      if (!batch) {
        await client.query("COMMIT");
        return false;
      }
      if (!batch || batch.status !== "COMPLETED" || batch.mapping_status !== "COMPLETED") {
        await client.query("COMMIT");
        return false;
      }
      if (batch.preparation_status === "QUEUED" || batch.preparation_status === "RUNNING") {
        await client.query("COMMIT");
        return true;
      }

      if (batch.preparation_status === "PAUSED") {
        // Resume only rows blocked specifically because authorization was revoked.
        // Completed drafts and unrelated validation failures remain untouched.
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET preparation_status='PENDING', preparation_claim_token=NULL,
               preparation_lease_expires_at=NULL, preparation_result='{}'::jsonb,
               preparation_issues='[]'::jsonb, preparation_processed_at=NULL, updated_at=now()
           WHERE batch_id=$1::uuid AND preparation_status='BLOCKED'
             AND preparation_issues @> '[{"code":"employee_authorization_revoked"}]'::jsonb`,
          [batchId],
        );
        const cursor = await client.query(
          `SELECT MIN(sequence_no)::int AS next_sequence
           FROM bulk_publication_batch_items
           WHERE batch_id=$1::uuid AND preparation_status='PENDING'`,
          [batchId],
        );
        const nextSequence = cursor.rows[0]?.next_sequence;
        if (nextSequence == null) {
          await client.query("COMMIT");
          return false;
        }
        await client.query(
          `UPDATE bulk_publication_batches
           SET preparation_status='QUEUED', preparation_next_sequence=$2,
               preparation_lease_token=NULL, preparation_lease_expires_at=NULL,
               preparation_completed_at=NULL, updated_at=now()
           WHERE id=$1::uuid`,
          [batchId, Number(nextSequence)],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_RESUMED_AFTER_AUTHORIZATION',$3::jsonb)`,
          [batchId, userId, json({ nextSequence:Number(nextSequence), resumedOnlyAuthorizationBlocked:true })],
        );
        await client.query("COMMIT");
        return true;
      }

      if (batch.preparation_status !== "NOT_QUEUED") {
        await client.query("COMMIT");
        return false;
      }
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET preparation_status=CASE
           WHEN status='NEEDS_REVIEW' AND mapping_status='APPLIED' THEN 'PENDING'
           WHEN status='BLOCKED' OR mapping_status='BLOCKED' THEN 'BLOCKED'
           ELSE 'SKIPPED'
         END,
         preparation_claim_token=NULL, preparation_lease_expires_at=NULL,
         preparation_result='{}'::jsonb, preparation_issues='[]'::jsonb,
         preparation_processed_at=NULL, updated_at=now()
         WHERE batch_id=$1::uuid`,
        [batchId],
      );
      await client.query(
        `UPDATE bulk_publication_batches
         SET preparation_status='QUEUED', preparation_next_sequence=1,
             preparation_lease_token=NULL, preparation_lease_expires_at=NULL,
             preparation_started_at=NULL, preparation_completed_at=NULL, updated_at=now()
         WHERE id=$1::uuid`,
        [batchId],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_QUEUED',$3::jsonb)`,
        [batchId, userId, json({ source: "existing_bulk_batch_ledger", noExternalEffects: true })],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async pausePreparation(batchId:string,userId:string):Promise<boolean>{
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      const employee=await client.query(
        `SELECT id FROM content_studio_users
         WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
         FOR SHARE`,
        [userId],
      );
      if(!employee.rows.length){await client.query("COMMIT");return false;}
      const locked=await client.query(
        `SELECT preparation_status,preparation_lease_token::text AS lease_token
         FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status='COMPLETED' AND mapping_status='COMPLETED'
         FOR UPDATE`,
        [batchId,userId],
      );
      const batch=locked.rows[0];
      if(!batch||!["QUEUED","RUNNING"].includes(String(batch.preparation_status))){
        await client.query("COMMIT");return false;
      }
      await client.query(
        `UPDATE bulk_publication_batches
         SET preparation_status='PAUSED',preparation_lease_token=NULL,
             preparation_lease_expires_at=NULL,updated_at=now()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid`,
        [batchId,userId],
      );
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET preparation_status='PENDING',preparation_claim_token=NULL,
             preparation_lease_expires_at=NULL,updated_at=now()
         WHERE batch_id=$1::uuid AND preparation_status='PROCESSING'`,
        [batchId],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES($1::uuid,$2::uuid,'BATCH_PREPARATION_PAUSED',$3::jsonb)`,
        [batchId,userId,json({invalidatedLeaseToken:batch.lease_token??null,staleWorkerWritesBlocked:true})],
      );
      await client.query("COMMIT");
      return true;
    }catch(error){
      await client.query("ROLLBACK").catch(()=>undefined);
      throw error;
    }finally{client.release();}
  }

  async listRunnableBatches(limit = 10): Promise<Array<{ batchId: string; userId: string }>> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw new Error("limit must be between 1 and 50.");
    const result = await this.db.query(
      `SELECT id::text AS batch_id, created_by_user_id::text AS user_id
       FROM bulk_publication_batches
       WHERE status='COMPLETED' AND mapping_status='COMPLETED'
         AND preparation_status IN ('QUEUED','RUNNING')
         AND (preparation_lease_token IS NULL OR preparation_lease_expires_at <= clock_timestamp())
       ORDER BY updated_at ASC,id ASC LIMIT $1`,
      [limit],
    );
    return result.rows.map(row => ({ batchId: String(row.batch_id), userId: String(row.user_id) }));
  }

  async claimNextChunk(input: {
    batchId: string;
    userId: string;
    chunkSize?: number;
    leaseSeconds?: number;
  }): Promise<ClaimedBulkPreparationChunk | undefined> {
    const chunkSize = input.chunkSize ?? 25;
    const leaseSeconds = input.leaseSeconds ?? 300;
    if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 100) throw new Error("chunkSize must be between 1 and 100.");
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) throw new Error("leaseSeconds must be between 30 and 900.");

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const employee = await client.query(
        `SELECT id FROM content_studio_users
         WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
         FOR SHARE`,
        [input.userId],
      );
      if (!employee.rows.length) {
        await client.query("COMMIT");
        return undefined;
      }
      const locked = await client.query(
        `SELECT id::text,status,mapping_status,total_items,preparation_status,
                preparation_next_sequence,preparation_lease_token::text,
                preparation_lease_expires_at,(preparation_lease_expires_at>clock_timestamp()) AS lease_active
         FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
         FOR UPDATE`,
        [input.batchId, input.userId],
      );
      const batch = locked.rows[0];
      if (!batch) {
        await client.query("COMMIT");
        return undefined;
      }
      if (!batch || batch.status !== "COMPLETED" || batch.mapping_status !== "COMPLETED" ||
          (batch.preparation_status !== "QUEUED" && batch.preparation_status !== "RUNNING")) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.preparation_lease_token && batch.lease_active === true) {
        await client.query("COMMIT");
        return undefined;
      }
      if (batch.preparation_lease_token) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET preparation_status='PENDING',preparation_claim_token=NULL,
               preparation_lease_expires_at=NULL,updated_at=now()
           WHERE batch_id=$1::uuid AND preparation_claim_token=$2::uuid
             AND preparation_status='PROCESSING'`,
          [input.batchId, batch.preparation_lease_token],
        );
      }
      const pending = await client.query(
        `SELECT item.id::text,item.sequence_no,item.row_number,item.source_id,item.action,item.status,item.mapping_status,
                item.mapped_payload,item.field_provenance,item.mapping_issues,item.mapping_snapshot_sha256,item.preparation_attempts,
                snapshot.mapping_definition->>'sourceNamespace' AS source_namespace,
                (snapshot.batch_id IS NOT NULL
                  AND snapshot.owner_user_id=batch.created_by_user_id
                  AND snapshot.snapshot_sha256=item.mapping_snapshot_sha256
                  AND length(trim(COALESCE(snapshot.mapping_definition->>'sourceNamespace',''))) BETWEEN 1 AND 160
                  AND jsonb_typeof(snapshot.mapping_definition)='object') AS snapshot_valid
         FROM bulk_publication_batch_items item
         INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
         LEFT JOIN bulk_publication_batch_mapping_snapshots snapshot
           ON snapshot.batch_id=item.batch_id AND snapshot.owner_user_id=batch.created_by_user_id
         WHERE item.batch_id=$1::uuid AND item.preparation_status='PENDING'
           AND item.sequence_no >= $2
         ORDER BY item.sequence_no LIMIT $3 FOR UPDATE OF item`,
        [input.batchId, Number(batch.preparation_next_sequence), chunkSize],
      );
      if (!pending.rows.length) {
        await client.query(
          `UPDATE bulk_publication_batches
           SET preparation_status='COMPLETED',preparation_next_sequence=total_items+1,
               preparation_lease_token=NULL,preparation_lease_expires_at=NULL,
               preparation_completed_at=COALESCE(preparation_completed_at,now()),updated_at=now()
           WHERE id=$1::uuid`,
          [input.batchId],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_COMPLETED',$3::jsonb)`,
          [input.batchId,input.userId,json({ totalItems: Number(batch.total_items) })],
        );
        await client.query("COMMIT");
        return undefined;
      }

      const leaseToken = randomUUID();
      const itemIds = pending.rows.map(row => String(row.id));
      await client.query(
        `UPDATE bulk_publication_batch_items
         SET preparation_status='PROCESSING',preparation_attempts=preparation_attempts+1,
             preparation_claim_token=$2::uuid,
             preparation_lease_expires_at=now()+($3::int*interval '1 second'),updated_at=now()
         WHERE batch_id=$1::uuid AND id=ANY($4::uuid[])`,
        [input.batchId,leaseToken,leaseSeconds,itemIds],
      );
      const lease = await client.query(
        `UPDATE bulk_publication_batches
         SET preparation_status='RUNNING',preparation_lease_token=$2::uuid,
             preparation_lease_expires_at=now()+($3::int*interval '1 second'),
             preparation_started_at=COALESCE(preparation_started_at,now()),updated_at=now()
         WHERE id=$1::uuid RETURNING preparation_lease_expires_at::text`,
        [input.batchId,leaseToken,leaseSeconds],
      );
      const leaseExpiresAt = new Date(String(lease.rows[0]?.preparation_lease_expires_at)).toISOString();
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_CHUNK_CLAIMED',$3::jsonb)`,
        [input.batchId,input.userId,json({ sequenceNos: pending.rows.map(row => Number(row.sequence_no)),leaseExpiresAt })],
      );
      await client.query("COMMIT");
      return {
        batchId: input.batchId,userId: input.userId,leaseToken,leaseExpiresAt,
        items: pending.rows.map(row => ({ ...mapItem(row), claimToken:leaseToken, attempts: Number(row.preparation_attempts ?? 0)+1 })),
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async renewLease(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    itemIds: readonly string[];
    leaseSeconds: number;
  }): Promise<void> {
    if (!/^[0-9a-f-]{36}$/i.test(input.leaseToken)) throw new Error("leaseToken must be a UUID.");
    if (!Number.isInteger(input.leaseSeconds) || input.leaseSeconds < 30 || input.leaseSeconds > 900) {
      throw new Error("leaseSeconds must be between 30 and 900.");
    }
    const itemIds=[...new Set(input.itemIds)];
    if (itemIds.length < 1 || itemIds.length > 100 || itemIds.some(id=>!/^[0-9a-f-]{36}$/i.test(id))) {
      throw new Error("renewLease requires 1 to 100 unique item UUIDs.");
    }
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const batch=await client.query(
        `SELECT id FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status='COMPLETED' AND mapping_status='COMPLETED'
           AND preparation_status='RUNNING' AND preparation_lease_token=$3::uuid
           AND preparation_lease_expires_at>clock_timestamp()
         FOR UPDATE`,
        [input.batchId,input.userId,input.leaseToken],
      );
      if (!batch.rows.length) throw new BulkPreparationLeaseLostError();
      const claimed=await client.query(
        `SELECT id::text FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND preparation_claim_token=$2::uuid
           AND preparation_status='PROCESSING'
           AND preparation_lease_expires_at>clock_timestamp()
         ORDER BY id FOR UPDATE`,
        [input.batchId,input.leaseToken],
      );
      const claimedIds=new Set(claimed.rows.map(row=>String(row.id)));
      if (claimedIds.size!==itemIds.length || itemIds.some(id=>!claimedIds.has(id))) {
        throw new BulkPreparationLeaseLostError("Heartbeat no longer owns every claimed item.");
      }
      const renewedBatch=await client.query(
        `UPDATE bulk_publication_batches
         SET preparation_lease_expires_at=clock_timestamp()+($4::int*interval '1 second'),updated_at=clock_timestamp()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND preparation_lease_token=$3::uuid
           AND preparation_lease_expires_at>clock_timestamp()
         RETURNING id`,
        [input.batchId,input.userId,input.leaseToken,input.leaseSeconds],
      );
      const renewedItems=await client.query(
        `UPDATE bulk_publication_batch_items
         SET preparation_lease_expires_at=clock_timestamp()+($4::int*interval '1 second'),updated_at=clock_timestamp()
         WHERE batch_id=$1::uuid AND preparation_claim_token=$2::uuid
           AND preparation_status='PROCESSING' AND id=ANY($3::uuid[])
           AND preparation_lease_expires_at>clock_timestamp()
         RETURNING id`,
        [input.batchId,input.leaseToken,itemIds,input.leaseSeconds],
      );
      if (renewedBatch.rows.length!==1 || renewedItems.rows.length!==itemIds.length) {
        throw new BulkPreparationLeaseLostError("Heartbeat could not renew the batch and every item claim atomically.");
      }
      await client.query("COMMIT");
    } catch(error) {
      await client.query("ROLLBACK").catch(()=>undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async bindResolvedIdentity(
    context: BulkPreparationPersistenceContext,
    identity: { propertyId: string; passportId: string },
    sourceIdentity: { sourceNamespace: string; sourceId: string },
  ): Promise<void> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      // Canonical lock order: employee → grant → property → passport → batch → item.
      const employee = await client.query(
        `SELECT role FROM content_studio_users
         WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
         FOR SHARE`,
        [context.userId],
      );
      const role = employee.rows[0]?.role;
      if (!role) throw new BulkPreparationAuthorizationError();
      if (String(role) === "reviewer") {
        const grant = await client.query(
          `SELECT user_id FROM content_studio_property_grants
           WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE`,
          [context.userId,identity.propertyId],
        );
        if (!grant.rows.length) throw new BulkPreparationAuthorizationError("The current employee property grant is missing or was revoked.");
      }
      const property = await client.query(
        "SELECT id FROM properties WHERE id=$1::uuid FOR KEY SHARE",
        [identity.propertyId],
      );
      if (!property.rows.length) throw new BulkPreparationIdentityConflictError("Resolved canonical property does not exist.");
      const passport = await client.query(
        `SELECT id FROM passport_documents
         WHERE id=$1::uuid AND property_id=$2::uuid AND status='REVIEWED'
         FOR SHARE`,
        [identity.passportId,identity.propertyId],
      );
      if (!passport.rows.length) throw new BulkPreparationIdentityConflictError("Resolved passport is not REVIEWED for the exact canonical property.");
      const batch = await client.query(
        `SELECT id FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status='COMPLETED' AND mapping_status='COMPLETED'
           AND preparation_status='RUNNING' AND preparation_lease_token=$3::uuid
           AND preparation_lease_expires_at>clock_timestamp()
         FOR UPDATE`,
        [context.batchId,context.userId,context.batchLeaseToken],
      );
      if (!batch.rows.length) throw new BulkPreparationLeaseLostError();
      const itemResult = await client.query(
        `SELECT item.source_id,item.mapped_payload->>'sourceId' AS mapped_source_id,
                item.mapping_snapshot_sha256,snapshot.snapshot_sha256,
                snapshot.mapping_definition->>'sourceNamespace' AS source_namespace,
                item.preparation_property_id::text AS preparation_property_id,
                item.preparation_passport_id::text AS preparation_passport_id
         FROM bulk_publication_batch_items item
         INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
         LEFT JOIN bulk_publication_batch_mapping_snapshots snapshot
           ON snapshot.batch_id=item.batch_id AND snapshot.owner_user_id=batch.created_by_user_id
         WHERE item.id=$1::uuid AND item.batch_id=$2::uuid
           AND item.preparation_status='PROCESSING'
           AND item.preparation_claim_token=$3::uuid
           AND item.preparation_lease_expires_at>clock_timestamp()
         FOR UPDATE OF item`,
        [context.itemId,context.batchId,context.itemClaimToken],
      );
      const item = itemResult.rows[0];
      if (!item) throw new BulkPreparationLeaseLostError();
      if (!item.source_namespace || String(item.source_namespace).trim().length < 1 ||
          String(item.source_namespace) !== sourceIdentity.sourceNamespace ||
          String(item.source_id ?? "") !== sourceIdentity.sourceId ||
          String(item.mapped_source_id ?? "") !== sourceIdentity.sourceId ||
          String(item.mapping_snapshot_sha256 ?? "") !== String(item.snapshot_sha256 ?? "")) {
        throw new BulkPreparationIdentityConflictError("The immutable source snapshot or stable source ID no longer matches the claimed item.");
      }
      if (item.preparation_property_id || item.preparation_passport_id) {
        if (String(item.preparation_property_id) !== identity.propertyId ||
            String(item.preparation_passport_id) !== identity.passportId) {
          throw new BulkPreparationIdentityConflictError();
        }
      } else {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET preparation_property_id=$3::uuid,preparation_passport_id=$4::uuid,updated_at=now()
           WHERE id=$1::uuid AND batch_id=$2::uuid
             AND preparation_status='PROCESSING' AND preparation_claim_token=$5::uuid`,
          [context.itemId,context.batchId,identity.propertyId,identity.passportId,context.itemClaimToken],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,item_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'BULK_OBJECT_PREPARATION_IDENTITY_BOUND',$4::jsonb)`,
          [context.batchId,context.itemId,context.userId,json({ propertyId:identity.propertyId,passportId:identity.passportId,sourceNamespace:String(item.source_namespace) })],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async completeChunk(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    results: readonly BulkPreparationItemCompletion[];
  }): Promise<{ completedItems: number; nextSequence: number; status: string }> {
    if (!/^[0-9a-f-]{36}$/i.test(input.leaseToken)) throw new Error("leaseToken must be a UUID.");
    if (!Array.isArray(input.results) || input.results.length < 1 || input.results.length > 100) {
      throw new Error("A preparation chunk must contain between 1 and 100 results.");
    }
    const ids = new Set<string>();
    for (const result of input.results) {
      if (!/^[0-9a-f-]{36}$/i.test(result.itemId) || ids.has(result.itemId)) throw new Error("Preparation results must contain unique item UUIDs.");
      ids.add(result.itemId);
      if (!["GENERATED_NEEDS_REVIEW","BLOCKED","FAILED"].includes(result.status)) throw new Error("Invalid preparation result status.");
      if (result.errorCode && result.errorCode.length > 120) throw new Error("Preparation errorCode is too long.");
      json(result.result ?? {});
      json(result.issues ?? []);
    }

    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const locked = await client.query(
        `SELECT total_items FROM bulk_publication_batches
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid
           AND status='COMPLETED' AND mapping_status='COMPLETED'
           AND preparation_status='RUNNING' AND preparation_lease_token=$3::uuid
           AND preparation_lease_expires_at>clock_timestamp()
         FOR UPDATE`,
        [input.batchId,input.userId,input.leaseToken],
      );
      const batch = locked.rows[0];
      if (!batch) throw new BulkPreparationLeaseLostError();
      const claimed = await client.query(
        `SELECT id::text FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND preparation_claim_token=$2::uuid
           AND preparation_status='PROCESSING' AND preparation_lease_expires_at>clock_timestamp() FOR UPDATE`,
        [input.batchId,input.leaseToken],
      );
      const claimedIds = new Set(claimed.rows.map(row => String(row.id)));
      if (claimedIds.size !== ids.size || [...ids].some(id => !claimedIds.has(id))) {
        throw new BulkPreparationLeaseLostError("Preparation completion no longer owns every claimed item.");
      }
      for (const result of input.results) {
        await client.query(
          `UPDATE bulk_publication_batch_items
           SET preparation_status=$3,preparation_result=$4::jsonb,preparation_issues=$5::jsonb,
               preparation_claim_token=NULL,preparation_lease_expires_at=NULL,
               preparation_processed_at=now(),updated_at=now()
           WHERE id=$1::uuid AND batch_id=$2::uuid AND preparation_claim_token=$6::uuid`,
          [result.itemId,input.batchId,result.status,json(result.result ?? {}),json(result.issues ?? []),input.leaseToken],
        );
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,item_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,$3::uuid,'BULK_OBJECT_PREPARATION_COMPLETED',$4::jsonb)`,
          [input.batchId,result.itemId,input.userId,json({ status: result.status,errorCode: result.errorCode ?? null })],
        );
      }
      const cursor = await client.query(
        `SELECT MIN(sequence_no) FILTER (WHERE preparation_status IN ('PENDING','PROCESSING'))::int AS next_sequence,
                COUNT(*) FILTER (WHERE preparation_status IN ('PENDING','PROCESSING'))::int AS remaining
         FROM bulk_publication_batch_items WHERE batch_id=$1::uuid`,
        [input.batchId],
      );
      const remaining = Number(cursor.rows[0]?.remaining ?? 0);
      const nextSequence = cursor.rows[0]?.next_sequence == null ? Number(batch.total_items)+1 : Number(cursor.rows[0].next_sequence);
      const authorizationRevoked = input.results.some(result => result.errorCode === "EMPLOYEE_AUTHORIZATION_REVOKED");
      const status = authorizationRevoked ? "PAUSED" : remaining === 0 ? "COMPLETED" : "QUEUED";
      await client.query(
        `UPDATE bulk_publication_batches
         SET preparation_status=$2,preparation_next_sequence=$3,
             preparation_lease_token=NULL,preparation_lease_expires_at=NULL,
             preparation_completed_at=CASE WHEN $2='COMPLETED' THEN COALESCE(preparation_completed_at,now()) ELSE NULL END,
             updated_at=now()
         WHERE id=$1::uuid`,
        [input.batchId,status,nextSequence],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES ($1::uuid,$2::uuid,'BULK_OBJECT_PREPARATION_CHUNK_COMPLETED',$3::jsonb)`,
        [input.batchId,input.userId,json({ completedItems: input.results.length,nextSequence,remaining,status })],
      );
      if (authorizationRevoked) {
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_PAUSED_AUTHORIZATION_REVOKED',$3::jsonb)`,
          [input.batchId,input.userId,json({ nextSequence,remaining })],
        );
      }
      if (status === "COMPLETED") {
        await client.query(
          `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
           VALUES ($1::uuid,$2::uuid,'BATCH_PREPARATION_COMPLETED',$3::jsonb)`,
          [input.batchId,input.userId,json({ totalItems: Number(batch.total_items), nextSequence })],
        );
      }
      await client.query("COMMIT");
      return { completedItems: input.results.length,nextSequence,status };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async listPreparationItems(input: {
    batchId: string;
    userId: string;
    afterSequence?: number;
    limit?: number;
  }): Promise<Array<{
    id: string;
    sequenceNo: number;
    rowNumber: number;
    sourceId?: string;
    status: BulkPreparationItemStatus;
    result: Record<string, unknown>;
    issues: Array<{ code: string; message: string }>;
    processedAt?: string;
  }>> {
    const afterSequence = input.afterSequence ?? 0;
    const limit = input.limit ?? 100;
    if (!Number.isInteger(afterSequence) || afterSequence < 0 || afterSequence > 9000) {
      throw new Error("afterSequence must be between 0 and 9000.");
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new Error("limit must be between 1 and 100.");
    }
    const result = await this.db.query(
      `SELECT item.id::text, item.sequence_no, item.row_number, item.source_id,
              item.preparation_status, item.preparation_result, item.preparation_issues,
              item.preparation_processed_at
       FROM bulk_publication_batch_items item
       INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
       INNER JOIN content_studio_users employee
         ON employee.id=$2::uuid AND employee.is_active=true
        AND employee.role IN ('admin','reviewer')
       WHERE item.batch_id=$1::uuid AND batch.created_by_user_id=$2::uuid
         AND item.sequence_no>$3
         AND (
           employee.role='admin'
           OR NULLIF(COALESCE(item.preparation_result->>'propertyId',item.preparation_property_id::text),'') IS NULL
           OR EXISTS (
             SELECT 1 FROM content_studio_property_grants grant_row
             WHERE grant_row.user_id=employee.id
               AND grant_row.property_id::text=COALESCE(item.preparation_result->>'propertyId',item.preparation_property_id::text)
           )
         )
       ORDER BY item.sequence_no LIMIT $4`,
      [input.batchId,input.userId,afterSequence,limit],
    );
    const items = result.rows.map(row => ({
      id:String(row.id),
      sequenceNo:Number(row.sequence_no),
      rowNumber:Number(row.row_number),
      ...(row.source_id == null ? {} : { sourceId:String(row.source_id) }),
      status:String(row.preparation_status) as BulkPreparationItemStatus,
      result:row.preparation_result && typeof row.preparation_result === "object" && !Array.isArray(row.preparation_result)
        ? row.preparation_result as Record<string,unknown> : {},
      issues:Array.isArray(row.preparation_issues)
        ? row.preparation_issues as Array<{code:string;message:string}> : [],
      ...(row.preparation_processed_at == null ? {} : { processedAt:new Date(String(row.preparation_processed_at)).toISOString() }),
    }));
    // Batch results are immutable generation snapshots. Resolve any later
    // employee edits by following the existing content-version lineage, so a
    // reopened batch displays the newest saved review version without mutating
    // the original preparation_result JSON.
    const rootVersionIds = [...new Set(items.flatMap(item => {
      const variants = item.result.variants;
      if (!Array.isArray(variants)) return [];
      return variants.flatMap(variant =>
        variant && typeof variant === "object" && !Array.isArray(variant) &&
        typeof (variant as Record<string,unknown>).id === "string"
          ? [(variant as Record<string,unknown>).id as string] : [],
      );
    }))];
    if (rootVersionIds.length) {
      const latestVersions = await this.db.query(
        `WITH RECURSIVE version_chain AS (
           SELECT cv.id,cv.title,cv.description,cv.compliance_status,cv.generator,
                  cv.created_at,cv.id AS root_id,0 AS depth
           FROM content_versions cv WHERE cv.id=ANY($1::uuid[])
           UNION ALL
           SELECT child.id,child.title,child.description,child.compliance_status,child.generator,
                  child.created_at,parent.root_id,parent.depth+1
           FROM content_versions child
           INNER JOIN version_chain parent
             ON child.generator->>'editedFromVersionId'=parent.id::text
           WHERE parent.depth<20
         )
         SELECT DISTINCT ON (root_id) root_id::text AS root_id,id::text,title,description,compliance_status
         FROM version_chain
         ORDER BY root_id,depth DESC,created_at DESC,id DESC`,
        [rootVersionIds],
      );
      const latestByRoot = new Map(latestVersions.rows.map(row => [String(row.root_id), {
        id:String(row.id),title:String(row.title),description:String(row.description),
        complianceStatus:String(row.compliance_status),
      }]));
      for (const item of items) {
        const variants = item.result.variants;
        if (!Array.isArray(variants)) continue;
        item.result = {
          ...item.result,
          variants:variants.map(variant => {
            if (!variant || typeof variant !== "object" || Array.isArray(variant)) return variant;
            const record = variant as Record<string,unknown>;
            const rootId = typeof record.sourceVersionId === "string"
              ? record.sourceVersionId : typeof record.id === "string" ? record.id : undefined;
            const latest = rootId ? latestByRoot.get(rootId) : undefined;
            if (!latest || latest.id === record.id) return record;
            return {
              ...record,sourceVersionId:rootId,id:latest.id,title:latest.title,
              description:latest.description,complianceStatus:latest.complianceStatus,
            };
          }),
        };
      }
    }
    return items;
  }

  async getProgress(batchId: string, userId: string): Promise<BulkPreparationProgress | undefined> {
    const batch = await this.db.query(
      `SELECT batch.id::text,batch.preparation_status,batch.total_items,batch.preparation_next_sequence
       FROM bulk_publication_batches batch
       INNER JOIN content_studio_users employee
         ON employee.id=$2::uuid AND employee.is_active=true
        AND employee.role IN ('admin','reviewer')
       WHERE batch.id=$1::uuid AND batch.created_by_user_id=$2::uuid`,
      [batchId,userId],
    );
    const row = batch.rows[0];
    if (!row) return undefined;
    const counts = await this.db.query(
      `SELECT item.preparation_status,COUNT(*)::int AS count
       FROM bulk_publication_batch_items item
       INNER JOIN bulk_publication_batches batch ON batch.id=item.batch_id
       INNER JOIN content_studio_users employee
         ON employee.id=$2::uuid AND employee.is_active=true
        AND employee.role IN ('admin','reviewer')
       WHERE item.batch_id=$1::uuid AND batch.created_by_user_id=$2::uuid
         AND (
           employee.role='admin'
           OR NULLIF(COALESCE(item.preparation_result->>'propertyId',item.preparation_property_id::text),'') IS NULL
           OR EXISTS (
             SELECT 1 FROM content_studio_property_grants grant_row
             WHERE grant_row.user_id=employee.id
               AND grant_row.property_id::text=COALESCE(item.preparation_result->>'propertyId',item.preparation_property_id::text)
           )
         )
       GROUP BY item.preparation_status`,
      [batchId,userId],
    );
    const byStatus: Partial<Record<BulkPreparationItemStatus, number>> = {};
    for (const item of counts.rows) byStatus[String(item.preparation_status) as BulkPreparationItemStatus] = Number(item.count);
    return {
      batchId: String(row.id),status: String(row.preparation_status),totalItems: Number(row.total_items),
      nextSequence: Number(row.preparation_next_sequence),counts: byStatus,
    };
  }
}
