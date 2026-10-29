import assert from "node:assert/strict";
import test from "node:test";
import { PostgresDailyAgentDataProvider } from "../src/infrastructure/db/postgres-daily-agent-data-provider.js";

test("daily provider selects the latest capture for each metric-window snapshot", async () => {
  const queries: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      queries.push({ sql, params });
      return { rows: [] };
    },
  };
  const provider = new PostgresDailyAgentDataProvider(
    db as never,
    {} as never,
  );
  const from = "2026-10-15T00:00:00.000Z";
  const to = "2026-10-29T00:00:00.000Z";

  const dataset = await provider.loadDataset({ from, to, capturedAt: to });
  const metricsQuery = queries.find((query) => query.sql.includes("metric_windows"));

  assert.ok(metricsQuery);
  assert.match(metricsQuery.sql, /SELECT DISTINCT ON \(listing_id, source, window_from, window_to\)/);
  assert.match(metricsQuery.sql, /ORDER BY listing_id, source, window_from, window_to, captured_at DESC, id DESC/);
  assert.deepEqual(metricsQuery.params, [from, to]);
  assert.deepEqual(dataset.windows, []);
});
