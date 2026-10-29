import assert from "node:assert/strict";
import test from "node:test";
import { runScheduledDailyAgent } from "../src/application/agent/scheduled-daily-agent.js";

function makeInput(overrides: Record<string, unknown> = {}) {
  let providerCalls = 0;
  let mediaCalls = 0;
  const input = {
    provider: {
      loadDataset: async () => {
        providerCalls += 1;
        return { items: [], properties: [], windows: [], leads: [] };
      },
    },
    copywriter: {} as never,
    workStateStore: {
      getListingWorkStates: async () => [],
      saveListingWorkStates: async () => {},
    },
    mediaAnalyzer: {
      analyzePending: async () => {
        mediaCalls += 1;
        return { analyzed: 0, failed: 0 };
      },
    },
    now: "2026-10-29T12:00:00.000Z",
    ...overrides,
  };
  return { input: input as Parameters<typeof runScheduledDailyAgent>[0], getCalls: () => ({ providerCalls, mediaCalls }) };
}

test("rejects an invalid timestamp before paid or database-backed work", async () => {
  const fixture = makeInput({ now: "not-a-date" });
  await assert.rejects(runScheduledDailyAgent(fixture.input), /now must be a valid date-time/);
  assert.deepEqual(fixture.getCalls(), { providerCalls: 0, mediaCalls: 0 });
});

for (const [field, value] of [
  ["lookbackDays", 0],
  ["lookbackDays", -1],
  ["lookbackDays", Number.NaN],
  ["testDays", 0],
  ["testDays", 1.5],
  ["mediaAnalysisLimit", -2],
  ["limit", 0],
  ["limit", -5],
] as const) {
  test(`rejects invalid ${field}=${String(value)} before doing work`, async () => {
    const fixture = makeInput({ [field]: value });
    await assert.rejects(runScheduledDailyAgent(fixture.input), new RegExp(`${field} must be a positive safe integer`));
    assert.deepEqual(fixture.getCalls(), { providerCalls: 0, mediaCalls: 0 });
  });
}
