import assert from "node:assert/strict";
import test from "node:test";
import {
  type AvitoConversationMessageRecord,
  type AvitoConversationRecord,
  type AvitoConversationStorage,
} from "../src/application/ingestion/avito-conversation-storage.js";
import { AvitoConversationSyncService, nextAvitoConversationSyncDelayMs } from "../src/application/ingestion/avito-conversation-sync.js";
import { readAvitoConversationMessages } from "../src/application/ingestion/avito-conversation-reader.js";

const hmacKey = "synthetic-conversation-hmac-key-with-at-least-32-characters";
const encryptionKey = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");

class MemoryConversationStore implements AvitoConversationStorage {
  conversations = new Map<string, AvitoConversationRecord>();
  messages = new Map<string, AvitoConversationMessageRecord>();
  leaseOwner?: string;
  syncRuns = new Map<string, Record<string, unknown>>();
  incompleteHistory = new Set<string>();

  private conversationLocks = new Map<string, Promise<void>>();
  lockKeys: string[] = [];

  async withConversationLock<T>(key: string, work: () => Promise<T>): Promise<T> {
    this.lockKeys.push(key);
    const previous=this.conversationLocks.get(key);
    let release!:()=>void;
    const current=new Promise<void>(resolve=>{release=resolve;});
    this.conversationLocks.set(key,current);
    if(previous) await previous;
    try { return await work(); }
    finally { release(); if(this.conversationLocks.get(key)===current) this.conversationLocks.delete(key); }
  }
  async saveConversation(record: AvitoConversationRecord): Promise<void> {
    const key = record.avitoAccountId + ":" + record.conversationRefHash;
    const existing = this.conversations.get(key);
    if (existing && existing.id !== record.id) throw new Error("conversation identity conflict");
    this.conversations.set(key, existing ? { ...existing, historyComplete: record.historyComplete === undefined ? existing.historyComplete : record.historyComplete } : { ...record, historyComplete: record.historyComplete ?? false });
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
  async listConversations(input: { avitoAccountId: number; limit: number; offset: number }): Promise<AvitoConversationRecord[]> {
    return [...this.conversations.values()].filter(x => x.avitoAccountId === input.avitoAccountId)
      .slice(input.offset, input.offset + input.limit);
  }
  async listMessages(input: { conversationId: string; limit: number; offset: number }): Promise<AvitoConversationMessageRecord[]> {
    return [...this.messages.values()].filter(x => x.conversationId === input.conversationId)
      .sort((a,b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
      .slice(input.offset, input.offset + input.limit);
  }
  async isConversationHistoryComplete(conversationId: string): Promise<boolean> {
    const conversation=[...this.conversations.values()].find(record=>record.id===conversationId);
    return conversation?.historyComplete ?? !this.incompleteHistory.has(conversationId);
  }
  async markConversationHistoryIncomplete(conversationId: string): Promise<void> {
    this.incompleteHistory.add(conversationId);
    for (const [key,record] of this.conversations) {
      if (record.id===conversationId) this.conversations.set(key,{...record,historyComplete:false});
    }
  }
  async claimSyncLease(input: { owner: string }): Promise<boolean> {
    if (this.leaseOwner) return false;
    this.leaseOwner = input.owner;
    return true;
  }
  async renewSyncLease(input: { owner: string }): Promise<boolean> { return this.leaseOwner === input.owner; }
  async completeSync(input: { owner: string }): Promise<boolean> {
    if (this.leaseOwner !== input.owner) return false;
    this.leaseOwner = undefined;
    return true;
  }
  async failSync(input: { owner: string }): Promise<boolean> {
    if (this.leaseOwner !== input.owner) return false;
    this.leaseOwner = undefined;
    return true;
  }
  async startSyncRun(input: { id: string }): Promise<void> { this.syncRuns.set(input.id, { status: "RUNNING" }); }
  async finishSyncRun(input: { id: string; status: string }): Promise<void> {
    const run = this.syncRuns.get(input.id);
    if (run) run.status = input.status;
  }
}

const fixedNow = () => new Date("2026-12-23T10:00:00.000Z");

test("a busy account retries after its lease window instead of sleeping for the full sync interval", () => {
  assert.equal(nextAvitoConversationSyncDelayMs("BUSY", 86_400_000, 120_000), 120_000);
  assert.equal(nextAvitoConversationSyncDelayMs("BUSY", 60_000, 120_000), 60_000);
  assert.equal(nextAvitoConversationSyncDelayMs("SUCCEEDED", 86_400_000, 120_000), 86_400_000);
  assert.equal(nextAvitoConversationSyncDelayMs("PARTIAL", 86_400_000, 120_000), 86_400_000);
  assert.throws(() => nextAvitoConversationSyncDelayMs("BUSY", 0, 120_000), /positive integers/);
});

test("sync reads Avito chat pages and persists encrypted history without CRM", async () => {
  const store = new MemoryConversationStore();
  const calls: string[] = [];
  let providerHistory: unknown[] = [{
    id: "sync-message-1", direction: "in", type: "text", created: 1790000100,
    content: { text: "Synthetic enquiry" },
  }];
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
      return input.offset === 0 ? providerHistory : [];
    },
  }, store, {
    now: fixedNow,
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
  const conversations = await store.listConversations({ avitoAccountId: 321, limit: 10, offset: 0 });
  assert.deepEqual(store.lockKeys,[`321:${conversations[0]!.conversationRefHash}`]);
  assert.equal(conversations.length, 1);
  assert.equal(conversations[0]?.listingId, "listing-sync-1");
  assert.equal(conversations[0]?.historyComplete, true);
  const readable = await readAvitoConversationMessages(store, {
    conversation: conversations[0]!, encryptionKey, encryptionKeyVersion: "test-k1", limit: 10,
  });
  assert.deepEqual(readable[0]?.content, { text: "Synthetic enquiry" });
  assert.equal("personKey" in readable[0]!, false);
  assert.equal(store.leaseOwner, undefined);
  assert.equal([...store.syncRuns.values()][0]?.status, "SUCCEEDED");

  // A repeated sync sees the persisted message at the head and does not rewrite it.
  calls.length = 0;
  const repeated = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(repeated.status, "SUCCEEDED");
  assert.equal(repeated.messagesInserted, 0);
  assert.equal(repeated.messagesAlreadyPresent, 0);
  assert.equal(store.messages.size, 1);
  assert.deepEqual(calls, ["chats:0", "messages:0"]);

  // A conversation created by a webhook is incomplete. A full history scan must
  // continue past its known overlap and recover the older messages.
  const conversationId = conversations[0]!.id;
  await store.markConversationHistoryIncomplete(conversationId);
  providerHistory = [
    ...Array.from({ length: 249 }, (_, index) => ({
      id: "backfill-message-" + (index + 2), direction: "in" as const, type: "text",
      created: 1790000500 - index, content: { text: "Backfilled message " + index },
    })),
    { id: "sync-message-1", direction: "in", type: "text", created: 1790000100, content: { text: "Synthetic enquiry" } },
  ];
  const backfill = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(backfill.status, "SUCCEEDED");
  assert.equal(backfill.messagesInserted, 249);
  assert.equal(store.messages.size, 250);
  assert.equal([...store.conversations.values()][0]?.historyComplete, true);

  // Once backfill proves completeness, the next sync can safely stop at overlap.
  providerHistory = [
    { id: "sync-message-251", direction: "in", type: "text", created: 1790000500, content: { text: "New enquiry" } },
    { id: "backfill-message-2", direction: "in", type: "text", created: 1790000200, content: { text: "Backfilled message 0" } },
  ];
  const incremental = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(incremental.status, "SUCCEEDED");
  assert.equal(incremental.messagesInserted, 1);
  assert.equal(store.messages.size, 251);
  assert.equal([...store.conversations.values()][0]?.historyComplete, true);
});

test("sync does not start a second worker while another owner holds the account lease", async () => {
  const store = new MemoryConversationStore();
  store.leaseOwner = "another-worker";
  const service = new AvitoConversationSyncService({
    async listChats() { throw new Error("must not fetch while lease is busy"); },
    async chatMessages() { throw new Error("must not fetch while lease is busy"); },
  }, store, { now: fixedNow });
  const result = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(result.status, "BUSY");
  assert.equal(result.syncRunId, undefined);
});

test("sync isolates one broken chat and records a partial run while preserving successful chats", async () => {
  const store = new MemoryConversationStore();
  const service = new AvitoConversationSyncService({
    async listChats() {
      return { chats: [
        { id: "broken-chat", context: { type: "item", value: { id: 1 } } },
        { id: "good-chat", context: { type: "item", value: { id: 2 } } },
      ] };
    },
    async chatMessages(input) {
      if (input.chatId === "broken-chat") throw new Error("synthetic read failure");
      return [{ id: "good-message", direction: "in", type: "text", created: 1790000100, content: { text: "ok" } }];
    },
  }, store, { now: fixedNow });

  const result = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(result.status, "PARTIAL");
  assert.equal(result.errorCode, "CHAT_HISTORY_FAILED");
  assert.equal(store.conversations.size, 1);
  assert.equal(store.messages.size, 1);
  assert.equal(store.leaseOwner, undefined);
  assert.equal([...store.syncRuns.values()][0]?.status, "PARTIAL");
});


test("history pagination cap remains durable across later incremental syncs", async () => {
  const store = new MemoryConversationStore();
  const allMessages = Array.from({ length: 1100 }, (_, index) => ({
    id: "history-message-" + index,
    direction: "in" as const,
    type: "text",
    created: 1790000000 + (1100 - index),
    content: { text: "Synthetic history " + index },
  }));
  const service = new AvitoConversationSyncService({
    async listChats() {
      return { chats: [{ id: "history-cap-chat", context: { type: "item", value: { id: 778 } } }] };
    },
    async chatMessages(input) {
      return allMessages.slice(input.offset, input.offset + input.limit);
    },
  }, store, { now: fixedNow });

  const first = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(first.status, "PARTIAL");
  assert.equal(first.errorCode, "MESSAGE_HISTORY_LIMIT_REACHED");
  assert.equal([...store.conversations.values()][0]?.historyComplete, false);
  assert.equal(store.messages.size, 1100);

  const second = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });
  assert.equal(second.status, "PARTIAL");
  assert.equal(second.errorCode, "MESSAGE_HISTORY_LIMIT_REACHED");
  assert.equal(second.messagesInserted, 0);
  assert.equal(second.messagesAlreadyPresent, 1000);
  assert.equal([...store.conversations.values()][0]?.historyComplete, false);
  assert.equal(store.messages.size, 1100);
});

