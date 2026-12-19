import { createHash, createHmac } from "node:crypto";
import type { ExecutionAuditEvent, ExecutionStore } from "../../infrastructure/db/execution-contracts.js";

export type LeadMagnetDeliveryEventKind =
  | "SEND_ATTEMPTED"
  | "AVITO_ACCEPTED"
  | "READ_CONFIRMED"
  | "FAILED"
  | "UNKNOWN"
  | "OPERATOR_RECORDED";

interface LeadMagnetDeliveryIdentity {
  attemptId: string;
  leadMagnetId: string;
  contentVersionId: string;
  listingId?: string;
  passportVersionId: string;
  passportVersion: number;
  artifactId: string;
  artifactSha256: string;
  /** Keyed HMAC-SHA-256 of the Avito chat ID; raw chat IDs and message bodies are never persisted here. */
  conversationRefHash: string;
  occurredAt: string;
}

export type LeadMagnetDeliveryEvidenceInput =
  | (LeadMagnetDeliveryIdentity & { kind: "SEND_ATTEMPTED" })
  | (LeadMagnetDeliveryIdentity & {
      kind: "AVITO_ACCEPTED";
      messageId: string;
      messageType: "text" | "image";
      direction: "out";
      providerCreatedAt: string;
    })
  | (LeadMagnetDeliveryIdentity & {
      kind: "READ_CONFIRMED";
      messageId: string;
      direction: "out";
      readAt: string;
    })
  | (LeadMagnetDeliveryIdentity & {
      kind: "FAILED" | "UNKNOWN";
      reasonCode: string;
    })
  | (LeadMagnetDeliveryIdentity & {
      kind: "OPERATOR_RECORDED";
      operatorId: string;
      evidenceRef: string;
    });

const EVENT_TYPES: Record<LeadMagnetDeliveryEventKind, string> = {
  SEND_ATTEMPTED: "LEAD_MAGNET_SEND_ATTEMPTED",
  AVITO_ACCEPTED: "LEAD_MAGNET_AVITO_ACCEPTED",
  READ_CONFIRMED: "LEAD_MAGNET_READ_CONFIRMED",
  FAILED: "LEAD_MAGNET_SEND_FAILED",
  UNKNOWN: "LEAD_MAGNET_SEND_UNKNOWN",
  OPERATOR_RECORDED: "LEAD_MAGNET_OPERATOR_RECORDED",
};

function required(value: string, field: string): void {
  if (!value.trim()) throw new Error(`Lead-magnet delivery ${field} is required`);
}

function validTimestamp(value: string, field: string): void {
  if (!Number.isFinite(Date.parse(value))) throw new Error(`Lead-magnet delivery ${field} must be a valid timestamp`);
}

