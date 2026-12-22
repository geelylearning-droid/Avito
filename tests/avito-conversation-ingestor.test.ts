import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptAvitoValue,
  type AvitoConversationMessageRecord,
  type AvitoConversationRecord,
  type AvitoConversationStorage,
} from "../src/application/ingestion/avito-conversation-storage.js";
import { persistAvitoConversationHistory } from "../src/application/ingestion/avito-conversation-ingestor.js";
import { AvitoConversationSyncService } from "../src/application/ingestion/avito-conversation-sync.js";
import { readAvitoConversationMessages } from "../src/application/ingestion/avito-conversation-reader.js";

const hmacKey = "synthetic-conversation-hmac-key-with-at-least-32-characters";
const encryptionKey = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");

class MemoryConversationStore implements AvitoConversationStorage {
  conversations = new Map<string, AvitoConversationRecord>();
  messages = new Map<string, AvitoConversationMessageRecord>();
  async saveConversation(record: AvitoConversationRecord): Promise<void> {
    const key = record.avitoAccountId + ":" + record.conversationRefHash;
    const existing = this.conversations.get(key);
    if (existing && existing.id !== record.id) throw new Error("conversation identity conflict");
    this.conversations.set(key, existing ?? record);
  }
  async listConversations(input: { avitoAccountId: number; limit: number; offset: number }): Promise<AvitoConversationRecord[]> {
    return [...this.conversations.values()]
      .filter(record => record.avitoAccountId === input.avitoAccountId)
      .slice(input.offset, input.offset + input.limit);
  }
  async listMessages(input: { conversationId: string; limit: number; offset: number }): Promise<AvitoConversationMessageRecord[]> {
    return [...this.messages.values()]
      .filter(record => record.conversationId === input.conversationId)
      .sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .slice(input.offset, input.offset + input.limit);
  }
  async saveMessage(record: AvitoConversationMessageRecord): Promise<"INSERTED" | "ALREADY_EXISTS"> {
    const key = record.conversationId + ":" + record.messageRefHash;
    const existing = this.messages.get(key);
    if (existing) {
      if (existing.direction !== record.direction || existing.bodyFingerprint !== record.bodyFingerprint) {
        throw new Error("message identity conflict");
      }
      return "ALREADY_EXISTS";
    }
    this.messages.set(key, record);
    return "INSERTED";
  }
  async claimSyncLease(): Promise<boolean> { return true; }
  async renewSyncLease(): Promise<boolean> { return true; }
  async completeSync(): Promise<boolean> { return true; }
  async failSync(): Promise<boolean> { return true; }
  async startSyncRun(): Promise<void> {}
  async finishSyncRun(): Promise<void> {}
}

test("persists chat and message metadata with encrypted identifiers and content, no CRM dependency", async () => {
  const store = new MemoryConversationStore();
  const chat = {
    id: "provider-chat-42",
    created: 1790000000,
    updated: 1790000300,
    context: { type: "item", value: { id: 987654, title: "Not persisted" } },
    users: [{ id: 12345, name: "Buyer Name", profile_url: "https://private.example" }],
    last_message: { id: "provider-message-2", direction: "in", type: "text", created: 1790000300 },
  };
  const messages = [{
    id: "provider-message-1", direction: "in", type: "text", created: 1790000100, is_read: true,
    author_id: 12345, content: { text: "My phone is +7 900 000-00-00" },
  }, {
    id: "provider-message-2", direction: "out", type: "text", created: 1790000300,
    content: { text: "I can send the presentation here" },
  }];
  const first = await persistAvitoConversationHistory(store, {
    avitoAccountId: 321, chat, messages, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
    resolveListing: externalId => externalId === "987654" ? "listing-uuid" : undefined,
  });

  assert.equal(first.messagesInserted, 2);
  assert.equal(first.messagesAlreadyPresent, 0);
  assert.equal(store.conversations.size, 1);
  assert.equal(store.messages.size, 2);
  const conversation = [...store.conversations.values()][0]!;
  assert.equal(conversation.listingId, "listing-uuid");
  assert.equal(conversation.listingExternalItemId, "987654");
  assert.equal(decryptAvitoValue(conversation.providerChatId, encryptionKey, `avito-chat:321:${conversation.conversationRefHash}`), "provider-chat-42");
  assert.equal("crmPersonMatch" in conversation, false);
  const records = [...store.messages.values()];
  assert.equal(decryptAvitoValue(records[0]!.providerMessageId, encryptionKey, `avito-message-id:${records[0]!.conversationId}:${records[0]!.messageRefHash}`), "provider-message-1");
  const encryptedBody = records[0]!.body!;
  assert.equal(JSON.parse(decryptAvitoValue(encryptedBody, encryptionKey, `avito-message-body:${records[0]!.conversationId}:${records[0]!.messageRefHash}`)).text, "My phone is +7 900 000-00-00");
  assert.equal(records[0]!.safeMetadata?.isRead, true);
  assert.equal(JSON.stringify(conversation).includes("provider-chat-42"), false);
  assert.equal(JSON.stringify(records).includes("provider-message-1"), false);
  assert.equal(JSON.stringify(records).includes("+7 900"), false);
  assert.equal(JSON.stringify(records).includes("Buyer Name"), false);
  assert.equal(JSON.stringify(records).includes("private.example"), false);

  const readable = await readAvitoConversationMessages(store, {
    conversation, encryptionKey, limit: 10, offset: 0,
  });
  assert.equal(readable.length, 2);
  assert.deepEqual(readable[0]?.content, { text: "My phone is +7 900 000-00-00" });
  assert.equal("providerMessageId" in readable[0]!, false);
  assert.equal("personKey" in readable[0]!, false);
});

