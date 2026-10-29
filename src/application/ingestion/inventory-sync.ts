import type { ISODateTime, Listing } from "../../domain/model.js";

export interface InventoryItem {
  externalItemId: string;
  status?: string;
  raw: Readonly<Record<string, unknown>>;
}

export interface InventoryPage {
  items: InventoryItem[];
  page: number;
  isLastPage: boolean;
}

export interface InventorySnapshot {
  items: InventoryItem[];
  completed: boolean;
  pagesRead: number;
  capturedAt: ISODateTime;
}

export interface InventorySource {
  readPage(page: number): Promise<InventoryPage>;
}

export async function readCompleteInventory(
  source: InventorySource,
  capturedAt: ISODateTime,
  maxPages = 1000,
): Promise<InventorySnapshot> {
  const items: InventoryItem[] = [];
  const seen = new Set<string>();

  for (let page = 1; page <= maxPages; page += 1) {
    const result = await source.readPage(page);
    if (result.page !== page) {
      throw new Error(`Inventory pagination mismatch: expected ${page}, got ${result.page}`);
    }

    for (const item of result.items) {
      if (seen.has(item.externalItemId)) {
        throw new Error(`Duplicate Avito item across inventory pages: ${item.externalItemId}`);
      }
      seen.add(item.externalItemId);
      items.push(item);
    }

    if (result.isLastPage) {
      return { items, completed: true, pagesRead: page, capturedAt };
    }
  }

  return { items, completed: false, pagesRead: maxPages, capturedAt };
}

export interface ReconciliationPlan {
  seenExternalItemIds: string[];
  missingExternalItemIds: string[];
  mayMarkMissing: boolean;
  reason?: string;
}

export function planInventoryReconciliation(
  snapshot: InventorySnapshot,
  existingListings: readonly Listing[],
): ReconciliationPlan {
  const seen = new Set(snapshot.items.map((item) => item.externalItemId));

  if (!snapshot.completed) {
    return {
      seenExternalItemIds: [...seen],
      missingExternalItemIds: [],
      mayMarkMissing: false,
      reason: "inventory_snapshot_incomplete",
    };
  }

  const missing = existingListings
    .map((listing) => listing.externalItemId)
    .filter((id): id is string => typeof id === "string" && id.length > 0)
    .filter((id) => !seen.has(id));

  return {
    seenExternalItemIds: [...seen],
    missingExternalItemIds: missing,
    mayMarkMissing: true,
  };
}
