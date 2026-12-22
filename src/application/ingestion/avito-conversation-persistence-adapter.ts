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
function providerTimestamp(value: unknown): string | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0
    ? new Date(value * 1000).toISOString()
    : undefined;
}
function stableUuid(seed: string): string {
  const bytes=createHash("sha256").update(seed).digest().subarray(0,16);
  bytes[6]=(bytes[6]!&0x0f)|0x50;
  bytes[8]=(bytes[8]!&0x3f)|0x80;
  const hex=bytes.toString("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export interface AvitoConversationPersistenceConfig {
  avitoAccountId: number;
  referenceHmacKey: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
}

export async function persistAvitoConversationPage(input: {
  store: AvitoConversationStorage;
  config: AvitoConversationPersistenceConfig;
  chat: unknown;
  messages: readonly unknown[];
  listing?: { listingId?: string; externalItemId?: string };
}): Promise<{ conversationId: string; insertedMessages: number; existingMessages: number }> {
  const chat=object(input.chat);
  if (!chat || typeof chat.id!=="string" || !chat.id.trim()) throw new Error("Avito chat ID is required for persistence");
  const config=input.config;
  if (!Number.isSafeInteger(config.avitoAccountId)||config.avitoAccountId<=0) throw new Error("Avito account ID is invalid");
  if (config.encryptionKey.length!==32 || config.referenceHmacKey.length<32) throw new Error("Avito conversation cryptographic configuration is invalid");

  const conversationRefHash=hashAvitoConversationReference(chat.id,config.referenceHmacKey);
  const conversationId=stableUuid("avito-conversation-v1:"+config.avitoAccountId+":"+conversationRefHash);
  const context=object(chat.context);
  const contextValue=object(context?.value);
  const chatLast=object(chat.last_message);
  const externalItemId=input.listing?.externalItemId ??
    (typeof contextValue?.id==="number"||typeof contextValue?.id==="string" ? String(contextValue.id) : undefined);
  const listingId=input.listing?.listingId;
  const chatCreated=providerTimestamp(chat.created);
  const chatUpdated=providerTimestamp(chat.updated);
  const lastMessageAt=providerTimestamp(chatLast?.created);

  await input.store.saveConversation({
    id:conversationId,
    avitoAccountId:config.avitoAccountId,
    conversationRefHash,
    providerChatId:encryptAvitoValue(chat.id,config.encryptionKey,config.encryptionKeyVersion),
    ...(listingId?{listingId}:{}),
    ...(externalItemId?{listingExternalItemId:externalItemId}:{}),
    ...(typeof context?.type==="string"?{chatType:context.type}:{}),
    ...(chatCreated?{providerCreatedAt:chatCreated}:{}),
    ...(chatUpdated?{providerUpdatedAt:chatUpdated}:{}),
    ...(lastMessageAt?{lastMessageAt}:{}),
  });

  let insertedMessages=0;
  let existingMessages=0;
  for (const raw of input.messages) {
    const message=object(raw);
    if (!message || typeof message.id!=="string" || !message.id.trim()) throw new Error("Avito message ID is required");
    if (message.direction!=="in" && message.direction!=="out") throw new Error("Avito message direction is invalid");
    if (typeof message.type!=="string" || !message.type.trim()) throw new Error("Avito message type is required");
    const occurredAt=providerTimestamp(message.created);
    if (!occurredAt) throw new Error("Avito message timestamp is invalid");
    const messageRefHash=createHmac("sha256",config.referenceHmacKey)
      .update("avito-message-v1:"+conversationRefHash+":"+message.id).digest("hex");
    const content=object(message.content);
    const text=typeof content?.text==="string" ? content.text : undefined;
    const body=text===undefined?undefined:encryptAvitoValue(text,config.encryptionKey,config.encryptionKeyVersion);
    const metadata:Record<string,string|number|boolean|null> = {};
    if(typeof message.is_read==="boolean") metadata.isRead=message.is_read;
    const result=await input.store.saveMessage({
      id:stableUuid("avito-message-v1:"+messageRefHash),
      conversationId,
      messageRefHash,
      providerMessageId:encryptAvitoValue(message.id,config.encryptionKey,config.encryptionKeyVersion),
      direction:message.direction,
      contentType:message.type,
      occurredAt,
      ...(body?{body,bodyFingerprint:fingerprintAvitoBody(text!,config.encryptionKey)}:{}),
      ...(Object.keys(metadata).length?{safeMetadata:metadata}:{}),
    });
    if(result==="INSERTED") insertedMessages++;
    else existingMessages++;
  }
  return {conversationId,insertedMessages,existingMessages};
}