test("sync stops before persisting a chat when its account lease expires during history retrieval", async () => {
  const store = new MemoryConversationStore();
  let renewals = 0;
  store.renewSyncLease = async input => {
    renewals++;
    return renewals < 3 && store.leaseOwner === input.owner;
  };
  let messageReads = 0;
  const service = new AvitoConversationSyncService({
    async listChats() {
      return { chats: [{ id: "lease-expiry-chat" }] };
    },
    async chatMessages() {
      messageReads++;
      return [{
        id: "lease-expiry-message", direction: "in", type: "text",
        created: 1790000100, content: { text: "Must not persist after lease loss" },
      }];
    },
  }, store, { now: fixedNow });

  const result = await service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
  });

  assert.equal(result.status, "FAILED");
  assert.equal(result.errorCode, "SYNC_LEASE_LOST");
  assert.equal(renewals, 3);
  assert.equal(messageReads, 1);
  assert.equal(store.conversations.size, 0);
  assert.equal(store.messages.size, 0);
  assert.equal(store.leaseOwner, undefined);
  assert.equal([...store.syncRuns.values()][0]?.status, "FAILED");
});

test("sync aborts at a provider page boundary and leaves no partially complete history", async () => {
  const store = new MemoryConversationStore();
  const controller = new AbortController();
  let releaseHistory!: (value: unknown) => void;
  let notifyHistoryRequested!: () => void;
  const historyRequested = new Promise<void>(resolve => { notifyHistoryRequested = resolve; });
  const historyResponse = new Promise<unknown>(resolve => { releaseHistory = resolve; });
  const service = new AvitoConversationSyncService({
    async listChats() {
      return { chats: [{ id: "shutdown-chat" }] };
    },
    async chatMessages() {
      notifyHistoryRequested();
      return historyResponse;
    },
  }, store, { now: fixedNow });

  const syncing = service.syncAccount({
    avitoAccountId: 321, hmacKey, encryptionKey, encryptionKeyVersion: "test-k1",
    signal: controller.signal,
  });
  await historyRequested;
  controller.abort();
  releaseHistory([{
    id: "shutdown-message", direction: "in", type: "text",
    created: 1790000100, content: { text: "Must not persist after shutdown" },
  }]);

  const result = await syncing;
  assert.equal(result.status, "FAILED");
  assert.equal(result.errorCode, "SYNC_CANCELLED");
  assert.equal(store.conversations.size, 0);
  assert.equal(store.messages.size, 0);
  assert.equal(store.leaseOwner, undefined);
  assert.equal([...store.syncRuns.values()][0]?.status, "FAILED");
});

