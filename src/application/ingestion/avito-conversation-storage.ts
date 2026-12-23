import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";

export interface EncryptedAvitoValue {
  ciphertext: Buffer;
  nonce: Buffer;
  authTag: Buffer;
  keyVersion: string;
}

export interface AvitoConversationRecord {
  id: string;
  avitoAccountId: number;
  conversationRefHash: string;
  providerChatId: EncryptedAvitoValue;
  listingId?: string;
  listingExternalItemId?: string;
  chatType?: string;
  providerCreatedAt?: string;
  providerUpdatedAt?: string;
  lastMessageAt?: string;
  historyComplete?: boolean;
}

export interface AvitoConversationMessageRecord {
  id: string;
  conversationId: string;
  messageRefHash: string;
  providerMessageId: EncryptedAvitoValue;
  direction: "in" | "out";
  contentType: string;
  occurredAt: string;
  body?: EncryptedAvitoValue;
  bodyFingerprint?: string;
  safeMetadata?: Record<string, string | number | boolean | null>;
}

export interface StoredAvitoConversation extends AvitoConversationRecord {}

export interface StoredAvitoConversationMessage extends AvitoConversationMessageRecord {}

export interface AvitoConversationStorage {
  /** Serialize webhook and periodic refreshes of the same account conversation across processes. */
  withConversationLock<T>(key: string, work: () => Promise<T>): Promise<T>;
  saveConversation(record: AvitoConversationRecord): Promise<void>;
  saveMessage(record: AvitoConversationMessageRecord): Promise<"INSERTED" | "ALREADY_EXISTS">;
  listConversations(input: { avitoAccountId: number; limit: number; offset: number }): Promise<StoredAvitoConversation[]>;
  listMessages(input: { conversationId: string; limit: number; offset: number }): Promise<StoredAvitoConversationMessage[]>;
  isConversationHistoryComplete(conversationId: string): Promise<boolean>;
  markConversationHistoryIncomplete(conversationId: string): Promise<void>;
  claimSyncLease(input: { avitoAccountId: number; owner: string; now: string; expiresAt: string }): Promise<boolean>;
  renewSyncLease(input: { avitoAccountId: number; owner: string; now: string; expiresAt: string }): Promise<boolean>;
  completeSync(input: { avitoAccountId: number; owner: string; completedAt: string; lastObservedMessageAt?: string }): Promise<boolean>;
  failSync(input: { avitoAccountId: number; owner: string; failedAt: string; errorCode: string }): Promise<boolean>;
  startSyncRun(input: { id: string; avitoAccountId: number; startedAt: string }): Promise<void>;
  finishSyncRun(input: {
    id: string;
    status: "SUCCEEDED" | "FAILED" | "PARTIAL";
    completedAt: string;
    chatsRequested: number;
    chatsReceived: number;
    messagesReceived: number;
    messagesSaved: number;
    errorCode?: string;
  }): Promise<void>;
}

export interface AvitoIdentityLink {
  provider: "AVITO";
  providerAccountId: number;
  providerSubjectRefHash: string;
  targetSystem: string;
  targetSubjectRef: string;
  linkMethod: "HUMAN_CONFIRMED" | "EXTERNAL_VERIFIED";
  linkedAt: string;
}

/**
 * Envelope primitive for provider identifiers and message text. The caller must
 * supply a dedicated 32-byte key from a secret manager, never a repository file.
 */
