import test from "node:test";
import assert from "node:assert/strict";
import { PostgresDailyListingTrendStore } from "../src/infrastructure/db/postgres-daily-listing-trend-store.js";
import type { DailyListingObservation } from "../src/application/analytics/daily-listing-trend.js";

const observation = (overrides: Partial<DailyListingObservation> = {}): DailyListingObservation => ({
  listingId: "11111111-1111-4111-8111-111111111111",
  day: "2026-11-01T00:00:00.000Z",
  metricWindowId: "22222222-2222-4222-8222-222222222222",
  statsCapturedAt: "2026-11-09T06:00:00.000Z",
  views: 120,
  contacts: 8,
  spendKopecks: 10_000,
  qualifiedLeads: 0,
  qualifiedLeadCoverage: "COMPLETE",
  marginKopecks: -5_000,
  financialEvidence: "MATURED",
  cohortMaturesAt: "2027-01-30T00:00:00.000Z",
  ...overrides,
});

test("persists one idempotent daily row per listing/day with zero and negative values preserved", async () => {
  let captured: { sql: string; params?: unknown[] } | undefined;
  const store = new PostgresDailyListingTrendStore({
    query: async (sql, params) => {
      captured = { sql, params };
      return { rowCount: 1, rows: [{ listing_id: observation().listingId }] };
    },
  });
  const count = await store.recordObservations({
    observations: [observation()],
    crmLeadsCompleteThrough: "2026-11-09T06:00:00.000Z",
    crmFinancialsCompleteThrough: "2026-11-09T06:00:00.000Z",
  });
  assert.equal(count, 1);
  assert.ok(captured?.sql.includes("ON CONFLICT (listing_id,observation_day) DO UPDATE"));
  assert.ok(captured?.sql.includes("EXCLUDED.financial_evidence <> 'IMMATURE'"));
  const rows = JSON.parse(String(captured?.params?.[0]));
  assert.equal(rows[0].qualified_leads, 0);
  assert.equal(rows[0].margin_kopecks, -5_000);
  assert.equal(rows[0].qualified_lead_coverage, "COMPLETE");
});

test("does not write when there are no exact daily observations", async () => {
  let called = false;
  const store = new PostgresDailyListingTrendStore({
    query: async () => { called = true; return { rowCount: 0, rows: [] }; },
  });
  assert.equal(await store.recordObservations({ observations: [] }), 0);
  assert.equal(called, false);
});

test("preserves unknown qualified leads and immature financial outcomes as null", async () => {
  let captured: { params?: unknown[] } | undefined;
  const store = new PostgresDailyListingTrendStore({
    query: async (_sql, params) => { captured = { params }; return { rowCount: 1, rows: [] }; },
  });
  await store.recordObservations({
    observations: [observation({
      qualifiedLeads: undefined,
      qualifiedLeadCoverage: "INCOMPLETE",
      marginKopecks: undefined,
      financialEvidence: "IMMATURE",
    })],
  });
  const rows = JSON.parse(String(captured?.params?.[0]));
  assert.equal(rows[0].qualified_leads, null);
  assert.equal(rows[0].margin_kopecks, null);
  assert.equal(rows[0].financial_evidence, "IMMATURE");
});
