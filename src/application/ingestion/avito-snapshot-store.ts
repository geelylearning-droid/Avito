import type { AvitoObserveSnapshot } from "./avito-observe-cycle.js";

export interface AvitoSnapshotStore {
  save(snapshot: AvitoObserveSnapshot): Promise<void>;
}

export async function observeAndPersist(
  observe: () => Promise<AvitoObserveSnapshot>,
  store: AvitoSnapshotStore,
): Promise<AvitoObserveSnapshot> {
  const snapshot = await observe();
  await store.save(snapshot);
  return snapshot;
}