test("reprocessing the same provider page keeps stable identities and counts duplicates", async () => {
  const store = new MemoryConversationStore();
  const input = {
    avitoAccountId: 321,
    chat: { id: "chat-1", context: { type: "item", value: { id: 111 } } },
    messages: [{ id: "message-1", direction: "in" as const, type: "text", created: 1790000000, content: { text: "hello" } }],
    hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  };
  const first = await persistAvitoConversationHistory(store, input);
  const second = await persistAvitoConversationHistory(store, input);
  assert.equal(first.conversationId, second.conversationId);
  assert.equal(first.messagesInserted, 1);
  assert.equal(second.messagesInserted, 0);
  assert.equal(second.messagesAlreadyPresent, 1);
  assert.equal(store.messages.size, 1);
});

test("rejects malformed provider identity, timestamps and non-object message entries", async () => {
  const store = new MemoryConversationStore();
  await assert.rejects(() => persistAvitoConversationHistory(store, {
    avitoAccountId: 0, chat: { id: "chat" }, messages: [], hmacKey, encryptionKey, encryptionKeyVersion: "k1",
  }), /account ID/);
  await assert.rejects(() => persistAvitoConversationHistory(store, {
    avitoAccountId: 321, chat: { id: "chat", created: -1 }, messages: [], hmacKey, encryptionKey, encryptionKeyVersion: "k1",
  }), /Unix timestamp/);
  await assert.rejects(() => persistAvitoConversationHistory(store, {
    avitoAccountId: 321, chat: { id: "chat" }, messages: [null], hmacKey, encryptionKey, encryptionKeyVersion: "k1",
  }), /must be an object/);
});

test("sync coordinator reads chat and message pages, persists encrypted records and completes its lease", async () => {
  const store = new MemoryConversationStore();
  const calls: string[] = [];
  const service = new AvitoConversationSyncService({
    async listChats(input) {
      calls.push("chats:" + input.offset);
      return { chats: input.offset === 0 ? [{
        id: "sync-chat-1", created: 1790000000, updated: 1790000100,
        context: { type: "item", value: { id: 777 } },
        last_message: { created: 1790000100 },
      }] : [] };
    },
    async chatMessages(input) {
      calls.push("messages:" + input.offset);
      return input.offset === 0 ? [{
        id: "sync-message-1", direction: "in", type: "text", created: 1790000100,
        content: { text: "Synthetic enquiry" },
      }] : [];
    },
  }, store, {
    now: () => new Date("2026-12-23T10:00:00.000Z"),
    resolveListing: id => id === "777" ? "listing-sync-1" : undefined,
  });

  const result = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });

  assert.equal(result.status, "SUCCEEDED");
  assert.equal(result.chatsReceived, 1);
  assert.equal(result.messagesReceived, 1);
  assert.equal(result.messagesInserted, 1);
  assert.deepEqual(calls, ["chats:0", "messages:0"]);
  assert.equal(store.conversations.size, 1);
  assert.equal(store.messages.size, 1);
});

test("sync coordinator does not start a second run while another worker owns the lease", async () => {
  const store = new MemoryConversationStore();
  store.claimSyncLease = async () => false;
  const service = new AvitoConversationSyncService({
    async listChats() { throw new Error("must not call Avito read client while lease is busy"); },
    async chatMessages() { throw new Error("must not call Avito read client while lease is busy"); },
  }, store);
  const result = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(result.status, "BUSY");
  assert.equal(result.syncRunId, undefined);
});
