import { createHash, createHmac } from "node:crypto";
import type { ExecutionAuditEvent, ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import { hashAvitoConversationReference } from "../content/lead-magnet-delivery-evidence.js";

export interface AvitoMessageObservation {
  conversationRefHash: string;
  messageRefHash: string;
  listingId?: string;
  listingExternalItemId?: string;
  direction: "in" | "out";
  contentType: string;
  occurredAt: string;
}

function required(value: string, field: string): void {
  if (typeof value !== "string" || !value.trim()) throw new Error(`Avito message observation ${field} is required`);
}

function deterministicUuid(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Builds a privacy-minimized observation from an Avito message-history record.
 * Raw chat/message IDs are converted to keyed references; body, names, phone
 * numbers, quoted content, attachments and participant identifiers are discarded.
 */
export function normalizeAvitoMessageObservation(
  message: unknown,
  chatId: string,
  hmacKey: string,
  listing?: { listingId?: string; externalItemId?: string },
): AvitoMessageObservation {
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    throw new Error("Avito message history entry must be an object");
  }
  const row = message as Record<string, unknown>;
  required(chatId, "chat ID");
  if (typeof row.id !== "string" || !row.id.trim()) throw new Error("Avito message ID is required");
  if (row.direction !== "in" && row.direction !== "out") throw new Error("Avito message direction is invalid");
  if (typeof row.type !== "string" || !row.type.trim()) throw new Error("Avito message content type is required");
  if (typeof row.created !== "number" || !Number.isSafeInteger(row.created) || row.created <= 0) {
    throw new Error("Avito message created must be a positive Unix timestamp in seconds");
  }
  if (listing?.listingId !== undefined) required(listing.listingId, "listing ID");
  if (listing?.externalItemId !== undefined) required(listing.externalItemId, "external listing ID");
  if (hmacKey.length < 32) throw new Error("Conversation reference HMAC key must contain at least 32 characters");

  const conversationRefHash = hashAvitoConversationReference(chatId, hmacKey);
  return {
    conversationRefHash,
    messageRefHash: createHmac("sha256", hmacKey)
      .update("avito-message-v1:" + conversationRefHash + ":" + row.id)
      .digest("hex"),
    ...(listing?.listingId ? { listingId: listing.listingId } : {}),
    ...(listing?.externalItemId ? { listingExternalItemId: listing.externalItemId } : {}),
    direction: row.direction,
    contentType: row.type,
    occurredAt: new Date(row.created * 1000).toISOString(),
  };
}

/**
 * Append one deduplicated message observation to the existing immutable audit log.
 * This is not a CRM CONTACT event and does not imply a buyer identity or lead.
 */
export async function appendAvitoMessageObservation(
  store: Pick<ExecutionStore, "appendAuditEvent">,
  observation: AvitoMessageObservation,
): Promise<string> {
  if (!/^[a-f0-9]{64}$/i.test(observation.conversationRefHash) ||
      !/^[a-f0-9]{64}$/i.test(observation.messageRefHash)) {
    throw new Error("Avito message observation references must be keyed SHA-256 HMAC values");
  }
  required(observation.contentType, "content type");
  if (observation.direction !== "in" && observation.direction !== "out") {
    throw new Error("Avito message observation direction is invalid");
  }
  if (!Number.isFinite(Date.parse(observation.occurredAt))) {
    throw new Error("Avito message observation timestamp is invalid");
  }
  const id = deterministicUuid("avito-message-observed-v1:" + observation.messageRefHash);
  const event: ExecutionAuditEvent = {
    id,
    eventType: "AVITO_CHAT_MESSAGE_OBSERVED",
    actorType: "SYSTEM",
    occurredAt: observation.occurredAt,
    payload: {
      schemaVersion: 1,
      channel: "AVITO_CHAT",
      conversationRefHash: observation.conversationRefHash,
      messageRefHash: observation.messageRefHash,
      ...(observation.listingId ? { listingId: observation.listingId } : {}),
      ...(observation.listingExternalItemId ? { listingExternalItemId: observation.listingExternalItemId } : {}),
      direction: observation.direction,
      contentType: observation.contentType,
      evidenceSource: "AVITO_MESSAGE_HISTORY",
    },
  };
  await store.appendAuditEvent(event);
  return id;
}


export function extractAvitoMessageHistory(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Avito message history response must be an array");
  return value;
}

/** Reads one history page and appends privacy-safe, retry-idempotent observations. */
export class AvitoMcpMessageObservationSource {
  constructor(
    private readonly client: {
      chatMessages(input: { chatId: string; limit?: number; offset?: number; userId?: number }): Promise<unknown>;
    },
    private readonly store: Pick<ExecutionStore, "appendAuditEvent">,
  ) {}

  async ingestPage(input: {
    chatId: string;
    hmacKey: string;
    limit?: number;
    offset?: number;
    userId?: number;
    listingId?: string;
    listingExternalItemId?: string;
  }): Promise<{ observed: number; eventIds: string[] }> {
    const response = await this.client.chatMessages({
      chatId: input.chatId,
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.offset === undefined ? {} : { offset: input.offset }),
      ...(input.userId === undefined ? {} : { userId: input.userId }),
    });
    const messages = extractAvitoMessageHistory(response);
    const eventIds: string[] = [];
    for (const message of messages) {
      const observation = normalizeAvitoMessageObservation(
        message,
        input.chatId,
        input.hmacKey,
        {
          ...(input.listingId ? { listingId: input.listingId } : {}),
          ...(input.listingExternalItemId ? { externalItemId: input.listingExternalItemId } : {}),
        },
      );
      eventIds.push(await appendAvitoMessageObservation(this.store, observation));
    }
    return { observed: eventIds.length, eventIds };
  }
}
