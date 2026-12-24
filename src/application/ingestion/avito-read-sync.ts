import { randomUUID } from "node:crypto";
import { readCompleteInventory, type InventorySource, type InventorySnapshot } from "./inventory-sync.js";
import type { AvitoStatsSource, AvitoStatsStore } from "./sync-avito-stats.js";
import type { AvitoStatsSyncRunStore } from "./avito-stats-sync-run.js";
import { runTrackedAvitoStatsSync } from "./avito-stats-sync-run.js";

export type AvitoReadStageStatus = "SUCCEEDED" | "INCOMPLETE" | "FAILED" | "SKIPPED";

export interface AvitoInventorySnapshotWriteResult {
  syncRunId: string;
  observationsSaved: number;
  missingEvidenceCount: number;
  confirmedMissingCount: number;
  snapshotComplete: boolean;
}

export interface AvitoReadSyncResult {
  status: "SUCCEEDED" | "PARTIAL" | "FAILED";
  accountId: number;
  startedAt: string;
  completedAt: string;
  inventory: {
    status: AvitoReadStageStatus;
    reason?: string;
    pagesRead?: number;
    listings?: number;
    persistence?: AvitoInventorySnapshotWriteResult;
  };
  statistics: {
    status: AvitoReadStageStatus;
    reason?: string;
    runId?: string;
    requested?: number;
    received?: number;
    saved?: number;
  };
}

/**
 * Coordinates the two existing read-only ingestion pipelines. Each stage keeps
 * its own durable run/observations and failure boundary; a failure in one stage
 * never suppresses the other. The caller owns the shared MCP runtime and account
 * lock, so this service performs no transport or infrastructure setup.
 */
export async function runAvitoReadSync(input: {
  accountId: number;
  from: string;
  to: string;
  startedAt?: string;
  capturedAt?: string;
  availableTools: readonly string[];
  inventorySource: InventorySource;
  inventoryStore: {
    recordSnapshot(input: { snapshot: InventorySnapshot; startedAt: string; completedAt: string }): Promise<AvitoInventorySnapshotWriteResult>;
    recordFailure?(input: { startedAt: string; completedAt: string }): Promise<{ syncRunId: string }>;
  };
  statsSource: AvitoStatsSource;
  statsStore: AvitoStatsStore;
  statsRunStore: AvitoStatsSyncRunStore;
  runId?: string;
}): Promise<AvitoReadSyncResult> {
  if (!Number.isSafeInteger(input.accountId) || input.accountId <= 0) {
    throw new Error("Avito read sync account ID must be a positive safe integer");
  }
  if (!Number.isFinite(Date.parse(input.from)) || !Number.isFinite(Date.parse(input.to)) ||
      Date.parse(input.from) >= Date.parse(input.to)) {
    throw new Error("Avito read sync statistics window is invalid");
  }
  const startedAt = input.startedAt ?? new Date().toISOString();
  const capturedAt = input.capturedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(startedAt)) || !Number.isFinite(Date.parse(capturedAt)) ||
      Date.parse(capturedAt) < Date.parse(input.to)) {
    throw new Error("Avito read sync timestamps are invalid");
  }

  const result: AvitoReadSyncResult = {
    status: "SUCCEEDED",
    accountId: input.accountId,
    startedAt,
    completedAt: capturedAt,
    inventory: { status: "SKIPPED" },
    statistics: { status: "SKIPPED" },
  };
  const tools = new Set(input.availableTools);

  if (!tools.has("items_get_items_info")) {
    result.inventory = { status: "SKIPPED", reason: "MCP_TOOL_UNAVAILABLE:items_get_items_info" };
  } else {
    try {
      const snapshot = await readCompleteInventory(input.inventorySource, capturedAt);
      const persistence = await input.inventoryStore.recordSnapshot({
        snapshot,
        startedAt,
        completedAt: new Date().toISOString(),
      });
      result.inventory = {
        status: snapshot.completed ? "SUCCEEDED" : "INCOMPLETE",
        pagesRead: snapshot.pagesRead,
        listings: snapshot.items.length,
        persistence,
        ...(!snapshot.completed ? { reason: "INVENTORY_PAGINATION_INCOMPLETE" } : {}),
      };
    } catch (error) {
      let reason = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
      if (input.inventoryStore.recordFailure) {
        try {
          await input.inventoryStore.recordFailure({ startedAt, completedAt: new Date().toISOString() });
        } catch {
          reason = "INVENTORY_READ_FAILED; FAILURE_STATUS_PERSISTENCE_FAILED";
        }
      }
      result.inventory = { status: "FAILED", reason };
    }
  }

  if (!tools.has("items_post_item_analytics")) {
    result.statistics = { status: "SKIPPED", reason: "MCP_TOOL_UNAVAILABLE:items_post_item_analytics" };
  } else {
    try {
      const stats = await runTrackedAvitoStatsSync({
        source: input.statsSource,
        store: input.statsStore,
        runStore: input.statsRunStore,
        accountId: input.accountId,
        from: input.from,
        to: input.to,
        capturedAt,
        startedAt,
        runId: input.runId ?? randomUUID(),
      });
      result.statistics = {
        status: "SUCCEEDED",
        runId: stats.runId,
        requested: stats.result.requested,
        received: stats.result.received,
        saved: stats.result.saved,
      };
    } catch (error) {
      result.statistics = {
        status: "FAILED",
        reason: (error instanceof Error ? error.message : String(error)).slice(0, 1000),
      };
    }
  }

  const statuses = [result.inventory.status, result.statistics.status];
  result.completedAt = new Date().toISOString();
  result.status = statuses.every((status) => status === "SUCCEEDED")
    ? "SUCCEEDED"
    : statuses.some((status) => status === "SUCCEEDED" || status === "INCOMPLETE")
      ? "PARTIAL"
      : "FAILED";
  return result;
}
