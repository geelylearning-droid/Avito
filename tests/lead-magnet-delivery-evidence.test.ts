import assert from "node:assert/strict";
import test from "node:test";
import {
  appendLeadMagnetDeliveryEvidence,
  avitoReadTimestampToIso,
  hashAvitoConversationReference,
  listLeadMagnetDeliveryEvidence,
} from "../src/application/content/lead-magnet-delivery-evidence.js";

const identity = {
  attemptId: "attempt-001",
  leadMagnetId: "lead-magnet-001",
  contentVersionId: "content-v3",
  listingId: "listing-001",
  passportVersionId: "passport-v7",
  passportVersion: 7,
  artifactId: "artifact-plan-001",
  artifactSha256: "a".repeat(64),
  conversationRefHash: hashAvitoConversationReference("synthetic-chat-123", "test-only-hmac-key-which-is-at-least-32-chars"),
  occurredAt: "2026-12-19T10:00:00.000Z",
};

test("conversation references require a keyed HMAC and differ across keys", () => {
  const first = hashAvitoConversationReference("12345", "first-test-key-which-is-at-least-32-characters");
  const second = hashAvitoConversationReference("12345", "second-test-key-which-is-at-least-32-characters");
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
  assert.throws(() => hashAvitoConversationReference("12345", "short"), /at least 32 characters/);
});

test("send attempt is recorded without raw chat ID or message body", async () => {
  let saved: any;
  const id = await appendLeadMagnetDeliveryEvidence(
    { async appendAuditEvent(event) { saved = event; } },
    { ...identity, kind: "SEND_ATTEMPTED" },
  );
  assert.equal(saved.id, id);
  assert.equal(saved.eventType, "LEAD_MAGNET_SEND_ATTEMPTED");
  assert.equal(saved.payload.channel, "AVITO_CHAT");
  assert.equal(saved.payload.conversationRefHash, identity.conversationRefHash);
  assert.equal("message" in saved.payload, false);
  assert.equal("chatId" in saved.payload, false);
  assert.equal(saved.actorType, "SYSTEM");
});

test("Avito 200 response is recorded as accepted, never as delivered", async () => {
  let saved: any;
  await appendLeadMagnetDeliveryEvidence(
    { async appendAuditEvent(event) { saved = event; } },
    {
      ...identity,
      kind: "AVITO_ACCEPTED",
      messageId: "avito-message-123",
      messageType: "text",
      direction: "out",
      providerCreatedAt: "2026-12-19T10:00:02.000Z",
    },
  );
  assert.equal(saved.eventType, "LEAD_MAGNET_AVITO_ACCEPTED");
  assert.equal(saved.payload.evidenceSource, "AVITO_SEND_API_RESPONSE");
  assert.equal("deliveredAt" in saved.payload, false);
  assert.equal(saved.payload.messageId, "avito-message-123");
});

test("read confirmation requires an outbound message and a valid Avito read timestamp", async () => {
  let saved: any;
  await appendLeadMagnetDeliveryEvidence(
    { async appendAuditEvent(event) { saved = event; } },
    {
      ...identity,
      kind: "READ_CONFIRMED",
      messageId: "avito-message-123",
      direction: "out",
      readAt: "2026-12-19T10:05:00.000Z",
      occurredAt: "2026-12-19T10:05:00.000Z",
    },
  );
  assert.equal(saved.eventType, "LEAD_MAGNET_READ_CONFIRMED");
  assert.equal(saved.payload.evidenceSource, "AVITO_MESSAGE_READ_TIMESTAMP");
  assert.throws(() => avitoReadTimestampToIso(0), /positive Unix timestamp/);
});

test("delivery event identity is deterministic for webhook retries", async () => {
  const ids: string[] = [];
  const store = { async appendAuditEvent(event: any) { ids.push(event.id); } };
  const event = {
    ...identity,
    kind: "READ_CONFIRMED" as const,
    messageId: "avito-message-123",
    direction: "out" as const,
    readAt: "2026-12-19T10:05:00.000Z",
  };
  await appendLeadMagnetDeliveryEvidence(store, event);
  await appendLeadMagnetDeliveryEvidence(store, event);
  assert.equal(ids[0], ids[1]);
});

test("operator fulfilment is explicitly human-recorded, not platform-confirmed", async () => {
  let saved: any;
  await appendLeadMagnetDeliveryEvidence(
    { async appendAuditEvent(event) { saved = event; } },
    {
      ...identity,
      kind: "OPERATOR_RECORDED",
      operatorId: "operator-42",
      evidenceRef: "internal-checklist:entry-8",
    },
  );
  assert.equal(saved.eventType, "LEAD_MAGNET_OPERATOR_RECORDED");
  assert.equal(saved.actorType, "HUMAN");
  assert.equal(saved.payload.evidenceSource, "HUMAN_OPERATOR");
});

test("delivery evidence reader uses the existing audit log event types", async () => {
  let types: readonly string[] = [];
  const expected = [{ id: "event-1", eventType: "LEAD_MAGNET_SEND_ATTEMPTED" }];
  const result = await listLeadMagnetDeliveryEvidence(
    { async listAuditEvents(eventTypes) { types = eventTypes; return expected as any; } },
    25,
  );
  assert.equal(result, expected);
  assert.equal(types.length, 6);
  assert.ok(types.includes("LEAD_MAGNET_READ_CONFIRMED"));
});
