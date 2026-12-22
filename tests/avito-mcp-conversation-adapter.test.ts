import assert from "node:assert/strict";
import test from "node:test";
import {
  AvitoMcpConversationSource,
  extractAvitoChatSummaries,
  normalizeAvitoConversationSummary,
} from "../src/integrations/avito/mcp-conversation-adapter.js";

const key = "test-only-conversation-hmac-key-with-more-than-32-characters";

test("conversation summary maps exact listing identity but never claims CRM person identity", () => {
  const result = normalizeAvitoConversationSummary({
    id: "chat-opaque-001",
    created: 1790000000,
    updated: 1790000100,
    context: { type: "item", value: { id: 987654, title: "Private listing title" } },
    users: [{ id: 12345, name: "Buyer Name" }],
    last_message: {
      id: "message-001", direction: "in", type: "text", created: 1790000100,
      content: { text: "Buyer phone +7 900 000-00-00" },
    },
  }, key, (externalItemId) => externalItemId === "987654" ? "listing-uuid-1" : undefined);

  assert.equal(result.listingExternalItemId, "987654");
  assert.equal(result.listingId, "listing-uuid-1");
  assert.equal(result.crmPersonMatch, "UNRESOLVED");
  assert.equal(result.lastMessage?.providerMessageId, "message-001");
  assert.equal(result.lastMessage?.direction, "in");
  assert.equal("chatId" in result, false);
  assert.equal("users" in result, false);
  assert.equal(JSON.stringify(result).includes("Buyer Name"), false);
  assert.equal(JSON.stringify(result).includes("+7 900"), false);
  assert.equal(JSON.stringify(result).includes("Private listing title"), false);
  assert.equal(JSON.stringify(result).includes("chat-opaque-001"), false);
  assert.equal(JSON.stringify(result).includes("Buyer phone"), false);
});

test("conversation summary fails closed for missing chat ID and malformed timestamps", () => {
  assert.throws(() => normalizeAvitoConversationSummary({ context: {} }, key), /chat ID/);
  assert.throws(() => normalizeAvitoConversationSummary({
    id: "chat-1", created: -1,
  }, key), /positive Unix timestamp/);
});

test("chat list response requires the documented chats collection", () => {
  const chats = [{ id: "chat-1" }];
  assert.equal(extractAvitoChatSummaries({ chats }), chats);
  assert.throws(() => extractAvitoChatSummaries({ resources: chats }), /chats array/);
});

test("conversation source requests one page and returns safe summaries", async () => {
  let requested: unknown;
  const source = new AvitoMcpConversationSource({
    async listChats(input) {
      requested = input;
      return { chats: [{ id: "opaque-chat", context: { type: "item", value: { id: 987654 } } }] };
    },
  });
  const result = await source.readPage({
    hmacKey: key, itemIds: [987654], limit: 50, offset: 100, unreadOnly: true,
    chatTypes: ["u2i"], userId: 321,
    resolveListingId: () => "listing-uuid-1",
  });
  assert.deepEqual(requested, {
    itemIds: [987654], limit: 50, offset: 100, unreadOnly: true,
    chatTypes: ["u2i"], userId: 321,
  });
  assert.equal(result.length, 1);
  assert.equal(result[0]?.listingId, "listing-uuid-1");
  assert.equal(result[0]?.crmPersonMatch, "UNRESOLVED");
});
