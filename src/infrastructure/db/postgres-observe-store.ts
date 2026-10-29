import type { Pool, PoolClient } from "pg";
import type { PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { InventorySnapshot } from "../../application/ingestion/inventory-sync.js";
import type { MissingEvidence } from "../../application/ingestion/missing-evidence.js";
import type { ObserveStore, SyncRun } from "./contracts.js";

async function tx<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export class PostgresObserveStore implements ObserveStore {
  constructor(private readonly pool: Pool) {}

  async startSyncRun(capability: string, startedAt: string): Promise<SyncRun> {
    const result = await this.pool.query(
      `INSERT INTO sync_runs(source, capability, started_at, status)
       VALUES ('avito', $1, $2, 'STARTED')
       RETURNING id`,
      [capability, startedAt],
    );
    const id = result.rows[0]?.id;
    if (typeof id !== "string") throw new Error("Failed to create sync run");
    return {
      id,
      source: "avito",
      capability,
      startedAt,
      status: "STARTED",
      pagesRead: 0,
      recordsSeen: 0,
      snapshotComplete: false,
    };
  }

  async finishInventorySync(runId: UUID, snapshot: InventorySnapshot): Promise<void> {
    await tx(this.pool, async (client) => {
      for (const item of snapshot.items) {
        await client.query(
          `INSERT INTO inventory_observations
             (sync_run_id, external_item_id, platform_status, observed_at, raw_payload)
           VALUES ($1,$2,$3,$4,$5::jsonb)
           ON CONFLICT (sync_run_id, external_item_id) DO NOTHING`,
          [runId, item.externalItemId, item.status ?? null, snapshot.capturedAt, JSON.stringify(item.raw)],
        );
      }
      const status = snapshot.completed ? "SUCCEEDED" : "INCOMPLETE";
      const result = await client.query(
        `UPDATE sync_runs
         SET completed_at=$2, status=$3, pages_read=$4, records_seen=$5, snapshot_complete=$6
         WHERE id=$1 AND status='STARTED'`,
        [runId, snapshot.capturedAt, status, snapshot.pagesRead, snapshot.items.length, snapshot.completed],
      );
      if (result.rowCount !== 1) throw new Error("Sync run is not in STARTED state");
    });
  }

  async failSyncRun(runId: UUID, completedAt: string, code: string, sanitizedError: string): Promise<void> {
    await this.pool.query(
      `UPDATE sync_runs
       SET completed_at=$2, status='FAILED', error_code=$3, sanitized_error=$4, snapshot_complete=false
       WHERE id=$1 AND status='STARTED'`,
      [runId, completedAt, code, sanitizedError.slice(0, 1000)],
    );
  }

  async saveMetricWindow(metric: PlatformMetricWindow): Promise<void> {
    await this.pool.query(
      `INSERT INTO metric_windows
       (id,listing_id,external_item_id,window_from,window_to,impressions,views,contacts,
        qualified_leads,spend_kopecks,revenue_kopecks,source,captured_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (listing_id,source,window_from,window_to,captured_at) DO NOTHING`,
      [
        metric.id, metric.listingId, metric.externalItemId ?? null, metric.from, metric.to,
        metric.impressions ?? null, metric.views ?? null, metric.contacts ?? null,
        metric.qualifiedLeads ?? null, metric.spendKopecks ?? null, metric.revenueKopecks ?? null,
        metric.source, metric.capturedAt,
      ],
    );
  }

  async getMissingEvidence(listingId: UUID): Promise<MissingEvidence | undefined> {
    const result = await this.pool.query(
      `SELECT external_item_id, consecutive_complete_misses, first_missed_at, last_missed_at
       FROM listing_missing_evidence WHERE listing_id=$1`,
      [listingId],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      externalItemId: row.external_item_id,
      consecutiveCompleteMisses: Number(row.consecutive_complete_misses),
      firstMissedAt: new Date(row.first_missed_at).toISOString(),
      lastMissedAt: new Date(row.last_missed_at).toISOString(),
    };
  }

  async saveMissingEvidence(listingId: UUID, evidence: MissingEvidence, runId: UUID): Promise<void> {
    await this.pool.query(
      `INSERT INTO listing_missing_evidence
       (listing_id,external_item_id,consecutive_complete_misses,first_missed_at,last_missed_at,last_sync_run_id)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (listing_id) DO UPDATE SET
         external_item_id=EXCLUDED.external_item_id,
         consecutive_complete_misses=EXCLUDED.consecutive_complete_misses,
         first_missed_at=EXCLUDED.first_missed_at,
         last_missed_at=EXCLUDED.last_missed_at,
         last_sync_run_id=EXCLUDED.last_sync_run_id,
         updated_at=now()`,
      [listingId, evidence.externalItemId, evidence.consecutiveCompleteMisses, evidence.firstMissedAt, evidence.lastMissedAt, runId],
    );
  }

  async clearMissingEvidence(listingId: UUID): Promise<void> {
    await this.pool.query("DELETE FROM listing_missing_evidence WHERE listing_id=$1", [listingId]);
  }
}
