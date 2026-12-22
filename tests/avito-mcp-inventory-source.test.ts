import test from "node:test";
import assert from "node:assert/strict";
import { AvitoMcpInventorySource } from "../src/integrations/avito/mcp-inventory-source.js";
import type { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";

function sourceWith(response: unknown) {
  const calls: unknown[] = [];
  const client = {
    listListings: async (input: unknown) => {
      calls.push(input);
      return response;
    },
  } as unknown as AvitoMcpReadClient;
  return { source: new AvitoMcpInventorySource(client), calls };
}

test("Avito MCP inventory adapter preserves the existing inventory sync contract", async () => {
  const { source, calls } = sourceWith({
    resources: [{ id: 123, status: "active", title: "Fixture listing" }],
    meta: { pages: 2 },
  });
  const page = await source.readPage(1);
  assert.deepEqual(calls, [{ page: 1, perPage: 100 }]);
  assert.deepEqual(page, {
    items: [{
      externalItemId: "123",
      status: "active",
      raw: { id: 123, status: "active", title: "Fixture listing" },
    }],
    page: 1,
    isLastPage: false,
  });
});

test("Avito MCP inventory adapter uses the API page count to detect the final page", async () => {
  const { source } = sourceWith({
    resources: [{ id: 456 }],
    meta: { pages: 2 },
  });
  const page = await source.readPage(2);
  assert.equal(page.isLastPage, true);
  assert.equal(page.items[0]?.externalItemId, "456");
});

test("Avito MCP inventory adapter rejects malformed pagination and item identities", async () => {
  const missingPages = sourceWith({ resources: [], meta: {} });
  await assert.rejects(missingPages.source.readPage(1), /Invalid Avito MCP inventory page/);

  const invalidId = sourceWith({ resources: [{ id: 0 }], meta: { pages: 1 } });
  await assert.rejects(invalidId.source.readPage(1), /invalid Avito MCP inventory item id/);

  const invalidPage = sourceWith({ resources: [], meta: { pages: 1 } });
  await assert.rejects(invalidPage.source.readPage(0), /positive safe integer/);
});
