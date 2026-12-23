import {
  decryptAvitoValue,
  type AvitoConversationRecord,
  type AvitoConversationStorage,
} from "./avito-conversation-storage.js";

export interface AvitoConversationMessageView {
  id: string;
  direction: "in" | "out";
  contentType: string;
  occurredAt: string;
  content?: unknown;
  safeMetadata: Record<string, string | number | boolean | null>;
}

/**
 * Decrypts one bounded message page inside the application service boundary.
 * Callers must enforce operator/account authorization and must not log raw content.
 */
export async function readAvitoConversationMessages(
  store: Pick<AvitoConversationStorage, "listMessages">,
  input: {
    conversation: AvitoConversationRecord;
    encryptionKey: Buffer;
    encryptionKeyVersion: string;
    /** Optional historical keyring. The active key remains the fallback for legacy callers. */
    encryptionKeys?: ReadonlyMap<string, Buffer>;
    limit?: number;
    offset?: number;
  },
): Promise<AvitoConversationMessageView[]> {
  const limit = input.limit ?? 50;
  const offset = input.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) {
    throw new Error("Avito conversation read pagination is invalid");
  }
  if (input.encryptionKey.length !== 32) throw new Error("Avito conversation encryption key must be 32 bytes");
  if (!input.encryptionKeyVersion.trim()) throw new Error("Avito conversation encryption key version is required");
  const records = await store.listMessages({ conversationId: input.conversation.id, limit, offset });
  return records.map(record => {
    let content: unknown;
    if (record.body) {
      const key = input.encryptionKeys?.get(record.body.keyVersion)
        ?? (record.body.keyVersion === input.encryptionKeyVersion ? input.encryptionKey : undefined);
      if (!key) {
        throw new Error("Stored Avito message requires an unavailable encryption key version");
      }
      const serialized = decryptAvitoValue(
        record.body,
        key,
        `avito-message-body:${record.conversationId}:${record.messageRefHash}`,
      );
      try {
        content = JSON.parse(serialized) as unknown;
      } catch {
        throw new Error("Stored Avito message content is not valid JSON");
      }
    }
    return {
      id: record.id,
      direction: record.direction,
      contentType: record.contentType,
      occurredAt: record.occurredAt,
      ...(record.body ? { content } : {}),
      safeMetadata: record.safeMetadata ?? {},
    };
  });
}
