import { createHash, createHmac } from "node:crypto";
import {
  encryptAvitoValue,
  fingerprintAvitoBody,
  type AvitoConversationStorage,
} from "./avito-conversation-storage.js";
import { hashAvitoConversationReference } from "../content/lead-magnet-delivery-evidence.js";

type Row = Record<string, unknown>;

function asRow(value: unknown): Row | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : undefined;
}

function requiredId(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Avito ${label} is required`);
  return value;
}

function positiveExternalId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === "string" && /^\\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0) return value;
  return undefined;
}

function timestamp(value: unknown, label: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Avito ${label} must be a positive Unix timestamp in seconds`);
  }
  return new Date(value * 1000).toISOString();
}

function deterministicUuid(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export interface AvitoConversationIngestResult {
  conversationId: string;
  conversationRefHash: string;
  messagesReceived: number;
  messagesInserted: number;
  messagesAlreadyPresent: number;
}

/**
 * Converts raw read-only Avito chat/history records into the independent,
 * encrypted conversation store. It has no CRM dependency or person identity.
 */
export async function persistAvitoConversationHistory(
  store: AvitoConversationStorage,
  input: {
    avitoAccountId: number;
    chat: unknown;
    messages: readonly unknown[];
    hmacKey: string;
    encryptionKey: Buffer;
    encryptionKeyVersion: string;
    resolveListing?: (externalItemId: string) => string | undefined;
  },
): Promise<AvitoConversationIngestResult> {
  if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0) {
    throw new Error("Avito account ID must be a positive safe integer");
  }
  if (input.hmacKey.length < 32) throw new Error("Conversation HMAC key must contain at least 32 characters");
  if (input.encryptionKey.length !== 32) throw new Error("Conversation encryption key must be 32 bytes");
  if (!input.encryptionKeyVersion.trim()) throw new Error("Conversation encryption key version is required");

  const chat = asRow(input.chat);
  if (!chat) throw new Error("Avito chat must be an object");
  const chatId = requiredId(chat.id, "chat ID");
  const context = asRow(chat.context);
  const contextValue = asRow(context?.value);
  const externalItemId = positiveExternalId(contextValue?.id);
  if (contextValue?.id !== undefined && !externalItemId) {
    throw new Error("Avito chat listing context contains an invalid external item ID");
  }
  const listingId = externalItemId ? input.resolveListing?.(externalItemId) : undefined;
  if (listingId !== undefined && !listingId.trim()) throw new Error("Resolved listing ID must be non-empty");

  const conversationRefHash = hashAvitoConversationReference(chatId, input.hmacKey);
  const conversationId = deterministicUuid(`avito-conversation-v1:${input.avitoAccountId}:${conversationRefHash}`);
  const lastMessage = asRow(chat.last_message);
  const createdAt = timestamp(chat.created, "chat created");
  const updatedAt = timestamp(chat.updated, "chat updated");
  const lastMessageAt = timestamp(lastMessage?.created, "last message created");

  await store.saveConversation({
    id: conversationId,
    avitoAccountId: input.avitoAccountId,
    conversationRefHash,
    providerChatId: encryptAvitoValue(
      chatId, input.encryptionKey, input.encryptionKeyVersion,
      `avito-chat:${input.avitoAccountId}:${conversationRefHash}`,
    ),
    ...(listingId ? { listingId } : {}),
    ...(externalItemId ? { listingExternalItemId: externalItemId } : {}),
    ...(typeof context?.type === "string" && context.type.trim() ? { chatType: context.type } : {}),
    ...(createdAt ? { providerCreatedAt: createdAt } : {}),
    ...(updatedAt ? { providerUpdatedAt: updatedAt } : {}),
    ...(lastMessageAt ? { lastMessageAt } : {}),
  });

  let messagesInserted = 0;
  let messagesAlreadyPresent = 0;
  for (const rawMessage of input.messages) {
    const message = asRow(rawMessage);
    if (!message) throw new Error("Avito message history entry must be an object");
    const providerMessageId = requiredId(message.id, "message ID");
    if (message.direction !== "in" && message.direction !== "out") {
      throw new Error("Avito message direction is invalid");
    }
    const contentType = requiredId(message.type, "message content type");
    const occurredAt = timestamp(message.created, "message created");
    if (!occurredAt) throw new Error("Avito message timestamp is required");
    const messageRefHash = createHmac("sha256", input.hmacKey)
      .update(`avito-message-v1:${conversationRefHash}:${providerMessageId}`)
      .digest("hex");
    const id = deterministicUuid(`avito-conversation-message-v1:${conversationId}:${messageRefHash}`);
    const serializedContent = message.content === undefined ? undefined : JSON.stringify(message.content);
    if (message.content !== undefined && serializedContent === undefined) {
      throw new Error("Avito message content cannot be serialized");
    }
    const body = serializedContent === undefined
      ? undefined
      : encryptAvitoValue(
        serializedContent, input.encryptionKey, input.encryptionKeyVersion,
        `avito-message-body:${conversationId}:${messageRefHash}`,
      );
    const saved = await store.saveMessage({
      id,
      conversationId,
      messageRefHash,
      providerMessageId: encryptAvitoValue(
        providerMessageId, input.encryptionKey, input.encryptionKeyVersion,
        `avito-message-id:${conversationId}:${messageRefHash}`,
      ),
      direction: message.direction,
      contentType,
      occurredAt,
      ...(body ? { body, bodyFingerprint: fingerprintAvitoBody(serializedContent!, Buffer.from(input.hmacKey, "utf8")) } : {}),
      safeMetadata: {
        ...(typeof message.is_read === "boolean" ? { isRead: message.is_read } : {}),
      },
    });
    if (saved === "INSERTED") messagesInserted += 1;
    else messagesAlreadyPresent += 1;
  }

  return {
    conversationId,
    conversationRefHash,
    messagesReceived: input.messages.length,
    messagesInserted,
    messagesAlreadyPresent,
  };
}
