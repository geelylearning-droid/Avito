import type { Listing } from "../../domain/model.js";
import type { ObserveStore } from "../../infrastructure/db/contracts.js";
import {
  planInventoryReconciliation,
  readCompleteInventory,
  type InventorySource,
} from "./inventory-sync.js";
import { registerCompleteMiss } from "./missing-evidence.js";

export interface InventoryListingStore {
  listTrackedAvitoListings(): Promise<Listing[]>;
}

export async function runInventorySync(
  source: InventorySource,
  observeStore: ObserveStore,
  listingStore: InventoryListingStore,
  now = new Date().toISOString(),
): Promise<void> {
  const run = await observeStore.startSyncRun("inventory", now);

  try {
    const snapshot = await readCompleteInventory(source, now);

    // Keep the sync run STARTED until the missing-evidence reconciliation also
    // succeeds. Otherwise a reconciliation failure could leave a false
    // SUCCEEDED run that can no longer be marked FAILED.
    const listings = await listingStore.listTrackedAvitoListings();
    const plan = planInventoryReconciliation(snapshot, listings);

    if (plan.mayMarkMissing) {
      const seen = new Set(plan.seenExternalItemIds);
      for (const listing of listings) {
        const externalId = listing.externalItemId;
        if (!externalId) continue;

        if (seen.has(externalId)) {
          await observeStore.clearMissingEvidence(listing.id);
          continue;
        }

        const previous = await observeStore.getMissingEvidence(listing.id);
        const next = registerCompleteMiss(previous, externalId, now);
        await observeStore.saveMissingEvidence(listing.id, next, run.id);
      }
    }

    await observeStore.finishInventorySync(run.id, snapshot);
  } catch (error) {
    await observeStore.failSyncRun(
      run.id,
      new Date().toISOString(),
      "INVENTORY_SYNC_FAILED",
      error instanceof Error ? error.message : "Unknown inventory sync error",
    );
    throw error;
  }
}
