import { hashAvitoConversationReference } from "../../application/content/lead-magnet-delivery-evidence.js";

export interface AvitoConversationSummary {
  conversationRefHash: string;
  listingExternalItemId?: string;
  listingId?: string;
  chatType?: string;
  createdAt?: string;
  updatedAt?: string;
  lastMessage?: {
    providerMessageId?: string;
    direction?: "in" | "out";
    contentType?: string;
    createdAt?: string;
  };
  crmPersonMatch: "UNRESOLVED";
}

type RecordValue = Record<string, unknown>;

function record(value: unknown): RecordValue | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as RecordValue
    : undefined;
}

function positiveId(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return String(value);
  if (typeof value === "string" && /^\d+$/.test(value) && Number(value) > 0) return value;
  return undefined;
}

function unixSeconds(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`Avito chat ${field} must be a positive Unix timestamp in seconds`);
  }
  return new Date(value * 1000).toISOString();
}

/**
 * Converts one Avito chat summary into a privacy-safe CRM association candidate.
 * The Avito participant ID is not a CRM personKey; identity matching deliberately
 * remains unresolved. Message bodies, names, phone numbers and profile URLs are omitted.
 */
export function normalizeAvitoConversationSummary(
  value: unknown,
  hmacKey: string,
  resolveListingId?: (externalItemId: string) => string | undefined,
): AvitoConversationSummary {
  const chat = record(value);
  if (!chat) throw new Error("Avito chat summary must be an object");
  if (typeof chat.id !== "string" || !chat.id.trim()) {
    throw new Error("Avito chat summary requires a non-empty chat ID");
  }

  const context = record(chat.context);
  const contextValue = record(context?.value);
  const itemId = positiveId(contextValue?.id);
  const last = record(chat.last_message);
  const direction = last?.direction === "in" || last?.direction === "out" ? last.direction : undefined;
  const lastMessageId = typeof last?.id === "string" && last.id.trim() ? last.id : undefined;
  const lastMessageType = typeof last?.type === "string" && last.type.trim() ? last.type : undefined;
  const createdAt = unixSeconds(chat.created, "created");
  const updatedAt = unixSeconds(chat.updated, "updated");
  const lastMessageAt = unixSeconds(last?.created, "last_message.created");
  const listingId = itemId ? resolveListingId?.(itemId) : undefined;

  return {
    conversationRefHash: hashAvitoConversationReference(chat.id, hmacKey),
    ...(itemId ? { listingExternalItemId: itemId } : {}),
    ...(listingId ? { listingId } : {}),
    ...(typeof context?.type === "string" ? { chatType: context.type } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    ...(lastMessageId || direction || lastMessageType || lastMessageAt ? {
      lastMessage: {
        ...(lastMessageId ? { providerMessageId: lastMessageId } : {}),
        ...(direction ? { direction } : {}),
        ...(lastMessageType ? { contentType: lastMessageType } : {}),
        ...(lastMessageAt ? { createdAt: lastMessageAt } : {}),
      },
    } : {}),
    crmPersonMatch: "UNRESOLVED",
  };
}

export function extractAvitoChatSummaries(value: unknown): unknown[] {
  const response = record(value);
  if (!response || !Array.isArray(response.chats)) {
    throw new Error("Avito chat list response must contain a chats array");
  }
  return response.chats;
}

/** Thin application source: fetches a page and returns only privacy-safe summaries. */
export class AvitoMcpConversationSource {
  constructor(private readonly client: {
    listChats(input?: {
      itemIds?: readonly number[];
      limit?: number;
      offset?: number;
      unreadOnly?: boolean;
      chatTypes?: readonly ("u2i" | "u2u" | "a2u")[];
      userId?: number;
    }): Promise<unknown>;
  }) {}

  async readPage(input: {
    hmacKey: string;
    itemIds?: readonly number[];
    limit?: number;
    offset?: number;
    unreadOnly?: boolean;
    chatTypes?: readonly ("u2i" | "u2u" | "a2u")[];
    userId?: number;
    resolveListingId?: (externalItemId: string) => string | undefined;
  }): Promise<AvitoConversationSummary[]> {
    const response = await this.client.listChats({
      ...(input.itemIds === undefined ? {} : { itemIds: input.itemIds }),
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.offset === undefined ? {} : { offset: input.offset }),
      ...(input.unreadOnly === undefined ? {} : { unreadOnly: input.unreadOnly }),
      ...(input.chatTypes === undefined ? {} : { chatTypes: input.chatTypes }),
      ...(input.userId === undefined ? {} : { userId: input.userId }),
    });
    return extractAvitoChatSummaries(response).map((chat) =>
      normalizeAvitoConversationSummary(chat, input.hmacKey, input.resolveListingId),
    );
  }
}
