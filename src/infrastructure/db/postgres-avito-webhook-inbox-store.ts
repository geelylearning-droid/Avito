import type { Pool } from "pg";
import type {
  AvitoWebhookInboxEvent,
  AvitoWebhookInboxStore,
} from "../../application/ingestion/avito-webhook-inbox.js";

export class PostgresAvitoWebhookInboxStore implements AvitoWebhookInboxStore {
  constructor(private readonly pool: Pick<Pool,"query">) {}

  async accept(event: AvitoWebhookInboxEvent): Promise<"ACCEPTED"|"DUPLICATE"> {
    if (!Number.isSafeInteger(event.avitoAccountId)||event.avitoAccountId<=0||
        !/^[a-f0-9]{64}$/i.test(event.eventRefHash)||
        !/^[a-f0-9]{64}$/i.test(event.payloadFingerprint)||
        !/^[a-f0-9]{64}$/i.test(event.conversationRefHash)||
        !event.payloadType.trim()||!Number.isFinite(Date.parse(event.receivedAt))||
        !Number.isFinite(Date.parse(event.nextAttemptAt))||
        event.encryptedPayload.ciphertext.length===0||event.encryptedPayload.nonce.length!==12||
        event.encryptedPayload.authTag.length!==16||!event.encryptedPayload.keyVersion.trim()) {
      throw new Error("Avito webhook inbox event is invalid");
    }
    const inserted=await this.pool.query(
      `INSERT INTO avito_webhook_inbox(
        id,avito_account_id,event_ref_hash,payload_fingerprint,conversation_ref_hash,
        payload_type,message_type,external_item_id,provider_event_at,message_created_at,
        received_at,payload_ciphertext,payload_nonce,payload_auth_tag,encryption_key_version,
        status,attempts,next_attempt_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'PENDING',0,$11)
      ON CONFLICT(avito_account_id,event_ref_hash) DO NOTHING
      RETURNING id`,
      [event.id,event.avitoAccountId,event.eventRefHash,event.payloadFingerprint,event.conversationRefHash,
        event.payloadType,event.messageType??null,event.externalItemId??null,event.providerEventAt??null,
        event.messageCreatedAt??null,event.receivedAt,event.encryptedPayload.ciphertext,event.encryptedPayload.nonce,
        event.encryptedPayload.authTag,event.encryptedPayload.keyVersion],
    );
    if((inserted.rowCount??0)===1) return "ACCEPTED";
    const existing=await this.pool.query<{id:string;payload_fingerprint:string}>(
      "SELECT id,payload_fingerprint FROM avito_webhook_inbox WHERE avito_account_id=$1 AND event_ref_hash=$2",
      [event.avitoAccountId,event.eventRefHash],
    );
    const row=existing.rows[0];
    if(!row||row.id!==event.id||row.payload_fingerprint!==event.payloadFingerprint) {
      throw new Error("Avito webhook event identity conflicts with an existing delivery");
    }
    return "DUPLICATE";
  }

