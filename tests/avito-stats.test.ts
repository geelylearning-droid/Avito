import assert from "node:assert/strict";
import test from "node:test";
import { normalizeItemStatsV2 } from "../src/integrations/avito/stats.js";

test("normalizes official-shaped item Stats v2 metrics without inventing leads", () => {
  const rows = normalizeItemStatsV2({
    result: {
      groupings: [
        {
          id: 123,
          metrics: [
            { slug: "impressions", value: 1000 },
            { slug: "views", value: 80 },
            { slug: "contacts", value: 5 },
            { slug: "allSpending", value: 15000 },
          ],
        },
      ],
    },
  });

  assert.deepEqual(rows, [{
    itemId: 123,
    impressions: 1000,
    views: 80,
    contacts: 5,
    allSpendingKopecks: 15000,
  }]);

  assert.equal("qualifiedLeads" in rows[0]!, false);
});

test("preserves missing metrics as unknown rather than zero", () => {
  const [row] = normalizeItemStatsV2({
    result: {
      groupings: [{ id: 9, metrics: [{ slug: "views", value: 12 }] }],
    },
  });

  assert.equal(row?.views, 12);
  assert.equal(row?.contacts, undefined);
  assert.equal(row?.impressions, undefined);
  assert.equal(row?.allSpendingKopecks, undefined);
});

test("rejects old object-shaped metrics instead of silently returning zeros", () => {
  assert.throws(() => normalizeItemStatsV2({
    result: {
      groupings: [{ id: 1, metrics: { views: 10, contacts: 2 } }],
    },
  }));
});

test("rejects malformed response instead of treating it as empty data", () => {
  assert.throws(() => normalizeItemStatsV2({ result: { items: [] } }));
});
