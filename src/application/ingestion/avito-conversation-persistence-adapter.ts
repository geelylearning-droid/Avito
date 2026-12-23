import { createHash, createHmac } from "node:crypto";
import {
  encryptAvitoValue,
  fingerprintAvitoBody,
  type AvitoConversationStorage,
} from "./avito-conversation-storage.js";
import { hashAvitoConversationReference } from "../content/lead-magnet-delivery-evidence.js";

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function providerTimestamp(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Avito ${label} timestamp is invalid`);
  }
  return new Date(value * 1000).toISOString();
}

function positiveExternalId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === "string" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0) return value;
  return undefined;
}

function stableUuid(seed: string): string {
  const bytes=createHash("sha256").update(seed).digest().subarray(0,16);
  bytes[6]=(bytes[6]!&0x0f)|0x50;
  bytes[8]=(bytes[8]!&0x3f)|0x80;
  const hex=bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function avitoConversationReferenceHash(providerChatId: string, hmacKey: string): string {
  if (!providerChatId.trim() || Buffer.byteLength(hmacKey,"utf8") < 32) {
    throw new Error("Avito conversation reference input is invalid");
  }
  return hashAvitoConversationReference(providerChatId,hmacKey);
}

export function avitoConversationStorageId(avitoAccountId: number, conversationRefHash: string): string {
  if (!Number.isSafeInteger(avitoAccountId) || avitoAccountId <= 0 ||
      !/^[a-f0-9]{64}$/i.test(conversationRefHash)) {
    throw new Error("Avito conversation storage identity is invalid");
  }
  return stableUuid("avito-conversation-v1:"+avitoAccountId+":"+conversationRefHash);
}

export function avitoMessageReferenceHash(chatRefHash: string, providerMessageId: string, hmacKey: string): string {
  if (!/^[a-f0-9]{64}$/i.test(chatRefHash) || !providerMessageId.trim() ||
      Buffer.byteLength(hmacKey,"utf8") < 32) {
    throw new Error("Avito message reference input is invalid");
  }
  return createHmac("sha256",hmacKey)
    .update("avito-message-v1:"+chatRefHash+":"+providerMessageId).digest("hex");
}

export interface AvitoConversationPersistenceConfig {
  avitoAccountId: number;
  referenceHmacKey: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
}

export async function persistAvitoConversationPage(input: {
  store: Pick<AvitoConversationStorage, "saveConversation" | "saveMessage">;
  config: AvitoConversationPersistenceConfig;
  chat: unknown;
  messages: readonly unknown[];
  listing?: { listingId?: string; externalItemId?: string };
  /** Explicit completeness from a full sync; omitted for partial webhook refreshes. */
  historyComplete?: boolean;
}): Promise<{ conversationId: string; insertedMessages: number; existingMessages: number }> {
  const chat=object(input.chat);
  if (!chat || typeof chat.id!=="string" || !chat.id.trim()) throw new Error("Avito chat ID is required for persistence");
  const config=input.config;
  if (!Number.isSafeInteger(config.avitoAccountId)||config.avitoAccountId<=0) throw new Error("Avito account ID is invalid");
  if (Buffer.byteLength(config.referenceHmacKey,"utf8")<32) throw new Error("Avito conversation HMAC key must contain at least 32 bytes");
  if (config.encryptionKey.length!==32 || !config.encryptionKeyVersion.trim()) {
    throw new Error("Avito conversation encryption configuration is invalid");
  }

  const conversationRefHash=avitoConversationReferenceHash(chat.id,config.referenceHmacKey);
  const conversationId=avitoConversationStorageId(config.avitoAccountId,conversationRefHash);
  const context=object(chat.context);
  const contextValue=object(context?.value);
  const contextExternalId=positiveExternalId(contextValue?.id);
  if (contextValue?.id !== undefined && !contextExternalId) {
    throw new Error("Avito chat context contains an invalid external item ID");
  }
  const suppliedExternalId=input.listing?.externalItemId;
  if (suppliedExternalId !== undefined && suppliedExternalId !== contextExternalId) {
    throw new Error("Supplied listing external ID does not match the Avito chat context");
  }
  const externalItemId=suppliedExternalId ?? contextExternalId;
  if (input.listing?.listingId !== undefined && !input.listing.listingId.trim()) {
    throw new Error("Internal listing ID must be non-empty");
  }
  const chatCreated=providerTimestamp(chat.created,"chat created");
  const chatUpdated=providerTimestamp(chat.updated,"chat updated");
  const chatLast=object(chat.last_message);
  const lastMessageAt=providerTimestamp(chatLast?.created,"last message created");

  const conversationRecord = {
    id:conversationId,
    avitoAccountId:config.avitoAccountId,
    conversationRefHash,
    providerChatId:encryptAvitoValue(
      chat.id,config.encryptionKey,config.encryptionKeyVersion,
      `avito-chat:${config.avitoAccountId}:${conversationRefHash}`,
    ),
    ...(input.listing?.listingId?{listingId:input.listing.listingId}:{}),
    ...(externalItemId?{listingExternalItemId:externalItemId}:{}),
    ...(typeof context?.type==="string"&&context.type.trim()?{chatType:context.type}:{}),
    ...(chatCreated?{providerCreatedAt:chatCreated}:{}),
    ...(chatUpdated?{providerUpdatedAt:chatUpdated}:{}),
    ...(lastMessageAt?{lastMessageAt}:{}),
    ...(input.historyComplete===undefined?{}:{historyComplete:input.historyComplete}),
  };
  await input.store.saveConversation({
    ...conversationRecord,
    ...(input.historyComplete===true?{historyComplete:false}:{}),
  });
  let insertedMessages=0;
  let existingMessages=0;
  for (const raw of input.messages) {
    const message=object(raw);
    if (!message || typeof message.id!=="string" || !message.id.trim()) throw new Error("Avito message ID is required");
    if (message.direction!=="in" && message.direction!=="out") throw new Error("Avito message direction is invalid");
    if (typeof message.type!=="string" || !message.type.trim()) throw new Error("Avito message type is required");
    const occurredAt=providerTimestamp(message.created,"message created");
    if (!occurredAt) throw new Error("Avito message timestamp is required");
    const messageRefHash=avitoMessageReferenceHash(conversationRefHash,message.id,config.referenceHmacKey);
    const messageId=stableUuid("avito-message-v1:"+messageRefHash);
    const serializedContent=message.content===undefined?undefined:JSON.stringify(message.content);
    if (message.content!==undefined && serializedContent===undefined) throw new Error("Avito message content cannot be serialized");
    const body=serializedContent===undefined?undefined:encryptAvitoValue(
      serializedContent,config.encryptionKey,config.encryptionKeyVersion,
      `avito-message-body:${conversationId}:${messageRefHash}`,
    );
    const result=await input.store.saveMessage({
      id:messageId,
      conversationId,
      messageRefHash,
      providerMessageId:encryptAvitoValue(
        message.id,config.encryptionKey,config.encryptionKeyVersion,
        `avito-message-id:${conversationId}:${messageRefHash}`,
      ),
      direction:message.direction,
      contentType:message.type,
      occurredAt,
      ...(body?{body,bodyFingerprint:fingerprintAvitoBody(serializedContent!,Buffer.from(config.referenceHmacKey,"utf8"))}:{}),
      ...(typeof message.is_read==="boolean"?{safeMetadata:{isRead:message.is_read}}:{}),
    });
    if(result==="INSERTED") insertedMessages++;
    else existingMessages++;
  }
  // Mark a full history complete only after every message in the page is durable.
  if(input.historyComplete===true) await input.store.saveConversation(conversationRecord);
  return {conversationId,insertedMessages,existingMessages};
}