function deterministicUuid(value: string): string {
  const bytes = createHash("sha256").update(value).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * HMAC the Avito chat ID before it is written to the audit log.
 * A plain SHA-256 hash is not sufficient for low-entropy/sequential provider IDs.
 * Keep the key in server-side secret storage; never put it in event payloads.
 */
export function hashAvitoConversationReference(chatId: string, hmacKey: string): string {
  required(chatId, "chat ID");
  if (hmacKey.length < 32) throw new Error("Conversation reference HMAC key must contain at least 32 characters");
  return createHmac("sha256", hmacKey).update(chatId).digest("hex");
}

/** Convert the Avito message 'read' Unix timestamp (seconds) to ISO-8601. */
export function avitoReadTimestampToIso(readAtSeconds: number): string {
  if (!Number.isSafeInteger(readAtSeconds) || readAtSeconds <= 0) {
    throw new Error("Avito read timestamp must be a positive Unix timestamp in seconds");
  }
  return new Date(readAtSeconds * 1000).toISOString();
}

function validateIdentity(event: LeadMagnetDeliveryEvidenceInput): void {
  for (const [field, value] of Object.entries({
    attemptId: event.attemptId,
    leadMagnetId: event.leadMagnetId,
    contentVersionId: event.contentVersionId,
    passportVersionId: event.passportVersionId,
    artifactId: event.artifactId,
    conversationRefHash: event.conversationRefHash,
  })) required(value, field);
  if (event.listingId !== undefined) required(event.listingId, "listing ID");
  if (!Number.isSafeInteger(event.passportVersion) || event.passportVersion < 1) {
    throw new Error("Lead-magnet delivery passport version must be a positive integer");
  }
  if (!/^[a-f0-9]{64}$/i.test(event.artifactSha256)) {
    throw new Error("Lead-magnet delivery artifact SHA-256 is invalid");
  }
  if (!/^[a-f0-9]{64}$/i.test(event.conversationRefHash)) {
    throw new Error("Lead-magnet delivery conversation reference hash is invalid");
  }
  validTimestamp(event.occurredAt, "event timestamp");
}

function toAuditEvent(event: LeadMagnetDeliveryEvidenceInput): ExecutionAuditEvent {
  validateIdentity(event);
  const eventType = EVENT_TYPES[event.kind];
  const actorType: ExecutionAuditEvent["actorType"] = event.kind === "OPERATOR_RECORDED" ? "HUMAN" : "SYSTEM";
  const dedupeKey = event.kind === "AVITO_ACCEPTED" || event.kind === "READ_CONFIRMED"
    ? event.messageId
    : event.attemptId;
  const id = deterministicUuid([
    "lead-magnet-delivery-v1",
    event.kind,
    event.conversationRefHash,
    event.artifactId,
    dedupeKey,
  ].join(":"));

  if (event.kind === "AVITO_ACCEPTED") {
    required(event.messageId, "Avito message ID");
    if (event.direction !== "out" || !["text", "image"].includes(event.messageType)) {
      throw new Error("Avito acceptance evidence must identify an outbound text or image message");
    }
    validTimestamp(event.providerCreatedAt, "Avito message creation timestamp");
  } else if (event.kind === "READ_CONFIRMED") {
    required(event.messageId, "Avito message ID");
    if (event.direction !== "out") throw new Error("Only an outbound Avito message can confirm buyer read");
    validTimestamp(event.readAt, "Avito read timestamp");
  } else if (event.kind === "FAILED" || event.kind === "UNKNOWN") {
    required(event.reasonCode, "reason code");
  } else if (event.kind === "OPERATOR_RECORDED") {
    required(event.operatorId, "operator ID");
    required(event.evidenceRef, "operator evidence reference");
  }

  const payload: Record<string, unknown> = {
    schemaVersion: 1,
    kind: event.kind,
    attemptId: event.attemptId,
    leadMagnetId: event.leadMagnetId,
    contentVersionId: event.contentVersionId,
    ...(event.listingId ? { listingId: event.listingId } : {}),
    passportVersionId: event.passportVersionId,
    passportVersion: event.passportVersion,
    artifactId: event.artifactId,
    artifactSha256: event.artifactSha256.toLowerCase(),
    channel: "AVITO_CHAT",
    conversationRefHash: event.conversationRefHash.toLowerCase(),
    ...(event.kind === "AVITO_ACCEPTED" ? {
      messageId: event.messageId,
      messageType: event.messageType,
      direction: event.direction,
      providerCreatedAt: event.providerCreatedAt,
      evidenceSource: "AVITO_SEND_API_RESPONSE",
    } : {}),
    ...(event.kind === "READ_CONFIRMED" ? {
      messageId: event.messageId,
      direction: event.direction,
      readAt: event.readAt,
      evidenceSource: "AVITO_MESSAGE_READ_TIMESTAMP",
    } : {}),
    ...(event.kind === "FAILED" || event.kind === "UNKNOWN" ? {
      reasonCode: event.reasonCode,
    } : {}),
    ...(event.kind === "OPERATOR_RECORDED" ? {
      operatorId: event.operatorId,
      evidenceRef: event.evidenceRef,
      evidenceSource: "HUMAN_OPERATOR",
    } : {}),
  };

  return {
    id,
    eventType,
    actorType,
    occurredAt: event.occurredAt,
    payload,
  };
}

/**
 * Persists a typed fulfilment fact through the existing execution audit log.
 * AVITO_ACCEPTED means Avito returned an outbound message ID; it does not mean delivered.
 * READ_CONFIRMED requires Avito's explicit 'read' timestamp for that outbound message.
 */
export async function appendLeadMagnetDeliveryEvidence(
  store: Pick<ExecutionStore, "appendAuditEvent">,
  event: LeadMagnetDeliveryEvidenceInput,
): Promise<string> {
  const auditEvent = toAuditEvent(event);
  await store.appendAuditEvent(auditEvent);
  return auditEvent.id;
}

export async function listLeadMagnetDeliveryEvidence(
  store: Pick<ExecutionStore, "listAuditEvents">,
  limit = 100,
): Promise<ExecutionAuditEvent[]> {
  if (!store.listAuditEvents) throw new Error("Execution audit event reader is not available");
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new Error("Lead-magnet delivery evidence limit must be between 1 and 1000");
  }
  return store.listAuditEvents(Object.values(EVENT_TYPES), limit);
}
