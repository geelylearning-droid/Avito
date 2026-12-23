import { randomUUID } from "node:crypto";
import type { AvitoConversationStorage } from "./avito-conversation-storage.js";
import {
  avitoConversationReferenceHash,
  avitoConversationStorageId,
  avitoMessageReferenceHash,
  persistAvitoConversationPage,
} from "./avito-conversation-persistence-adapter.js";

const PAGE_SIZE = 100;
const MAX_OFFSET = 1000;

type Row = Record<string, unknown>;

function asRow(value: unknown): Row | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : undefined;
}

function extractChats(value: unknown): unknown[] {
  const response = asRow(value);
  if (!response || !Array.isArray(response.chats)) {
    throw new Error("Avito chat list response must contain a chats array");
  }
  return response.chats;
}

function extractMessages(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("Avito message history response must be an array");
  return value;
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("lease")) return "SYNC_LEASE_LOST";
  if (message.includes("cancelled")) return "SYNC_CANCELLED";
  if (message.includes("message history response")) return "INVALID_MESSAGE_PAGE";
  if (message.includes("chat list response")) return "INVALID_CHAT_PAGE";
  return "SYNC_FAILED";
}

export interface AvitoConversationSyncClient {
  listChats(input: { limit: number; offset: number; userId?: number }): Promise<unknown>;
  chatMessages(input: { chatId: string; limit: number; offset: number; userId?: number }): Promise<unknown>;
}

export interface AvitoConversationSyncResult {
  status: "BUSY" | "SUCCEEDED" | "PARTIAL" | "FAILED";
  syncRunId?: string;
  chatsReceived: number;
  messagesReceived: number;
  messagesInserted: number;
  messagesAlreadyPresent: number;
  errorCode?: string;
}

/** Retry a busy account after its current lease should have expired; normal cycles keep their configured cadence. */
export function nextAvitoConversationSyncDelayMs(
  status: AvitoConversationSyncResult["status"], intervalMs: number, leaseMs: number,
): number {
  if (!Number.isSafeInteger(intervalMs) || intervalMs < 1 || !Number.isSafeInteger(leaseMs) || leaseMs < 1) {
    throw new Error("Avito conversation sync schedule values must be positive integers");
  }
  return status === "BUSY" ? Math.min(intervalMs, leaseMs) : intervalMs;
}


/**
 * Offline-testable account sync coordinator. It only calls the injected read
 * facade; it never sends messages, marks chats read, registers webhooks or calls CRM.
 */
export class AvitoConversationSyncService {
  constructor(
    private readonly client: AvitoConversationSyncClient,
    private readonly store: AvitoConversationStorage,
    private readonly options: {
      now?: () => Date;
      leaseMs?: number;
      resolveListing?: (externalItemId: string) => string | undefined;
    } = {},
  ) {}

  async syncAccount(input: {
    avitoAccountId: number;
    hmacKey: string;
    encryptionKey: Buffer;
    encryptionKeyVersion: string;
    userId?: number;
    leaseOwner?: string;
    signal?: AbortSignal;
  }): Promise<AvitoConversationSyncResult> {
    const now = this.options.now ?? (() => new Date());
    const leaseMs = this.options.leaseMs ?? 120_000;
    if (!Number.isSafeInteger(input.avitoAccountId) || input.avitoAccountId <= 0 ||
        !Number.isSafeInteger(leaseMs) || leaseMs < 10_000) {
      throw new Error("Avito conversation sync account or lease configuration is invalid");
    }
    if (input.leaseOwner !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.leaseOwner)) {
      throw new Error("Avito conversation sync lease owner must be a UUID");
    }
    const syncRunId = input.leaseOwner ?? randomUUID();
    if (input.signal?.aborted) {
      return { status:"FAILED", chatsReceived:0, messagesReceived:0, messagesInserted:0, messagesAlreadyPresent:0, errorCode:"SYNC_CANCELLED" };
    }
    const startedAt = now().toISOString();
    const initialExpiry = new Date(Date.parse(startedAt) + leaseMs).toISOString();
    const claimed = await this.store.claimSyncLease({
      avitoAccountId: input.avitoAccountId, owner: syncRunId, now: startedAt, expiresAt: initialExpiry,
    });
    if (!claimed) {
      return { status: "BUSY", chatsReceived: 0, messagesReceived: 0, messagesInserted: 0, messagesAlreadyPresent: 0 };
    }

