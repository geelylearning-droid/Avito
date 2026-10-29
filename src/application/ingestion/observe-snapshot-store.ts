import type { AvitoObserveSnapshot } from "./avito-observe-cycle.js";

export interface ObserveSnapshotStore {
  saveObserveSnapshot(snapshot: AvitoObserveSnapshot): Promise<void>;
}
