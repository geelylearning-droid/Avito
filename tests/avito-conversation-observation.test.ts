import assert from "node:assert/strict";
import test from "node:test";
import {
  appendAvitoMessageObservation,
  normalizeAvitoMessageObservation,
} from "../src/application/ingestion/avito-conversation-observation.js";

const key = "test-only-message-observation-hmac-key-at-least-32-chars";

test("normalizes message metadata without retaining body, participant or provider identifiers", () => {
  const observation = normalizeAvitoMessageObservation({
    id: "provider-message-001",
    author_id: 12345,
    direction: "in",
    created: 1790000100,
    type: "text",
    is_read: false,
    content: { text: "My number is +7 900 000-00-00" },
    quote: { content: { text: "quoted private message" } },
  }, "provider-chat-001", key, {
    listingId: "listing-uuid-1",
    externalItemId: "987654",
  });

  assert.equal(observation.direction, "in");
  assert.equal(observation.contentType, "text");
  assert.equal(observation.listingId, "listing-uuid-1");
  assert.equal(observation.listingExternalItemId, "987654");
  const serialized = JSON.stringify(observation);
  assert.equal(serialized.includes("provider-message-001"), false);
  assert.equal(serialized.includes("provider-chat-001"), false);
  assert.equal(serialized.includes("+7 900"), false);
  assert.equal(serialized.includes("quoted private message"), false);
  assert.equal(serialized.includes("author_id"), false);
  assert.match(observation.messageRefHash, /^[a-f0-9]{64}$/);
  assert.match(observation.conversationRefHash, /^[a-f0-9]{64}$/);
});

test("rejects malformed message identity, direction and timestamps", () => {
  assert.throws(() => normalizeAvitoMessageObservation({}, "chat-1", key), /message ID/);
  assert.throws(() => normalizeAvitoMessageObservation({
    id: "m1", direction: "sideways", type: "text", created: 1790000100,
  }, "chat-1", key), /direction/);
  assert.throws(() => normalizeAvitoMessageObservation({
    id: "m1", direction: "in", type: "text", created: 0,
  }, "chat-1", key), /Unix timestamp/);
  assert.throws(() => normalizeAvitoMessageObservation({
    id: "m1", direction: "in", type: "text", created: 1790000100,
  }, "chat-1", "short"), /at least 32/);
});

test("appends a stable, idempotent audit identity without CRM lead mutation", async () => {
  const observation = normalizeAvitoMessageObservation({
    id: "provider-message-002", direction: "out", type: "text", created: 1790000200,
  }, "provider-chat-002", key);
  const saved: any[] = [];
  const store = { async appendAuditEvent(event: any) { saved.push(event); } };

  const first = await appendAvitoMessageObservation(store, observation);
  const second = await appendAvitoMessageObservation(store, observation);

  assert.equal(first, second);
  assert.equal(saved[0].id, saved[1].id);
  assert.equal(saved[0].eventType, "AVITO_CHAT_MESSAGE_OBSERVED");
  assert.equal(saved[0].actorType, "SYSTEM");
  assert.equal(saved[0].payload.direction, "out");
  assert.equal(saved[0].payload.evidenceSource, "AVITO_MESSAGE_HISTORY");
  assert.equal("personKey" in saved[0].payload, false);
  assert.equal("stage" in saved[0].payload, false);
  assert.equal(JSON.stringify(saved[0]).includes("provider-message-002"), false);
});
