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
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async saveConversation(record: AvitoConversationRecord): Promise<void> {
    validateAvitoConversationRecord(record);
    const result = await this.pool.query(
      `INSERT INTO avito_conversations(
        id,avito_account_id,provider_chat_ref_hash,provider_chat_id_ciphertext,
        provider_chat_id_nonce,provider_chat_id_auth_tag,provider_chat_id_key_version,listing_id,listing_external_item_id,chat_type,provider_created_at,provider_updated_at,last_message_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT (avito_account_id,provider_chat_ref_hash) DO NOTHING
      RETURNING id`,
      [record.id,record.avitoAccountId,record.conversationRefHash,record.providerChatId.ciphertext,
        record.providerChatId.nonce,record.providerChatId.authTag,record.providerChatId.keyVersion,
        record.listingId??null,record.listingExternalItemId??null,record.chatType??null,
        record.providerCreatedAt??null,record.providerUpdatedAt??null,record.lastMessageAt??null],
    );
    if ((result.rowCount ?? 0) === 1) return;

    const existing = await this.pool.query<{
      id:string; listing_id:string|null; listing_external_item_id:string|null; chat_type:string|null;
      provider_created_at:string|null; provider_updated_at:string|null;
    }>(
      `SELECT id,listing_id,listing_external_item_id,chat_type,
        provider_created_at::text,provider_updated_at::text
       FROM avito_conversations WHERE avito_account_id=$1 AND provider_chat_ref_hash=$2`,
      [record.avitoAccountId,record.conversationRefHash],
    );
    const row=existing.rows[0];
    if (!row || row.id!==record.id ||
      row.listing_id!==(record.listingId??null) ||
      row.listing_external_item_id!==(record.listingExternalItemId??null) ||
      row.chat_type!==(record.chatType??null) ||
      (row.provider_created_at ? Date.parse(row.provider_created_at) : null)!==(record.providerCreatedAt ? Date.parse(record.providerCreatedAt) : null) ||
      (row.provider_updated_at ? Date.parse(row.provider_updated_at) : null)!==(record.providerUpdatedAt ? Date.parse(record.providerUpdatedAt) : null)) {
      throw new Error("Avito conversation identity conflicts with an existing stored conversation");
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
}
