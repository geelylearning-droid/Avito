import type { Pool } from "pg";
import type {
  AvitoConversationMessageRecord,
  AvitoConversationRecord,
  AvitoConversationStorage,
} from "../../application/ingestion/avito-conversation-storage.js";
import {
  validateAvitoConversationMessageRecord,
  validateAvitoConversationRecord,
} from "../../application/ingestion/avito-conversation-storage.js";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    return "{" + Object.keys(row).sort().map(key => JSON.stringify(key) + ":" + canonical(row[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function bytesEqual(left: Buffer | null, right: Buffer | null): boolean {
  return left === null ? right === null : right !== null && left.equals(right);
}

export class PostgresAvitoConversationStore implements AvitoConversationStorage {
  constructor(private readonly pool: Pick<Pool, "query" | "connect">) {}

  /** Holds a PostgreSQL session advisory lock across the full conversation refresh. */
  async withConversationLock<T>(key:string,work:()=>Promise<T>):Promise<T> {
    if(!key.trim()||key.length>512) throw new Error("Avito conversation lock key is invalid");
    const client=await this.pool.connect();
    let acquired=false;
    let released=false;
    try {
      try {
        await client.query("SELECT pg_advisory_lock(hashtextextended($1,0))",[key]);
        acquired=true;
      } catch(error) {
        // The server may have acquired the session lock even if its response was lost.
        client.release(error instanceof Error?error:new Error("PostgreSQL advisory lock acquisition failed"));
        released=true;
        throw error;
      }
      try {
        return await work();
      } finally {
        if(acquired) {
          try {
            await client.query("SELECT pg_advisory_unlock(hashtextextended($1,0))",[key]);
          } catch(error) {
            // Never return a possibly still-locked session to the pool.
            client.release(error instanceof Error?error:new Error("PostgreSQL advisory lock release failed"));
            released=true;
            throw error;
          }
        }
      }
    } finally {
      if(!released)client.release();
    }
  }

  async saveConversation(record: AvitoConversationRecord): Promise<void> {
    validateAvitoConversationRecord(record);
    const result = await this.pool.query(
      `INSERT INTO avito_conversations(
        id,avito_account_id,provider_chat_ref_hash,provider_chat_id_ciphertext,
        provider_chat_id_nonce,provider_chat_id_auth_tag,provider_chat_id_key_version,
        listing_id,listing_external_item_id,chat_type,provider_created_at,provider_updated_at,last_message_at,history_complete
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,COALESCE($14::boolean,false))
      ON CONFLICT (avito_account_id,provider_chat_ref_hash) DO UPDATE SET
        listing_id=COALESCE(avito_conversations.listing_id,EXCLUDED.listing_id),
        listing_external_item_id=COALESCE(avito_conversations.listing_external_item_id,EXCLUDED.listing_external_item_id),
        chat_type=COALESCE(avito_conversations.chat_type,EXCLUDED.chat_type),
        provider_created_at=COALESCE(avito_conversations.provider_created_at,EXCLUDED.provider_created_at),
        provider_updated_at=GREATEST(avito_conversations.provider_updated_at,EXCLUDED.provider_updated_at),
        last_message_at=GREATEST(avito_conversations.last_message_at,EXCLUDED.last_message_at),
        history_complete=CASE WHEN $14::boolean IS NULL THEN avito_conversations.history_complete
          ELSE EXCLUDED.history_complete END,
        updated_at=now()
      WHERE avito_conversations.id=EXCLUDED.id
        AND (avito_conversations.listing_id IS NULL OR EXCLUDED.listing_id IS NULL OR avito_conversations.listing_id=EXCLUDED.listing_id)
        AND (avito_conversations.listing_external_item_id IS NULL OR EXCLUDED.listing_external_item_id IS NULL
          OR avito_conversations.listing_external_item_id=EXCLUDED.listing_external_item_id)
      RETURNING id`,
      [record.id,record.avitoAccountId,record.conversationRefHash,record.providerChatId.ciphertext,
        record.providerChatId.nonce,record.providerChatId.authTag,record.providerChatId.keyVersion,
        record.listingId??null,record.listingExternalItemId??null,record.chatType??null,
        record.providerCreatedAt??null,record.providerUpdatedAt??null,record.lastMessageAt??null,record.historyComplete??null],
    );
    if ((result.rowCount ?? 0) !== 1) {
      throw new Error("Avito conversation identity or listing association conflicts with an existing stored conversation");
    }
  }

  async saveMessage(record: AvitoConversationMessageRecord): Promise<"INSERTED"|"ALREADY_EXISTS"> {
    validateAvitoConversationMessageRecord(record);
    const metadata=record.safeMetadata??{};
    const result=await this.pool.query(
      `INSERT INTO avito_conversation_messages(
        id,conversation_id,provider_message_ref_hash,provider_message_id_ciphertext,
        provider_message_id_nonce,provider_message_id_auth_tag,provider_message_id_key_version,direction,content_type,occurred_at,body_ciphertext,body_nonce,body_auth_tag,
        body_fingerprint,encryption_key_version,safe_metadata
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb)
      ON CONFLICT (conversation_id,provider_message_ref_hash) DO NOTHING
      RETURNING id`,
      [record.id,record.conversationId,record.messageRefHash,record.providerMessageId.ciphertext,
        record.providerMessageId.nonce,record.providerMessageId.authTag,record.providerMessageId.keyVersion,
        record.direction,record.contentType,record.occurredAt,record.body?.ciphertext??null,
        record.body?.nonce??null,record.body?.authTag??null,record.bodyFingerprint??null,
        record.body?.keyVersion??null,JSON.stringify(metadata)],
    );
    if ((result.rowCount ?? 0) === 1) return "INSERTED";

    const existing=await this.pool.query<{
      id:string; direction:"in"|"out"; content_type:string; occurred_at:string;
      body_fingerprint:string|null; safe_metadata:Record<string,unknown>;
      body_ciphertext:Buffer|null; body_nonce:Buffer|null; body_auth_tag:Buffer|null;
    }>(
      `SELECT id,direction,content_type,occurred_at::text,body_fingerprint,safe_metadata,
        body_ciphertext,body_nonce,body_auth_tag
       FROM avito_conversation_messages
       WHERE conversation_id=$1 AND provider_message_ref_hash=$2`,
      [record.conversationId,record.messageRefHash],
    );
    const row=existing.rows[0];
    if (!row || row.id!==record.id || row.direction!==record.direction ||
      row.content_type!==record.contentType || Date.parse(row.occurred_at)!==Date.parse(record.occurredAt) ||
      row.body_fingerprint!==(record.bodyFingerprint??null) ||
      !bytesEqual(row.body_ciphertext,record.body?.ciphertext??null) && row.body_fingerprint===null ||
      !bytesEqual(row.body_nonce,record.body?.nonce??null) && row.body_fingerprint===null ||
      !bytesEqual(row.body_auth_tag,record.body?.authTag??null) && row.body_fingerprint===null ||
      canonical(row.safe_metadata)!==canonical(metadata)) {
      throw new Error("Avito message identity conflicts with an existing stored message");
    }
    return "ALREADY_EXISTS";
  }
  async listConversations(input: { avitoAccountId: number; limit: number; offset: number }): Promise<AvitoConversationRecord[]> {
    if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
        !Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100 ||
        !Number.isSafeInteger(input.offset) || input.offset < 0 || input.offset > 100_000) {
      throw new Error("Avito conversation pagination is invalid");
    }
    const result = await this.pool.query<{
      id:string; avito_account_id:string; provider_chat_ref_hash:string; provider_chat_id_ciphertext:Buffer; history_complete:boolean;
      provider_chat_id_nonce:Buffer|null; provider_chat_id_auth_tag:Buffer|null; provider_chat_id_key_version:string|null;
      listing_id:string|null; listing_external_item_id:string|null; chat_type:string|null;
      provider_created_at:string|null; provider_updated_at:string|null; last_message_at:string|null;
    }>(
      `SELECT id,avito_account_id::text,provider_chat_ref_hash,provider_chat_id_ciphertext,
        provider_chat_id_nonce,provider_chat_id_auth_tag,provider_chat_id_key_version,history_complete,
        listing_id,listing_external_item_id,chat_type,provider_created_at::text,provider_updated_at::text,last_message_at::text
       FROM avito_conversations WHERE avito_account_id=$1
       ORDER BY last_message_at DESC NULLS LAST,updated_at DESC,id DESC LIMIT $2 OFFSET $3`,
      [input.avitoAccountId,input.limit,input.offset],
    );
    return result.rows.map(row => {
      if (!row.provider_chat_id_nonce || !row.provider_chat_id_auth_tag || !row.provider_chat_id_key_version) {
        throw new Error("Stored Avito conversation has no decryptable provider ID envelope; re-sync is required");
      }
      return {
        id:row.id,avitoAccountId:Number(row.avito_account_id),conversationRefHash:row.provider_chat_ref_hash,
        providerChatId:{
          ciphertext:row.provider_chat_id_ciphertext,nonce:row.provider_chat_id_nonce,
          authTag:row.provider_chat_id_auth_tag,keyVersion:row.provider_chat_id_key_version,
        },
        ...(row.listing_id?{listingId:row.listing_id}:{}),
        ...(row.listing_external_item_id?{listingExternalItemId:row.listing_external_item_id}:{}),
        ...(row.chat_type?{chatType:row.chat_type}:{}),
        ...(row.provider_created_at?{providerCreatedAt:row.provider_created_at}:{}),
        ...(row.provider_updated_at?{providerUpdatedAt:row.provider_updated_at}:{}),
        ...(row.last_message_at?{lastMessageAt:row.last_message_at}:{}),
        historyComplete:row.history_complete,
      };
    });
  }

  async getConversationById(input: { avitoAccountId: number; conversationId: string }): Promise<AvitoConversationRecord | null> {
    if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
        !input.conversationId.trim() || input.conversationId.length > 128) {
      throw new Error("Avito conversation lookup identity is invalid");
    }
    const result = await this.pool.query<{
      id:string; avito_account_id:string; provider_chat_ref_hash:string; provider_chat_id_ciphertext:Buffer;
      provider_chat_id_nonce:Buffer|null; provider_chat_id_auth_tag:Buffer|null; provider_chat_id_key_version:string|null;
      history_complete:boolean; listing_id:string|null; listing_external_item_id:string|null; chat_type:string|null;
      provider_created_at:string|null; provider_updated_at:string|null; last_message_at:string|null;
    }>(
      `SELECT id,avito_account_id::text,provider_chat_ref_hash,provider_chat_id_ciphertext,
        provider_chat_id_nonce,provider_chat_id_auth_tag,provider_chat_id_key_version,history_complete,
        listing_id,listing_external_item_id,chat_type,provider_created_at::text,provider_updated_at::text,last_message_at::text
       FROM avito_conversations WHERE avito_account_id=$1 AND id=$2`,
      [input.avitoAccountId,input.conversationId],
    );
    const row=result.rows[0];
    if (!row) return null;
    if (!row.provider_chat_id_nonce || !row.provider_chat_id_auth_tag || !row.provider_chat_id_key_version) {
      throw new Error("Stored Avito conversation has no decryptable provider ID envelope; re-sync is required");
    }
    return {
      id:row.id,avitoAccountId:Number(row.avito_account_id),conversationRefHash:row.provider_chat_ref_hash,
      providerChatId:{
        ciphertext:row.provider_chat_id_ciphertext,nonce:row.provider_chat_id_nonce,
        authTag:row.provider_chat_id_auth_tag,keyVersion:row.provider_chat_id_key_version,
      },
      ...(row.listing_id?{listingId:row.listing_id}:{}),
      ...(row.listing_external_item_id?{listingExternalItemId:row.listing_external_item_id}:{}),
      ...(row.chat_type?{chatType:row.chat_type}:{}),
      ...(row.provider_created_at?{providerCreatedAt:row.provider_created_at}:{}),
      ...(row.provider_updated_at?{providerUpdatedAt:row.provider_updated_at}:{}),
      ...(row.last_message_at?{lastMessageAt:row.last_message_at}:{}),
      historyComplete:row.history_complete,
    };
  }

  async listMessages(input: { conversationId: string; limit: number; offset: number }): Promise<AvitoConversationMessageRecord[]> {
    if (!input.conversationId.trim() || !Number.isSafeInteger(input.limit) || input.limit < 1 ||
        input.limit > 100 || !Number.isSafeInteger(input.offset) || input.offset < 0 || input.offset > 100_000) {
      throw new Error("Avito conversation message pagination is invalid");
    }
    const result = await this.pool.query<{
      id:string; conversation_id:string; provider_message_ref_hash:string; provider_message_id_ciphertext:Buffer;
      provider_message_id_nonce:Buffer|null; provider_message_id_auth_tag:Buffer|null; provider_message_id_key_version:string|null;
      direction:"in"|"out"; content_type:string; occurred_at:string; body_ciphertext:Buffer|null;
      body_nonce:Buffer|null; body_auth_tag:Buffer|null; body_fingerprint:string|null;
      encryption_key_version:string|null; safe_metadata:Record<string,string|number|boolean|null>;
    }>(
      `SELECT id,conversation_id,provider_message_ref_hash,provider_message_id_ciphertext,
        provider_message_id_nonce,provider_message_id_auth_tag,provider_message_id_key_version,
        direction,content_type,occurred_at::text,body_ciphertext,body_nonce,body_auth_tag,
        body_fingerprint,encryption_key_version,safe_metadata
       FROM avito_conversation_messages WHERE conversation_id=$1
       ORDER BY occurred_at DESC,id DESC LIMIT $2 OFFSET $3`,
      [input.conversationId,input.limit,input.offset],
    );
    return result.rows.map(row => {
      if (!row.provider_message_id_nonce || !row.provider_message_id_auth_tag || !row.provider_message_id_key_version) {
        throw new Error("Stored Avito message has no decryptable provider ID envelope; re-sync is required");
      }
      const hasBody = row.body_ciphertext !== null;
      if (hasBody && (!row.body_nonce || !row.body_auth_tag || !row.encryption_key_version || !row.body_fingerprint)) {
        throw new Error("Stored Avito message body has an incomplete encryption envelope");
      }
      if (!hasBody && (row.body_nonce || row.body_auth_tag || row.encryption_key_version || row.body_fingerprint)) {
        throw new Error("Stored Avito message body encryption metadata is inconsistent");
      }
      return {
        id:row.id,conversationId:row.conversation_id,messageRefHash:row.provider_message_ref_hash,
        providerMessageId:{
          ciphertext:row.provider_message_id_ciphertext,nonce:row.provider_message_id_nonce,
          authTag:row.provider_message_id_auth_tag,keyVersion:row.provider_message_id_key_version,
        },
        direction:row.direction,contentType:row.content_type,occurredAt:row.occurred_at,
        ...(hasBody?{
          body:{
            ciphertext:row.body_ciphertext!,nonce:row.body_nonce!,authTag:row.body_auth_tag!,
            keyVersion:row.encryption_key_version!,
          },
          bodyFingerprint:row.body_fingerprint!,
        }:{}),
        safeMetadata:row.safe_metadata??{},
      };
    });
  }

  async isConversationHistoryComplete(conversationId: string): Promise<boolean> {
    if (!conversationId.trim()) throw new Error("Avito conversation ID is required");
    const result = await this.pool.query<{ history_complete: boolean }>(
      "SELECT history_complete FROM avito_conversations WHERE id=$1",
      [conversationId],
    );
    return result.rows[0]?.history_complete ?? true;
  }

  async markConversationHistoryIncomplete(conversationId: string): Promise<void> {
    if (!conversationId.trim()) throw new Error("Avito conversation ID is required");
    const result = await this.pool.query(
      "UPDATE avito_conversations SET history_complete=false,updated_at=now() WHERE id=$1 RETURNING id",
      [conversationId],
    );
    if ((result.rowCount ?? 0) !== 1) throw new Error("Avito conversation does not exist");
  }

  async startSyncRun(input: { id: string; avitoAccountId: number; startedAt: string }): Promise<void> {
    if (!input.id.trim() || !Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
        !Number.isFinite(Date.parse(input.startedAt))) {
      throw new Error("Avito conversation sync run identity is invalid");
    }
    const result = await this.pool.query(
      `INSERT INTO avito_conversation_sync_runs(id,avito_account_id,status,started_at)
       VALUES($1,$2,'RUNNING',$3) ON CONFLICT(id) DO NOTHING RETURNING id`,
      [input.id,input.avitoAccountId,input.startedAt],
    );
    if ((result.rowCount ?? 0) === 1) return;
    const existing = await this.pool.query<{ avito_account_id: string; status: string; started_at: string }>(
      "SELECT avito_account_id::text,status,started_at::text FROM avito_conversation_sync_runs WHERE id=$1",
      [input.id],
    );
    const row = existing.rows[0];
    if (!row || Number(row.avito_account_id) !== input.avitoAccountId ||
        row.status !== "RUNNING" || Date.parse(row.started_at) !== Date.parse(input.startedAt)) {
      throw new Error("Avito conversation sync run identity conflicts with an existing run");
    }
  }

  async finishSyncRun(input: {
    id: string;
    status: "SUCCEEDED" | "FAILED" | "PARTIAL";
    completedAt: string;
    chatsRequested: number;
    chatsReceived: number;
    messagesReceived: number;
    messagesSaved: number;
    errorCode?: string;
  }): Promise<void> {
    const counts = [input.chatsRequested,input.chatsReceived,input.messagesReceived,input.messagesSaved];
    if (!input.id.trim() || !Number.isFinite(Date.parse(input.completedAt)) ||
        counts.some(value => !Number.isSafeInteger(value) || value < 0) ||
        input.messagesSaved > input.messagesReceived || input.chatsReceived > input.chatsRequested ||
        (input.errorCode !== undefined && !/^[A-Z0-9_]{1,64}$/.test(input.errorCode))) {
      throw new Error("Avito conversation sync run result is invalid");
    }
    const result = await this.pool.query(
      `UPDATE avito_conversation_sync_runs SET status=$2,completed_at=$3,
         chats_requested=$4,chats_received=$5,messages_received=$6,messages_saved=$7,error_code=$8
       WHERE id=$1 AND status='RUNNING' AND started_at <= $3
       RETURNING id`,
      [input.id,input.status,input.completedAt,...counts,input.errorCode??null],
    );
    if ((result.rowCount ?? 0) === 1) return;
    const existing = await this.pool.query<{ status: string; completed_at: string|null }>(
      "SELECT status,completed_at::text FROM avito_conversation_sync_runs WHERE id=$1",
      [input.id],
    );
    const row = existing.rows[0];
    if (!row || row.status !== input.status || !row.completed_at ||
        Date.parse(row.completed_at) !== Date.parse(input.completedAt)) {
      throw new Error("Avito conversation sync run is missing, already finalized differently, or has invalid chronology");
    }
  }

  async claimSyncLease(input: { avitoAccountId: number; owner: string; now: string; expiresAt: string }): Promise<boolean> {
    if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
        !input.owner.trim() || !Number.isFinite(Date.parse(input.now)) ||
        !Number.isFinite(Date.parse(input.expiresAt)) || Date.parse(input.expiresAt) <= Date.parse(input.now)) {
      throw new Error("Avito conversation sync lease input is invalid");
    }
    const result = await this.pool.query(
      `WITH claimed AS (
         INSERT INTO avito_conversation_sync_state(avito_account_id,lease_owner,lease_expires_at,updated_at)
         VALUES($1,$2,$4,$3)
         ON CONFLICT (avito_account_id) DO UPDATE SET
           lease_owner=EXCLUDED.lease_owner,lease_expires_at=EXCLUDED.lease_expires_at,updated_at=EXCLUDED.updated_at
         WHERE avito_conversation_sync_state.lease_expires_at IS NULL
            OR avito_conversation_sync_state.lease_expires_at <= EXCLUDED.updated_at
            OR avito_conversation_sync_state.lease_owner=EXCLUDED.lease_owner
         RETURNING avito_account_id
       ), recovered AS (
         UPDATE avito_conversation_sync_runs AS runs
         SET status='FAILED',completed_at=$3,error_code='WORKER_RESTART_RECOVERY'
         FROM claimed
         WHERE runs.avito_account_id=claimed.avito_account_id
           AND runs.status='RUNNING' AND runs.id::text<>$2
         RETURNING runs.id
       )
       SELECT avito_account_id FROM claimed`,
      [input.avitoAccountId,input.owner,input.now,input.expiresAt],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async renewSyncLease(input: { avitoAccountId: number; owner: string; now: string; expiresAt: string }): Promise<boolean> {
    if (!input.owner.trim() || !Number.isFinite(Date.parse(input.now)) ||
        !Number.isFinite(Date.parse(input.expiresAt)) || Date.parse(input.expiresAt) <= Date.parse(input.now)) {
      throw new Error("Avito conversation sync lease renewal is invalid");
    }
    const result = await this.pool.query(
      `UPDATE avito_conversation_sync_state SET lease_expires_at=$4,updated_at=$3
       WHERE avito_account_id=$1 AND lease_owner=$2 AND lease_expires_at > $3
       RETURNING avito_account_id`,
      [input.avitoAccountId,input.owner,input.now,input.expiresAt],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async completeSync(input: { avitoAccountId: number; owner: string; completedAt: string; lastObservedMessageAt?: string }): Promise<boolean> {
    if (!input.owner.trim() || !Number.isFinite(Date.parse(input.completedAt)) ||
        (input.lastObservedMessageAt !== undefined && !Number.isFinite(Date.parse(input.lastObservedMessageAt)))) {
      throw new Error("Avito conversation sync completion is invalid");
    }
    const result = await this.pool.query(
      `UPDATE avito_conversation_sync_state SET
         last_successful_sync_at=$3,
         last_observed_message_at=CASE WHEN $4::timestamptz IS NULL THEN last_observed_message_at
           ELSE GREATEST(last_observed_message_at,$4::timestamptz) END,
         lease_owner=NULL,lease_expires_at=NULL,consecutive_failures=0,last_error_code=NULL,updated_at=$3
       WHERE avito_account_id=$1 AND lease_owner=$2 AND lease_expires_at >= $3
       RETURNING avito_account_id`,
      [input.avitoAccountId,input.owner,input.completedAt,input.lastObservedMessageAt??null],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async failSync(input: { avitoAccountId: number; owner: string; failedAt: string; errorCode: string }): Promise<boolean> {
    if (!input.owner.trim() || !Number.isFinite(Date.parse(input.failedAt)) ||
        !/^[A-Z0-9_]{1,64}$/.test(input.errorCode)) {
      throw new Error("Avito conversation sync failure is invalid");
    }
    const result = await this.pool.query(
      `UPDATE avito_conversation_sync_state SET
         lease_owner=NULL,lease_expires_at=NULL,consecutive_failures=consecutive_failures+1,
         last_error_code=$4,updated_at=$3
       WHERE avito_account_id=$1 AND lease_owner=$2
       RETURNING avito_account_id`,
      [input.avitoAccountId,input.owner,input.failedAt,input.errorCode],
    );
    return (result.rowCount ?? 0) === 1;
  }
}
