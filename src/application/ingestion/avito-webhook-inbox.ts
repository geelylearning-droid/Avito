import { createHash, createHmac } from "node:crypto";
import { hashAvitoConversationReference } from "../content/lead-magnet-delivery-evidence.js";
import {
  decryptAvitoValue,
  encryptAvitoValue,
  type EncryptedAvitoValue,
} from "./avito-conversation-storage.js";

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as JsonObject : undefined;
}

function positiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value && typeof value === "object") {
    const row=value as JsonObject;
    return "{" + Object.keys(row).sort().map(key => JSON.stringify(key)+":"+canonicalJson(row[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function stableUuid(seed: string): string {
  const bytes=createHash("sha256").update(seed).digest().subarray(0,16);
  bytes[6]=(bytes[6]!&0x0f)|0x50;
  bytes[8]=(bytes[8]!&0x3f)|0x80;
  const hex=bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export interface AvitoWebhookInboxEvent {
  id: string;
  avitoAccountId: number;
  eventRefHash: string;
  payloadFingerprint: string;
  conversationRefHash: string;
  payloadType: string;
  messageType?: string;
  externalItemId?: string;
  providerEventAt?: string;
  messageCreatedAt?: string;
  receivedAt: string;
  encryptedPayload: EncryptedAvitoValue;
  attempts: number;
  status: "PENDING" | "PROCESSING" | "RETRY" | "PROCESSED" | "DEAD_LETTER";
  nextAttemptAt: string;
  leaseOwner?: string;
  leaseExpiresAt?: string;
  processedAt?: string;
  lastErrorCode?: string;
}

export interface AvitoWebhookInboxStore {
  accept(event: AvitoWebhookInboxEvent): Promise<"ACCEPTED" | "DUPLICATE">;
  claimBatch(input: {
    owner: string; now: string; leaseExpiresAt: string; limit: number; avitoAccountId?:number;
  }): Promise<AvitoWebhookInboxEvent[]>;
  renew(input: { id: string; owner: string; attempt: number; now: string; leaseExpiresAt: string }): Promise<boolean>;
  complete(input: { id: string; owner: string; attempt: number; processedAt: string }): Promise<boolean>;
  retry(input: {
    id: string; owner: string; attempt: number; failedAt: string; nextAttemptAt: string;
    errorCode: string; deadLetter: boolean;
  }): Promise<boolean>;
}

export class AvitoWebhookPermanentError extends Error {
  constructor(
    readonly code:"WEBHOOK_EVENT_UNSUPPORTED"|"WEBHOOK_CHAT_TYPE_UNSUPPORTED"|"WEBHOOK_HISTORY_OFFSET_LIMIT",
    message:string,
  ) {
    super(message);
    this.name="AvitoWebhookPermanentError";
  }
}

export interface AvitoWebhookCryptoConfig {
  referenceHmacKey: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
}

function timestamp(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Avito webhook ${label} timestamp is invalid`);
  }
  return new Date(value * 1000).toISOString();
}

/** Converts the documented Avito webhook envelope into an encrypted, deduplicated inbox record. */
export function normalizeAvitoWebhookEvent(
  raw: unknown,
  config: AvitoWebhookCryptoConfig,
  receivedAt = new Date().toISOString(),
): AvitoWebhookInboxEvent | null {
  const envelope=asObject(raw);
  if (!envelope || !("payload" in envelope)) {
    if (envelope && Object.keys(envelope).length===0) return null; // Avito registration verification ping.
    throw new Error("Avito webhook envelope must contain payload");
  }
  if (Buffer.byteLength(config.referenceHmacKey,"utf8")<32 ||
      config.encryptionKey.length!==32 || !config.encryptionKeyVersion.trim()) {
    throw new Error("Avito webhook cryptographic configuration is invalid");
  }
  if (!Number.isFinite(Date.parse(receivedAt))) throw new Error("Avito webhook receipt timestamp is invalid");
  const payload=asObject(envelope.payload);
  const value=asObject(payload?.value);
  if (!payload || typeof payload.type!=="string" || !payload.type.trim() ||
      !value || typeof value.chat_id!=="string" || !value.chat_id.trim()) {
    throw new Error("Avito webhook payload is missing its event type or chat identifier");
  }
  const accountId=positiveInteger(value.user_id);
  if (!accountId) throw new Error("Avito webhook account identifier is invalid");
  const providerEventId=typeof envelope.id==="string" && envelope.id.trim() ? envelope.id.trim() : undefined;
  const canonicalPayload=canonicalJson(raw);
  const eventSeed=providerEventId ? "avito-webhook-id-v1:"+accountId+":"+providerEventId
    : "avito-webhook-payload-v1:"+accountId+":"+canonicalPayload;
  const eventRefHash=createHmac("sha256",config.referenceHmacKey).update(eventSeed).digest("hex");
  const payloadFingerprint=createHmac("sha256",config.referenceHmacKey)
    .update("avito-webhook-payload-fingerprint-v1:"+canonicalPayload).digest("hex");
  // Share the exact HMAC namespace with conversation persistence so webhook
  // events and polled chats resolve to the same stable conversation identity.
  const conversationRefHash=hashAvitoConversationReference(value.chat_id,config.referenceHmacKey);
  const externalItemId=positiveInteger(value.item_id);
  const providerEventAt=timestamp(envelope.timestamp,"delivery");
  const messageCreatedAt=timestamp(value.created,"message creation");
  const payloadBytes=Buffer.byteLength(canonicalPayload,"utf8");
  if (payloadBytes>1_000_000) throw new Error("Avito webhook payload exceeds the 1 MB limit");
  const aad="avito-webhook-event:"+accountId+":"+eventRefHash;
  return {
    id:stableUuid("avito-webhook-inbox-v1:"+eventRefHash),
    avitoAccountId:accountId,
    eventRefHash,
    payloadFingerprint,
    conversationRefHash,
    payloadType:payload.type,
    ...(typeof value.type==="string"&&value.type.trim()?{messageType:value.type}:{}),
    ...(externalItemId?{externalItemId:String(externalItemId)}:{}),
    ...(providerEventAt?{providerEventAt}:{}),
    ...(messageCreatedAt?{messageCreatedAt}:{}),
    receivedAt,
    encryptedPayload:encryptAvitoValue(canonicalPayload,config.encryptionKey,config.encryptionKeyVersion,aad),
    attempts:0,
    status:"PENDING",
    nextAttemptAt:receivedAt,
  };
}

export function decryptAvitoWebhookPayload(
  event: Pick<AvitoWebhookInboxEvent,"avitoAccountId"|"eventRefHash"|"encryptedPayload">,
  key: Buffer,
): unknown {
  const aad="avito-webhook-event:"+event.avitoAccountId+":"+event.eventRefHash;
  const plaintext=decryptAvitoValue(event.encryptedPayload,key,aad);
  return JSON.parse(plaintext) as unknown;
}

export function webhookRetryPlan(input: {
  attempts: number; now: string; maxAttempts?: number; baseDelayMs?: number; maxDelayMs?: number;
}): { status: "RETRY"|"DEAD_LETTER"; nextAttemptAt: string } {
  const maxAttempts=input.maxAttempts??8;
  const baseDelayMs=input.baseDelayMs??5_000;
  const maxDelayMs=input.maxDelayMs??21_600_000;
  if (!Number.isSafeInteger(input.attempts)||input.attempts<1||
      !Number.isFinite(Date.parse(input.now))||!Number.isSafeInteger(maxAttempts)||maxAttempts<1||
      !Number.isSafeInteger(baseDelayMs)||baseDelayMs<1||
      !Number.isSafeInteger(maxDelayMs)||maxDelayMs<baseDelayMs) {
    throw new Error("Avito webhook retry policy input is invalid");
  }
  if (input.attempts>=maxAttempts) return {status:"DEAD_LETTER",nextAttemptAt:input.now};
  const delay=Math.min(maxDelayMs,baseDelayMs*2**Math.min(input.attempts-1,20));
  return {status:"RETRY",nextAttemptAt:new Date(Date.parse(input.now)+delay).toISOString()};
}

export class AvitoWebhookInboxWorker {
  constructor(
    private readonly store: AvitoWebhookInboxStore,
    private readonly encryptionKey: Buffer,
    private readonly options: {
      now?:()=>Date; leaseMs?:number; maxAttempts?:number; concurrency?:number; avitoAccountId?:number;
    } = {},
  ) {}

  async processBatch(input: {
    owner: string; limit: number;
    handle: (event: { metadata: AvitoWebhookInboxEvent; payload: unknown })=>Promise<void>;
  }): Promise<{ claimed:number; processed:number; retried:number; deadLettered:number; leaseLost:number }> {
    const now=this.options.now??(()=>new Date());
    const leaseMs=this.options.leaseMs??120_000;
    const concurrency=this.options.concurrency??5;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.owner)||
        !Number.isSafeInteger(input.limit)||input.limit<1||input.limit>100||
        !Number.isSafeInteger(leaseMs)||leaseMs<1_000||
        !Number.isSafeInteger(concurrency)||concurrency<1||concurrency>20||
        (this.options.avitoAccountId!==undefined&&(!Number.isSafeInteger(this.options.avitoAccountId)||this.options.avitoAccountId<=0))) {
      throw new Error("Avito webhook worker configuration is invalid");
    }
    const claimedAt=now().toISOString();
    const events=await this.store.claimBatch({
      owner:input.owner,now:claimedAt,
      leaseExpiresAt:new Date(Date.parse(claimedAt)+leaseMs).toISOString(),
      limit:Math.min(input.limit,concurrency),
      ...(this.options.avitoAccountId===undefined?{}:{avitoAccountId:this.options.avitoAccountId}),
    });
    let processed=0,retried=0,deadLettered=0,leaseLost=0;

    await Promise.all(events.map(async event=>{
      let eventLeaseLost=false;
      let renewalPromise:Promise<void>|undefined;
      const heartbeat=setInterval(()=>{
        if(renewalPromise||eventLeaseLost)return;
        const renewedAt=now().toISOString();
        renewalPromise=this.store.renew({
          id:event.id,owner:input.owner,attempt:event.attempts,now:renewedAt,
          leaseExpiresAt:new Date(Date.parse(renewedAt)+leaseMs).toISOString(),
        }).then(renewed=>{
          if(!renewed)eventLeaseLost=true;
        }).catch(()=>{
          // A transient store error is retried on the next heartbeat. If the lease
          // actually expires, complete/retry will fail closed and recovery can reclaim it.
        }).finally(()=>{renewalPromise=undefined;});
      },Math.max(100,Math.floor(leaseMs/3)));
      heartbeat.unref();

      const stopHeartbeat=async()=>{
        clearInterval(heartbeat);
        if(renewalPromise)await renewalPromise;
      };

      try{
        const payload=decryptAvitoWebhookPayload(event,this.encryptionKey);
        await input.handle({metadata:event,payload});
        await stopHeartbeat();
        if(eventLeaseLost){leaseLost++;return;}
        const completed=await this.store.complete({
          id:event.id,owner:input.owner,attempt:event.attempts,processedAt:now().toISOString(),
        });
        if(completed)processed++;else leaseLost++;
      }catch(error){
        await stopHeartbeat();
        if(eventLeaseLost){leaseLost++;return;}
        const failedAt=now().toISOString();
        const permanent=error instanceof AvitoWebhookPermanentError;
        const plan=permanent
          ? {status:"DEAD_LETTER" as const,nextAttemptAt:failedAt}
          : webhookRetryPlan({
              attempts:event.attempts,now:failedAt,
              ...(this.options.maxAttempts===undefined?{}:{maxAttempts:this.options.maxAttempts}),
            });
        try{
          const released=await this.store.retry({
            id:event.id,owner:input.owner,attempt:event.attempts,failedAt,nextAttemptAt:plan.nextAttemptAt,
            errorCode:permanent?error.code:"WEBHOOK_HANDLER_FAILED",deadLetter:plan.status==="DEAD_LETTER",
          });
          if(!released)leaseLost++;
          else if(plan.status==="DEAD_LETTER")deadLettered++;
          else retried++;
        }catch{leaseLost++;}
      }finally{
        clearInterval(heartbeat);
      }
    }));

    return {claimed:events.length,processed,retried,deadLettered,leaseLost};
  }
}
