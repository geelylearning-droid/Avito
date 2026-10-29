import assert from "node:assert/strict";
import test from "node:test";
import { runInventorySync, type InventoryListingStore } from "../src/application/ingestion/run-inventory-sync.js";
import type { InventorySource } from "../src/application/ingestion/inventory-sync.js";
import type { ObserveStore } from "../src/infrastructure/db/contracts.js";
import type { Listing } from "../src/domain/model.js";

function listing(id: string): Listing {
  return {
    id: `listing-${id}`,
    propertyId: `property-${id}`,
    platform: "avito",
    externalItemId: id,
    state: "ACTIVE",
    autonomyLevel: "L0",
    createdAt: "2026-10-29T10:00:00Z",
    updatedAt: "2026-10-29T10:00:00Z",
  };
}

function source(): InventorySource {
  return {
    async readPage(page) {
      return {
        page,
        items: [{ externalItemId: "1", raw: {} }],
        isLastPage: true,
      };
    },
  };
}

test("inventory sync does not finish successfully before reconciliation", async () => {
  const events: string[] = [];
  const store = {
    async startSyncRun() {
      return {
        id: "run-1",
        source: "avito" as const,
        capability: "inventory",
        startedAt: "2026-10-29T11:00:00Z",
        status: "STARTED" as const,
        pagesRead: 0,
        recordsSeen: 0,
        snapshotComplete: false,
      };
    },
    async finishInventorySync() {
      events.push("finish");
    },
    async failSyncRun() {
      events.push("fail");
    },
    async getMissingEvidence() {
      return undefined;
    },
    async saveMissingEvidence() {
      events.push("save-evidence");
      throw new Error("reconciliation failed");
    },
    async clearMissingEvidence() {
      events.push("clear-evidence");
    },
  } as unknown as ObserveStore;

  const listingStore: InventoryListingStore = {
    async listTrackedAvitoListings() {
      return [listing("99")];
    },
  };

  await assert.rejects(
    runInventorySync(source(), store, listingStore, "2026-10-29T11:00:00Z"),
    /reconciliation failed/,
  );

  assert.deepEqual(events, ["save-evidence", "fail"]);
});

test("complete inventory sync finishes only after reconciliation", async () => {
  const events: string[] = [];
  const store = {
    async startSyncRun() {
      return {
        id: "run-1",
        source: "avito" as const,
        capability: "inventory",
        startedAt: "2026-10-29T11:00:00Z",
        status: "STARTED" as const,
        pagesRead: 0,
        recordsSeen: 0,
        snapshotComplete: false,
      };
    },
    async finishInventorySync() {
      events.push("finish");
    },
    async failSyncRun() {
      events.push("fail");
    },
    async getMissingEvidence() {
      return undefined;
    },
    async saveMissingEvidence() {
      events.push("save-evidence");
    },
    async clearMissingEvidence() {
      events.push("clear-evidence");
    },
  } as unknown as ObserveStore;

  const listingStore: InventoryListingStore = {
    async listTrackedAvitoListings() {
      return [listing("1")];
    },
  };

  await runInventorySync(source(), store, listingStore, "2026-10-29T11:00:00Z");

  assert.deepEqual(events, ["clear-evidence", "finish"]);
});
