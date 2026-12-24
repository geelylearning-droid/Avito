import assert from "node:assert/strict";
import test from "node:test";
import { runAvitoReadSync } from "../src/application/ingestion/avito-read-sync.js";

const capturedAt = "2026-12-23T12:00:00.000Z";
const windowFrom = "2026-12-22T12:00:00.000Z";

function dependencies(overrides: {
  inventoryReadPage?: (page: number) => Promise<{ items: { externalItemId: string; status?: string; raw: Readonly<Record<string, unknown>> }[]; page: number; isLastPage: boolean }>;
  listTrackedListings?: () => Promise<{ id: string; externalItemId: string }[]>;
} = {}) {
  const calls = { inventoryPersisted: 0, inventoryFailurePersisted: 0, statsStarted: 0, statsFinished: 0 };
  return {
    calls,
    inventorySource: {
      async readPage(page: number) {
        return overrides.inventoryReadPage
          ? overrides.inventoryReadPage(page)
          : { page, isLastPage: true, items: [{ externalItemId: "123", status: "active", raw: { id: 123 } }] };
      },
    },
    inventoryStore: {
      async recordSnapshot(input: { snapshot: { completed: boolean; items: unknown[] } }) {
        calls.inventoryPersisted++;
        return {
          syncRunId: "inventory-run-1",
          observationsSaved: input.snapshot.items.length,
          missingEvidenceCount: 0,
          confirmedMissingCount: 0,
          snapshotComplete: input.snapshot.completed,
        };
      },
      async recordFailure() { calls.inventoryFailurePersisted++; return { syncRunId: "inventory-run-failed" }; },
    },
    statsSource: { async itemStats() { return []; } },
    statsStore: {
      async listTrackedListings() {
        return overrides.listTrackedListings ? overrides.listTrackedListings() : [];
      },
      async saveMetricWindows() {},
    },
    statsRunStore: {
      async start() { calls.statsStarted++; },
      async finish() { calls.statsFinished++; },
    },
  };
}

test("unified read sync runs inventory and stats through independent stages", async () => {
  const deps = dependencies();
  const result = await runAvitoReadSync({
    accountId: 12345,
    from: windowFrom,
    to: capturedAt,
    startedAt: capturedAt,
    capturedAt,
    availableTools: ["items_get_items_info", "items_post_item_analytics"],
    inventorySource: deps.inventorySource,
    inventoryStore: deps.inventoryStore,
    statsSource: deps.statsSource,
    statsStore: deps.statsStore,
    statsRunStore: deps.statsRunStore,
  });

  assert.equal(result.status, "SUCCEEDED");
  assert.equal(result.inventory.status, "SUCCEEDED");
  assert.equal(result.inventory.listings, 1);
  assert.equal(result.statistics.status, "SUCCEEDED");
  assert.equal(result.statistics.requested, 0);
  assert.equal(deps.calls.inventoryPersisted, 1);
  assert.equal(deps.calls.statsStarted, 1);
  assert.equal(deps.calls.statsFinished, 1);
});

test("inventory failure does not suppress the independent statistics stage", async () => {
  const deps = dependencies({
    inventoryReadPage: async () => { throw new Error("synthetic inventory read failure"); },
  });
  const result = await runAvitoReadSync({
    accountId: 12345,
    from: windowFrom,
    to: capturedAt,
    startedAt: capturedAt,
    capturedAt,
    availableTools: ["items_get_items_info", "items_post_item_analytics"],
    inventorySource: deps.inventorySource,
    inventoryStore: deps.inventoryStore,
    statsSource: deps.statsSource,
    statsStore: deps.statsStore,
    statsRunStore: deps.statsRunStore,
  });

  assert.equal(result.status, "PARTIAL");
  assert.equal(result.inventory.status, "FAILED");
  assert.match(result.inventory.reason ?? "", /synthetic inventory read failure/);
  assert.equal(deps.calls.inventoryFailurePersisted, 1);
  assert.equal(result.statistics.status, "SUCCEEDED");
  assert.equal(deps.calls.statsStarted, 1);
});

test("unavailable optional tools skip only their own stage", async () => {
  const deps = dependencies();
  const result = await runAvitoReadSync({
    accountId: 12345,
    from: windowFrom,
    to: capturedAt,
    startedAt: capturedAt,
    capturedAt,
    availableTools: ["items_get_items_info"],
    inventorySource: deps.inventorySource,
    inventoryStore: deps.inventoryStore,
    statsSource: deps.statsSource,
    statsStore: deps.statsStore,
    statsRunStore: deps.statsRunStore,
  });

  assert.equal(result.status, "PARTIAL");
  assert.equal(result.inventory.status, "SUCCEEDED");
  assert.equal(result.statistics.status, "SKIPPED");
  assert.equal(deps.calls.inventoryPersisted, 1);
  assert.equal(deps.calls.statsStarted, 0);
});


test("statistics failure does not roll back a completed inventory snapshot", async () => {
  const deps = dependencies({
    listTrackedListings: async () => { throw new Error("synthetic statistics read failure"); },
  });
  const result = await runAvitoReadSync({
    accountId: 12345,
    from: windowFrom,
    to: capturedAt,
    startedAt: capturedAt,
    capturedAt,
    availableTools: ["items_get_items_info", "items_post_item_analytics"],
    inventorySource: deps.inventorySource,
    inventoryStore: deps.inventoryStore,
    statsSource: deps.statsSource,
    statsStore: deps.statsStore,
    statsRunStore: deps.statsRunStore,
  });

  assert.equal(result.status, "PARTIAL");
  assert.equal(result.inventory.status, "SUCCEEDED");
  assert.equal(deps.calls.inventoryPersisted, 1);
  assert.equal(result.statistics.status, "FAILED");
  assert.match(result.statistics.reason ?? "", /synthetic statistics read failure/);
  assert.equal(deps.calls.statsStarted, 1);
  assert.equal(deps.calls.statsFinished, 1);
});
