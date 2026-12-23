import test from "node:test";
import assert from "node:assert/strict";
import { AvitoMcpStatsSource } from "../src/integrations/avito/mcp-stats-source.js";
import type { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";

function sourceWith(responses: unknown[]) {
  const calls: unknown[] = [];
  const client = {
    listingAnalytics: async (input: unknown) => {
      calls.push(input);
      const response = responses.shift();
      if (response === undefined) throw new Error("unexpected extra stats page");
      return response;
    },
  } as unknown as AvitoMcpReadClient;
  return { source: new AvitoMcpStatsSource(client), calls };
}

test("Avito MCP stats adapter reuses the existing stats normalization and filters requested listings", async () => {
  const { source, calls } = sourceWith([{
    result: { groupings: [
      { id: 101, metrics: [
        { slug: "views", value: 30 },
        { slug: "contacts", value: 4 },
        { slug: "allSpending", value: 12500 },
      ] },
      { id: 202, metrics: [{ slug: "views", value: 10 }] },
    ] },
  }]);
  const result = await source.itemStats(55, [101], "2026-12-01", "2026-12-07");
  assert.deepEqual(result, [{
    itemId: 101, views: 30, contacts: 4, allSpendingKopecks: 12500,
  }]);
  assert.deepEqual(calls, [{
    dateFrom: "2026-12-01",
    dateTo: "2026-12-07",
    metrics: ["impressions", "views", "contacts", "allSpending", "promoSpending", "presenceSpending"],
    grouping: "item",
    limit: 1000,
    offset: 0,
    userId: 55,
  }]);
});

test("Avito MCP stats adapter handles empty IDs without a remote call and rejects invalid identities", async () => {
  const { source, calls } = sourceWith([]);
  assert.deepEqual(await source.itemStats(55, [], "2026-12-01", "2026-12-07"), []);
  assert.equal(calls.length, 0);
  await assert.rejects(source.itemStats(0, [101], "2026-12-01", "2026-12-07"), /Invalid account or listing identifiers/);
  await assert.rejects(source.itemStats(55, [101, 101], "2026-12-01", "2026-12-07"), /Invalid account or listing identifiers/);
});