  async claimBatch(input:{owner:string;now:string;leaseExpiresAt:string;limit:number;avitoAccountId?:number}):Promise<AvitoWebhookInboxEvent[]> {
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.owner)||
        !Number.isFinite(Date.parse(input.now))||!Number.isFinite(Date.parse(input.leaseExpiresAt))||
        Date.parse(input.leaseExpiresAt)<=Date.parse(input.now)||
        !Number.isSafeInteger(input.limit)||input.limit<1||input.limit>100||
        (input.avitoAccountId!==undefined&&(!Number.isSafeInteger(input.avitoAccountId)||input.avitoAccountId<=0))) {
      throw new Error("Avito webhook inbox claim input is invalid");
    }
    const result=await this.pool.query<{
      id:string;avito_account_id:string;event_ref_hash:string;payload_fingerprint:string;
      conversation_ref_hash:string;payload_type:string;message_type:string|null;external_item_id:string|null;
      provider_event_at:string|null;message_created_at:string|null;received_at:string;
      payload_ciphertext:Buffer;payload_nonce:Buffer;payload_auth_tag:Buffer;encryption_key_version:string;
      status:"PROCESSING";attempts:number;next_attempt_at:string;lease_owner:string;lease_expires_at:string;
      processed_at:string|null;last_error_code:string|null;
    }>(
      `WITH candidates AS (
        SELECT id FROM avito_webhook_inbox
        WHERE ((status IN ('PENDING','RETRY') AND next_attempt_at <= $1)
           OR (status='PROCESSING' AND lease_expires_at <= $1))
          AND ($5::bigint IS NULL OR avito_account_id=$5)
        ORDER BY next_attempt_at,received_at,id
        FOR UPDATE SKIP LOCKED
        LIMIT $3
      )
      UPDATE avito_webhook_inbox AS inbox SET
        status='PROCESSING',attempts=inbox.attempts+1,lease_owner=$2,
        lease_expires_at=$4,updated_at=$1
      FROM candidates
      WHERE inbox.id=candidates.id
      RETURNING inbox.id,inbox.avito_account_id::text,inbox.event_ref_hash,inbox.payload_fingerprint,
        inbox.conversation_ref_hash,inbox.payload_type,inbox.message_type,inbox.external_item_id,
        inbox.provider_event_at::text,inbox.message_created_at::text,inbox.received_at::text,
        inbox.payload_ciphertext,inbox.payload_nonce,inbox.payload_auth_tag,inbox.encryption_key_version,
        inbox.status,inbox.attempts,inbox.next_attempt_at::text,inbox.lease_owner,
        inbox.lease_expires_at::text,inbox.processed_at::text,inbox.last_error_code`,
      [input.now,input.owner,input.limit,input.leaseExpiresAt,input.avitoAccountId??null],
    );
    return result.rows.map(row=>({
      id:row.id,avitoAccountId:Number(row.avito_account_id),eventRefHash:row.event_ref_hash,
      payloadFingerprint:row.payload_fingerprint,conversationRefHash:row.conversation_ref_hash,
      payloadType:row.payload_type,
      ...(row.message_type?{messageType:row.message_type}:{}),
      ...(row.external_item_id?{externalItemId:row.external_item_id}:{}),
      ...(row.provider_event_at?{providerEventAt:row.provider_event_at}:{}),
      ...(row.message_created_at?{messageCreatedAt:row.message_created_at}:{}),
      receivedAt:row.received_at,
      encryptedPayload:{ciphertext:row.payload_ciphertext,nonce:row.payload_nonce,
        authTag:row.payload_auth_tag,keyVersion:row.encryption_key_version},
      attempts:row.attempts,status:row.status,nextAttemptAt:row.next_attempt_at,
      leaseOwner:row.lease_owner,leaseExpiresAt:row.lease_expires_at,
      ...(row.processed_at?{processedAt:row.processed_at}:{}),
      ...(row.last_error_code?{lastErrorCode:row.last_error_code}:{}),
    }));
  }

  async renew(input:{id:string;owner:string;attempt:number;now:string;leaseExpiresAt:string}):Promise<boolean> {
    if(!input.id.trim()||!input.owner.trim()||!Number.isSafeInteger(input.attempt)||input.attempt<1||!Number.isFinite(Date.parse(input.now))||
        !Number.isFinite(Date.parse(input.leaseExpiresAt))||
        Date.parse(input.leaseExpiresAt)<=Date.parse(input.now)) {
      throw new Error("Avito webhook lease renewal input is invalid");
    }
    const result=await this.pool.query(
      `UPDATE avito_webhook_inbox SET lease_expires_at=$5,updated_at=$4
       WHERE id=$1 AND lease_owner=$2 AND attempts=$3 AND status='PROCESSING' AND lease_expires_at > $4
       RETURNING id`,
      [input.id,input.owner,input.attempt,input.now,input.leaseExpiresAt],
    );
    return (result.rowCount??0)===1;
  }

  async complete(input:{id:string;owner:string;attempt:number;processedAt:string}):Promise<boolean> {
    if(!input.id.trim()||!input.owner.trim()||!Number.isSafeInteger(input.attempt)||input.attempt<1||!Number.isFinite(Date.parse(input.processedAt))) {
      throw new Error("Avito webhook completion input is invalid");
    }
    const result=await this.pool.query(
      `UPDATE avito_webhook_inbox SET status='PROCESSED',processed_at=$4,
        lease_owner=NULL,lease_expires_at=NULL,last_error_code=NULL,updated_at=$4
       WHERE id=$1 AND lease_owner=$2 AND attempts=$3 AND status='PROCESSING' AND lease_expires_at >= $4
       RETURNING id`,
      [input.id,input.owner,input.attempt,input.processedAt],
    );
    return (result.rowCount??0)===1;
  }

  async retry(input:{id:string;owner:string;attempt:number;failedAt:string;nextAttemptAt:string;errorCode:string;deadLetter:boolean}):Promise<boolean> {
    if(!input.id.trim()||!input.owner.trim()||!Number.isSafeInteger(input.attempt)||input.attempt<1||!Number.isFinite(Date.parse(input.failedAt))||
        !Number.isFinite(Date.parse(input.nextAttemptAt))||!/^[A-Z0-9_]{1,64}$/.test(input.errorCode)||
        (!input.deadLetter&&Date.parse(input.nextAttemptAt)<=Date.parse(input.failedAt))) {
      throw new Error("Avito webhook retry input is invalid");
    }
    const result=await this.pool.query(
      `UPDATE avito_webhook_inbox SET status=$6,next_attempt_at=$5,
        lease_owner=NULL,lease_expires_at=NULL,last_error_code=$7,updated_at=$4
       WHERE id=$1 AND lease_owner=$2 AND attempts=$3 AND status='PROCESSING' AND lease_expires_at >= $4
       RETURNING id`,
      [input.id,input.owner,input.attempt,input.failedAt,input.nextAttemptAt,input.deadLetter?"DEAD_LETTER":"RETRY",input.errorCode],
    );
    return (result.rowCount??0)===1;
  }
}
