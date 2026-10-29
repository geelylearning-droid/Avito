import assert from "node:assert/strict";
import test from "node:test";
import {
  planInventoryReconciliation,
  readCompleteInventory,
  type InventorySource,
} from "../src/application/ingestion/inventory-sync.js";
import { absenceIsConfirmed, registerCompleteMiss } from "../src/application/ingestion/missing-evidence.js";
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

test("incomplete pagination can never mark listings missing", async () => {
  const source: InventorySource = {
    async readPage(page) {
      return {
        page,
        items: [{ externalItemId: String(page), raw: {} }],
        isLastPage: false,
      };
    },
  };

  const snapshot = await readCompleteInventory(source, "2026-10-29T11:00:00Z", 2);
  const plan = planInventoryReconciliation(snapshot, [listing("1"), listing("99")]);

  assert.equal(snapshot.completed, false);
  assert.equal(plan.mayMarkMissing, false);
  assert.deepEqual(plan.missingExternalItemIds, []);
});

test("only a complete inventory snapshot may identify missing ids", async () => {
  const source: InventorySource = {
    async readPage(page) {
      if (page === 1) {
        return {
          page,
          items: [{ externalItemId: "1", raw: {} }],
          isLastPage: false,
        };
      }
      return {
        page,
        items: [{ externalItemId: "2", raw: {} }],
        isLastPage: true,
      };
    },
  };

  const snapshot = await readCompleteInventory(source, "2026-10-29T11:00:00Z");
  const plan = planInventoryReconciliation(snapshot, [
    listing("1"),
    listing("2"),
    listing("99"),
  ]);

  assert.equal(plan.mayMarkMissing, true);
  assert.deepEqual(plan.missingExternalItemIds, ["99"]);
});

test("absence needs two complete misses by default", () => {
  const first = registerCompleteMiss(undefined, "99", "2026-10-29T11:00:00Z");
  assert.equal(absenceIsConfirmed(first), false);

  const second = registerCompleteMiss(first, "99", "2026-10-29T12:00:00Z");
  assert.equal(absenceIsConfirmed(second), true);
});
