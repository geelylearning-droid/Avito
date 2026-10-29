import type { ISODateTime, PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { InventorySnapshot } from "../../application/ingestion/inventory-sync.js";
import type { MissingEvidence } from "../../application/ingestion/missing-evidence.js";

export type SyncRunStatus = "STARTED" | "SUCCEEDED" | "FAILED" | "INCOMPLETE";

export interface SyncRun {
  id: UUID;
  source: "avito";
  capability: string;
  startedAt: ISODateTime;
  completedAt?: ISODateTime;
  status: SyncRunStatus;
  pagesRead: number;
  recordsSeen: number;
  snapshotComplete: boolean;
  errorCode?: string;
  sanitizedError?: string;
}

export interface ObserveStore {
  startSyncRun(capability: string, startedAt: ISODateTime): Promise<SyncRun>;
  finishInventorySync(runId: UUID, snapshot: InventorySnapshot): Promise<void>;
  failSyncRun(runId: UUID, completedAt: ISODateTime, code: string, sanitizedError: string): Promise<void>;

  saveMetricWindow(metric: PlatformMetricWindow): Promise<void>;

  getMissingEvidence(listingId: UUID): Promise<MissingEvidence | undefined>;
  saveMissingEvidence(listingId: UUID, evidence: MissingEvidence, runId: UUID): Promise<void>;
  clearMissingEvidence(listingId: UUID): Promise<void>;
}
