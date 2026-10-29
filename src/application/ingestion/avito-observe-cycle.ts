import type { AvitoItemMetric } from "../../integrations/avito/stats.js";
import type { AvitoReadOnlyApi } from "../../integrations/avito/read-only-api.js";
import { readCompleteInventory, type InventorySnapshot } from "./inventory-sync.js";

export interface AvitoObserveSnapshot {
  accountId: number;
  inventory: InventorySnapshot;
  metrics: AvitoItemMetric[];
  promotions: unknown[];
  capturedAt: string;
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

export async function observeAvito(input: {
  api: AvitoReadOnlyApi;
  accountId: number;
  dateFrom: string;
  dateTo: string;
  capturedAt: string;
}): Promise<AvitoObserveSnapshot> {
  const inventory = await readCompleteInventory(input.api, input.capturedAt);
  if (!inventory.completed) throw new Error("Incomplete Avito inventory snapshot");

  const itemIds = inventory.items.map((item) => Number(item.externalItemId));
  if (itemIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    throw new Error("Inventory contains invalid Avito item id");
  }

  const metrics: AvitoItemMetric[] = [];
  for (const batch of chunks(itemIds, 1000)) {
    metrics.push(...await input.api.itemStats(input.accountId, batch, input.dateFrom, input.dateTo));
  }

  const promotions: unknown[] = [];
  for (const batch of chunks(itemIds, 200)) {
    if (batch.length > 0) promotions.push(await input.api.cpxPromotions(batch));
  }

  return { accountId: input.accountId, inventory, metrics, promotions, capturedAt: input.capturedAt };
}