    let runStarted = false;
    let runFinished = false;
    let chatsRequested = 0;
    let chatsReceived = 0;
    let messagesReceived = 0;
    let messagesInserted = 0;
    let messagesAlreadyPresent = 0;
    let lastObservedMessageAt: string | undefined;
    let partial = false;
    let partialErrorCode: string | undefined;

    const renewLease = async (): Promise<void> => {
      const current = now().toISOString();
      const expiresAt = new Date(Date.parse(current) + leaseMs).toISOString();
      const renewed = await this.store.renewSyncLease({
        avitoAccountId: input.avitoAccountId, owner: syncRunId, now: current, expiresAt,
      });
      if (!renewed) throw new Error("Avito conversation sync lease was lost");
    };

    const assertNotAborted = ():void => {
      if(input.signal?.aborted) throw new Error("Avito conversation sync was cancelled");
    };

    try {
      assertNotAborted();
      await this.store.startSyncRun({ id: syncRunId, avitoAccountId: input.avitoAccountId, startedAt });
      assertNotAborted();
      runStarted = true;

      for (let chatOffset = 0; chatOffset <= MAX_OFFSET; chatOffset += PAGE_SIZE) {
        assertNotAborted();
        await renewLease();
        chatsRequested += PAGE_SIZE;
        const chats = extractChats(await this.client.listChats({
          limit: PAGE_SIZE, offset: chatOffset, ...(input.userId === undefined ? {} : { userId: input.userId }),
        }));
        assertNotAborted();
        chatsReceived += chats.length;

        for (const chat of chats) {
          assertNotAborted();
          const chatRow = asRow(chat);
          if (!chatRow || typeof chatRow.id !== "string" || !chatRow.id.trim()) {
            partial = true;
            partialErrorCode ??= "INVALID_CHAT_RECORD";
            continue;
          }

          try {
            // The upstream messages endpoint is newest-first. Complete histories stop
            // at the first known message; incomplete histories continue past known
            // overlap so older messages can be backfilled before completeness is restored.
            const chatRefHash = avitoConversationReferenceHash(chatRow.id, input.hmacKey);
            const chatId = chatRow.id;
            const conversationId = avitoConversationStorageId(input.avitoAccountId, chatRefHash);
            await this.store.withConversationLock(`${input.avitoAccountId}:${chatRefHash}`, async () => {
            const historyWasComplete = await this.store.isConversationHistoryComplete(conversationId);
            const knownMessages = await this.store.listMessages({ conversationId, limit: 100, offset: 0 });
            const knownMessageHashes = new Set(knownMessages.map(message => message.messageRefHash));
            const messages: unknown[] = [];
            let overlapFound = false;
            let historyEndReached = false;
            let historyLimitReached = false;
            for (let messageOffset = 0; messageOffset <= MAX_OFFSET; messageOffset += PAGE_SIZE) {
              await renewLease();
              const page = extractMessages(await this.client.chatMessages({
                chatId, limit: PAGE_SIZE, offset: messageOffset,
                ...(input.userId === undefined ? {} : { userId: input.userId }),
              }));
              assertNotAborted();
              messagesReceived += page.length;
              for (const rawMessage of page) {
                const message = asRow(rawMessage);
                if (typeof message?.created === "number" && Number.isSafeInteger(message.created) && message.created > 0) {
                  const observedAt = new Date(message.created * 1000).toISOString();
                  if (!lastObservedMessageAt || Date.parse(observedAt) > Date.parse(lastObservedMessageAt)) {
                    lastObservedMessageAt = observedAt;
                  }
                }
                if (typeof message?.id === "string" && message.id.trim()) {
                  const messageHash = avitoMessageReferenceHash(chatRefHash, message.id, input.hmacKey);
                  if (knownMessageHashes.has(messageHash)) {
                    if (historyWasComplete) {
                      overlapFound = true;
                      break;
                    }
                    // Incomplete histories must scan past known overlap to backfill older rows.
                    continue;
                  }
                }
                messages.push(rawMessage);
              }
              if (overlapFound) break;
              if (page.length < PAGE_SIZE) {
                historyEndReached = true;
                break;
              }
              if (messageOffset === MAX_OFFSET) historyLimitReached = true;
            }
            assertNotAborted();
            await renewLease();
            const context = asRow(asRow(chatRow.context)?.value);
            const rawExternalId = context?.id;
            const externalItemId = typeof rawExternalId === "number" && Number.isSafeInteger(rawExternalId) && rawExternalId > 0
              ? String(rawExternalId)
              : typeof rawExternalId === "string" && /^\d+$/.test(rawExternalId) && Number.isSafeInteger(Number(rawExternalId)) && Number(rawExternalId) > 0
                ? rawExternalId
                : undefined;
            const listingId = externalItemId ? this.options.resolveListing?.(externalItemId) : undefined;
            const historyComplete = historyWasComplete ? !historyLimitReached : historyEndReached;
            if (!historyComplete) {
              partial = true;
              if (historyLimitReached) {
                if (!partialErrorCode || partialErrorCode === "MESSAGE_HISTORY_INCOMPLETE") {
                  partialErrorCode = "MESSAGE_HISTORY_LIMIT_REACHED";
                }
              } else {
                partialErrorCode ??= "MESSAGE_HISTORY_INCOMPLETE";
              }
            }
            const persisted = await persistAvitoConversationPage({
              store: this.store,
              config: {
                avitoAccountId: input.avitoAccountId,
                referenceHmacKey: input.hmacKey,
                encryptionKey: input.encryptionKey,
                encryptionKeyVersion: input.encryptionKeyVersion,
              },
              chat,
              messages,
              historyComplete,
              ...(externalItemId ? { listing: { externalItemId, ...(listingId ? { listingId } : {}) } } : {}),
            });
            messagesInserted += persisted.insertedMessages;
            messagesAlreadyPresent += persisted.existingMessages;
            assertNotAborted();
            if (!historyComplete) {
              await this.store.markConversationHistoryIncomplete(persisted.conversationId);
            }
            });
          } catch (error) {
            if (input.signal?.aborted || error instanceof Error && error.message.toLowerCase().includes("lease")) throw error;
            partial = true;
            partialErrorCode ??= "CHAT_HISTORY_FAILED";
          }
        }

        if (chats.length < PAGE_SIZE) break;
        if (chatOffset === MAX_OFFSET) {
          partial = true;
          partialErrorCode ??= "CHAT_LIST_LIMIT_REACHED";
        }
      }

      assertNotAborted();
      const completedAt = now().toISOString();
      const status = partial ? "PARTIAL" : "SUCCEEDED";
      if (partial) {
        await this.store.failSync({
          avitoAccountId: input.avitoAccountId, owner: syncRunId, failedAt: completedAt,
          errorCode: partialErrorCode ?? "PARTIAL_SYNC",
        });
      } else {
        const released = await this.store.completeSync({
          avitoAccountId: input.avitoAccountId, owner: syncRunId, completedAt,
          ...(lastObservedMessageAt ? { lastObservedMessageAt } : {}),
        });
        if (!released) throw new Error("Avito conversation sync lease was lost before completion");
      }
      await this.store.finishSyncRun({
        id: syncRunId, status, completedAt, chatsRequested, chatsReceived,
        messagesReceived, messagesSaved: messagesInserted,
        ...(partialErrorCode ? { errorCode: partialErrorCode } : {}),
      });
      runFinished = true;
      return {
        status, syncRunId, chatsReceived, messagesReceived, messagesInserted, messagesAlreadyPresent,
        ...(partialErrorCode ? { errorCode: partialErrorCode } : {}),
      };
    } catch (error) {
      const failedAt = now().toISOString();
      const code = errorCode(error);
      if (runStarted && !runFinished) {
        try {
          await this.store.finishSyncRun({
            id: syncRunId, status: "FAILED", completedAt: failedAt, chatsRequested, chatsReceived,
            messagesReceived, messagesSaved: messagesInserted, errorCode: code,
          });
        } catch { /* preserve the original failure; lease expiry remains the recovery path */ }
      }
      try {
        await this.store.failSync({
          avitoAccountId: input.avitoAccountId, owner: syncRunId, failedAt, errorCode: code,
        });
      } catch { /* preserve the original failure; lease expiry remains the recovery path */ }
      return {
        status: "FAILED", syncRunId, chatsReceived, messagesReceived, messagesInserted,
        messagesAlreadyPresent, errorCode: code,
      };
    }
  }
}
