import type { AvitoConversationRecord, AvitoConversationStorage } from "./avito-conversation-storage.js";
import { readAvitoConversationMessages, type AvitoConversationMessageView } from "./avito-conversation-reader.js";

export interface AvitoConversationReadStore extends Pick<AvitoConversationStorage, "listMessages"> {
  getConversationById(input: { avitoAccountId: number; conversationId: string }): Promise<AvitoConversationRecord | null>;
}

export interface AvitoConversationPage {
  conversation: {
    id: string;
    listingId?: string;
    listingExternalItemId?: string;
    chatType?: string;
    createdAt?: string;
    updatedAt?: string;
    lastMessageAt?: string;
    historyComplete: boolean;
  };
  messages: AvitoConversationMessageView[];
}

/**
 * Account-scoped read boundary for operator UI. It never returns provider chat/message
 * identifiers or participant identity; encrypted message content is decrypted only
 * after the conversation has been resolved inside the requested Avito account.
 */
export async function readAvitoConversationPage(input: {
  store: AvitoConversationReadStore;
  avitoAccountId: number;
  conversationId: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
  encryptionKeys?: ReadonlyMap<string, Buffer>;
  limit?: number;
  offset?: number;
}): Promise<AvitoConversationPage | null> {
  if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
      !input.conversationId.trim() || input.conversationId.length > 128) {
    throw new Error("Avito conversation account or identifier is invalid");
  }
  const conversation = await input.store.getConversationById({
    avitoAccountId: input.avitoAccountId,
    conversationId: input.conversationId,
  });
  if (!conversation) return null;
  const messages = await readAvitoConversationMessages(input.store, {
    conversation,
    encryptionKey: input.encryptionKey,
    encryptionKeyVersion: input.encryptionKeyVersion,
    ...(input.encryptionKeys ? { encryptionKeys: input.encryptionKeys } : {}),
    ...(input.limit === undefined ? {} : { limit: input.limit }),
    ...(input.offset === undefined ? {} : { offset: input.offset }),
  });
  return {
    conversation: {
      id: conversation.id,
      ...(conversation.listingId ? { listingId: conversation.listingId } : {}),
      ...(conversation.listingExternalItemId ? { listingExternalItemId: conversation.listingExternalItemId } : {}),
      ...(conversation.chatType ? { chatType: conversation.chatType } : {}),
      ...(conversation.providerCreatedAt ? { createdAt: conversation.providerCreatedAt } : {}),
      ...(conversation.providerUpdatedAt ? { updatedAt: conversation.providerUpdatedAt } : {}),
      ...(conversation.lastMessageAt ? { lastMessageAt: conversation.lastMessageAt } : {}),
      historyComplete: conversation.historyComplete === true,
    },
    messages,
  };
}