export function encryptAvitoValue(
  plaintext: string,
  key: Buffer,
  keyVersion: string,
  associatedData?: string,
): EncryptedAvitoValue {
  if (key.length !== 32) throw new Error("Avito conversation encryption key must be 32 bytes");
  if (!keyVersion.trim()) throw new Error("Encryption key version is required");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  if (associatedData !== undefined) cipher.setAAD(Buffer.from(associatedData, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return { ciphertext, nonce, authTag: cipher.getAuthTag(), keyVersion };
}

export function decryptAvitoValue(value: EncryptedAvitoValue, key: Buffer, associatedData?: string): string {
  if (key.length !== 32) throw new Error("Avito conversation encryption key must be 32 bytes");
  if (value.nonce.length !== 12 || value.authTag.length !== 16) {
    throw new Error("Avito conversation encrypted value has invalid AES-GCM parameters");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, value.nonce);
  if (associatedData !== undefined) decipher.setAAD(Buffer.from(associatedData, "utf8"));
  decipher.setAuthTag(value.authTag);
  return Buffer.concat([decipher.update(value.ciphertext), decipher.final()]).toString("utf8");
}

export function fingerprintAvitoBody(plaintext: string, key: Buffer): string {
  if (key.length < 32) throw new Error("Avito message fingerprint HMAC key must contain at least 32 bytes");
  return createHmac("sha256", key).update("avito-message-body-v1:" + plaintext, "utf8").digest("hex");
}

export function validateAvitoConversationRecord(record: AvitoConversationRecord): void {
  if (!record.id.trim() || !Number.isSafeInteger(record.avitoAccountId) || record.avitoAccountId <= 0) {
    throw new Error("Avito conversation identity is invalid");
  }
  if (!/^[a-f0-9]{64}$/i.test(record.conversationRefHash)) throw new Error("Conversation reference hash is invalid");
  if (record.providerChatId.ciphertext.length === 0 || record.providerChatId.nonce.length !== 12 ||
      record.providerChatId.authTag.length !== 16 || !record.providerChatId.keyVersion.trim()) {
    throw new Error("Encrypted provider chat ID envelope is incomplete");
  }
  for (const [field, value] of Object.entries({
    providerCreatedAt: record.providerCreatedAt,
    providerUpdatedAt: record.providerUpdatedAt,
    lastMessageAt: record.lastMessageAt,
  })) {
    if (value !== undefined && !Number.isFinite(Date.parse(value))) throw new Error(`Invalid conversation ${field}`);
  }
}

export function validateAvitoConversationMessageRecord(record: AvitoConversationMessageRecord): void {
  if (!record.id.trim() || !record.conversationId.trim()) throw new Error("Avito message identity is required");
  if (!/^[a-f0-9]{64}$/i.test(record.messageRefHash)) throw new Error("Message reference hash is invalid");
  if (!record.providerMessageId.ciphertext.length || record.providerMessageId.nonce.length !== 12 ||
      record.providerMessageId.authTag.length !== 16 || !record.providerMessageId.keyVersion.trim()) {
    throw new Error("Encrypted provider message ID envelope is incomplete");
  }
  if (record.direction !== "in" && record.direction !== "out") throw new Error("Message direction is invalid");
  if (!record.contentType.trim() || !Number.isFinite(Date.parse(record.occurredAt))) {
    throw new Error("Message content type and valid timestamp are required");
  }
  if (record.body && (!record.body.ciphertext.length || record.body.nonce.length !== 12 ||
      record.body.authTag.length !== 16 || !record.body.keyVersion.trim())) {
    throw new Error("Message body encryption envelope is incomplete");
  }
  if (record.body && !/^[a-f0-9]{64}$/i.test(record.bodyFingerprint ?? "")) {
    throw new Error("Encrypted message body requires a keyed fingerprint");
  }
  if (!record.body && record.bodyFingerprint !== undefined) {
    throw new Error("Message body fingerprint cannot exist without an encrypted body");
  }
  for (const [key, value] of Object.entries(record.safeMetadata ?? {})) {
    if (!/^[a-z][a-zA-Z0-9_]{0,63}$/.test(key) ||
        !(value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean")) {
      throw new Error("Message safe metadata contains an invalid field");
    }
  }
}

/**
 * Deliberately only describes a future identity link. No CRM table, personKey,
 * automatic participant matching or cross-system identity inference is assumed.
 */
export interface FutureIdentityLinkPort {
  confirmLink(link: AvitoIdentityLink): Promise<void>;
  findLink(input: {
    provider: "AVITO";
    providerAccountId: number;
    providerSubjectRefHash: string;
    targetSystem: string;
  }): Promise<AvitoIdentityLink | null>;
}
