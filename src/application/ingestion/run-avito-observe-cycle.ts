import type { AvitoReadOnlyApi } from "../../integrations/avito/read-only-api.js";
import type { ObserveSnapshotStore } from "./observe-snapshot-store.js";
import { observeAvito, type AvitoObserveSnapshot } from "./avito-observe-cycle.js";

export async function runAvitoObserveCycle(input: {
  api: AvitoReadOnlyApi;
  store: ObserveSnapshotStore;
  accountId: number;
  dateFrom: string;
  dateTo: string;
  now?: string;
}): Promise<AvitoObserveSnapshot> {
  const capturedAt = input.now ?? new Date().toISOString();
  const snapshot = await observeAvito({
    api: input.api,
    accountId: input.accountId,
    dateFrom: input.dateFrom,
    dateTo: input.dateTo,
    capturedAt,
  });
  await input.store.saveObserveSnapshot(snapshot);
  return snapshot;
}
