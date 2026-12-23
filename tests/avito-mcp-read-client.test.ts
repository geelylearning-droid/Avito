import test from "node:test";
import assert from "node:assert/strict";
import { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";
import type { AvitoMcpCallResult, AvitoMcpSidecar } from "../src/integrations/avito/mcp-sidecar.js";

function clientWith(result: AvitoMcpCallResult) {
  const calls: Array<{ name: string; args: Readonly<Record<string, unknown>> }> = [];
  const sidecar = {
    callReadTool: async (name: string, args: Readonly<Record<string, unknown>>) => {
      calls.push({ name, args });
      return result;
    },
  } as unknown as AvitoMcpSidecar;
  return { client: new AvitoMcpReadClient(sidecar), calls };
}

test("Avito MCP read facade maps listing and analytics arguments to exact tool contracts", async () => {
  const { client, calls } = clientWith({
    content: [{ type: "text", text: 'status=200\n{"resources":[],"meta":{"pages":1}}' }],
  });
  const listings = await client.listListings({ page: 2, perPage: 50, status: "active", category: 4 });
  assert.deepEqual(listings, { resources: [], meta: { pages: 1 } });
  assert.deepEqual(calls[0], {
    name: "items_get_items_info",
    args: { page: 2, per_page: 50, status: "active", category: 4 },
  });

  await client.listingAnalytics({
    dateFrom: "2026-01-01",
    dateTo: "2026-01-31",
    metrics: ["views", "contacts"],
    grouping: "item",
    limit: 1000,
    offset: 0,
    userId: 123,
  });
  assert.deepEqual(calls[1], {
    name: "items_post_item_analytics",
    args: {
      dateFrom: "2026-01-01", dateTo: "2026-01-31",
      metrics: ["views", "contacts"], grouping: "item",
      limit: 1000, offset: 0, user_id: 123,
    },
  });
});

test("Avito MCP read facade maps buyer chat requests without marking chats read", async () => {
  const { client, calls } = clientWith({
    content: [{ type: "text", text: 'status=200\n{"chats":[]}' }],
  });
  await client.listChats({
    itemIds: [11, 12], limit: 50, offset: 0, unreadOnly: true, chatTypes: ["u2i"], userId: 123,
  });
  await client.chatMessages({ chatId: "chat-abc", limit: 100, offset: 0 });
  assert.deepEqual(calls, [
    {
      name: "messenger_get_chats_v2",
      args: { item_ids: [11, 12], limit: 50, offset: 0, unread_only: true, chat_types: ["u2i"], user_id: 123 },
    },
    {
      name: "messenger_get_messages_v3",
      args: { chat_id: "chat-abc", limit: 100, offset: 0 },
    },
  ]);
});

test("Avito MCP read facade resolves chat details and paginates history using read-only tools", async () => {
  const { client, calls } = clientWith({
    content: [{ type: "text", text: 'status=200\n{"chat":{"id":"chat-fixture"},"messages":[]}' }],
  });
  await client.chatDetails("chat-fixture", 456);
  await client.chatMessages({ chatId: "chat-fixture", limit: 100, offset: 100, userId: 456 });
  assert.deepEqual(calls, [
    {
      name: "messenger_get_chat_by_id_v2",
      args: { chat_id: "chat-fixture", user_id: 456 },
    },
    {
      name: "messenger_get_messages_v3",
      args: { chat_id: "chat-fixture", limit: 100, offset: 100, user_id: 456 },
    },
  ]);
  assert.equal(calls.some((call) => /send|read|subscribe|delete/i.test(call.name)), false);
});

test("Avito MCP read facade prefers structured content and rejects malformed payloads", async () => {
  const structured = clientWith({
    content: [{ type: "text", text: "status=200\nignored" }],
    structuredContent: { id: 123, name: "Fixture" },
  });
  assert.deepEqual(await structured.client.accountProfile(), { id: 123, name: "Fixture" });

  const malformed = clientWith({
    content: [{ type: "text", text: "status=200\nnot-json" }],
  });
  await assert.rejects(malformed.client.autoloadCategoryTree(), /non-JSON payload/);
});

test("Avito MCP read facade maps VAS price lookup to the documented item tool", async () => {
  const { client, calls } = clientWith({
    content: [{ type: "text", text: 'status=200\n[]' }],
  });
  assert.deepEqual(await client.vasPrices([11, 12], 123), []);
  assert.deepEqual(calls, [{
    name: "items_post_vas_prices",
    args: { itemIds: [11, 12], userId: 123 },
  }]);
});
