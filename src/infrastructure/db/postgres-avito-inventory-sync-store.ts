import type { Pool, PoolClient } from "pg";
import type { InventorySnapshot } from "../../application/ingestion/inventory-sync.js";

export interface AvitoInventorySnapshotWriteResult {
  syncRunId: string;
  observationsSaved: number;
  missingEvidenceCount: number;
  confirmedMissingCount: number;
  snapshotComplete: boolean;
}

/**
 * Persists an Avito inventory read as an immutable observation run.
 * Missing-listing evidence is changed only after a complete pagination pass.
 */
export class PostgresAvitoInventorySyncStore {
  constructor(private readonly pool: Pick<Pool, "connect">) {}

  async recordFailure(input: { startedAt: string; completedAt: string }): Promise<{ syncRunId: string }> {
    if (!Number.isFinite(Date.parse(input.startedAt)) ||
        !Number.isFinite(Date.parse(input.completedAt)) ||
        Date.parse(input.completedAt) < Date.parse(input.startedAt)) {
      throw new Error("Avito inventory failure metadata is invalid");
    }
    const client = await this.pool.connect();
    try {
      const result = await client.query<{ id: string }>(
        `INSERT INTO sync_runs(
          source,capability,started_at,completed_at,status,pages_read,records_seen,snapshot_complete,error_code,sanitized_error
        ) VALUES('avito-mcp','inventory',$1,$2,'FAILED',0,0,false,'INVENTORY_READ_FAILED','Inventory read failed; detailed error is available only in the worker output.')
        RETURNING id`,
        [input.startedAt, input.completedAt],
      );
      const syncRunId = result.rows[0]?.id;
      if (!syncRunId) throw new Error("Avito inventory failure run was not created");
      return { syncRunId };
    } finally {
      (client as PoolClient).release();
    }
  }

  async recordSnapshot(input: {
    snapshot: InventorySnapshot;
    startedAt: string;
    completedAt: string;
  }): Promise<AvitoInventorySnapshotWriteResult> {
    const { snapshot, startedAt, completedAt } = input;
    if (!Number.isFinite(Date.parse(startedAt)) ||
        !Number.isFinite(Date.parse(completedAt)) ||
        Date.parse(completedAt) < Date.parse(startedAt) ||
        !Number.isFinite(Date.parse(snapshot.capturedAt)) ||
        !Number.isSafeInteger(snapshot.pagesRead) || snapshot.pagesRead < 1 ||
        !Array.isArray(snapshot.items) || snapshot.items.length > 100_000 ||
        typeof snapshot.completed !== "boolean") {
      throw new Error("Avito inventory snapshot metadata is invalid");
    }

    const seen = new Set<string>();
    for (const item of snapshot.items) {
      if (!item || typeof item.externalItemId !== "string" ||
          !item.externalItemId.trim() || item.externalItemId.length > 128 ||
          (item.status !== undefined && (typeof item.status !== "string" || item.status.length > 100)) ||
          !item.raw || typeof item.raw !== "object" || Array.isArray(item.raw) ||
          seen.has(item.externalItemId)) {
        throw new Error("Avito inventory snapshot contains an invalid or duplicate listing");
      }
      seen.add(item.externalItemId);
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const run = await client.query<{ id: string }>(
        `INSERT INTO sync_runs(
          source,capability,started_at,completed_at,status,pages_read,records_seen,snapshot_complete
        ) VALUES('avito-mcp','inventory',$1,$2,$3,$4,$5,$6)
        RETURNING id`,
        [
          startedAt,
          completedAt,
          snapshot.completed ? "SUCCEEDED" : "INCOMPLETE",
          snapshot.pagesRead,
          snapshot.items.length,
          snapshot.completed,
        ],
      );
      const syncRunId = run.rows[0]?.id;
      if (!syncRunId) throw new Error("Avito inventory sync run was not created");

      const chunkSize = 250;
      for (let offset = 0; offset < snapshot.items.length; offset += chunkSize) {
        const chunk = snapshot.items.slice(offset, offset + chunkSize).map((item) => ({
          external_item_id: item.externalItemId,
          platform_status: item.status ?? null,
          raw_payload: item.raw,
        }));
        await client.query(
          `INSERT INTO inventory_observations(
            sync_run_id,external_item_id,platform_status,observed_at,raw_payload
          )
          SELECT $1,observation.external_item_id,observation.platform_status,$2,observation.raw_payload
          FROM jsonb_to_recordset($3::jsonb) AS observation(
            external_item_id text,platform_status text,raw_payload jsonb
          )`,
          [syncRunId, snapshot.capturedAt, JSON.stringify(chunk)],
        );
      }

      let missingEvidenceCount = 0;
      let confirmedMissingCount = 0;
      if (snapshot.completed) {
        const seenIds = [...seen];
        await client.query(
          `DELETE FROM listing_missing_evidence AS evidence
          USING listings AS listing
          WHERE evidence.listing_id=listing.id
            AND listing.platform='avito'
            AND listing.external_item_id=ANY($1::text[])`,
          [seenIds],
        );
        const reconciliation = await client.query<{
          missing_evidence_count: number | string;
          confirmed_missing_count: number | string;
        }>(
          `WITH missing AS (
            SELECT listing.id,listing.external_item_id,evidence.consecutive_complete_misses,evidence.first_missed_at
            FROM listings AS listing
            LEFT JOIN listing_missing_evidence AS evidence ON evidence.listing_id=listing.id
            WHERE listing.platform='avito'
              AND listing.external_item_id IS NOT NULL
              AND NOT (listing.external_item_id=ANY($2::text[]))
          ), upserted AS (
            INSERT INTO listing_missing_evidence(
              listing_id,external_item_id,consecutive_complete_misses,
              first_missed_at,last_missed_at,last_sync_run_id
            )
            SELECT id,external_item_id,COALESCE(consecutive_complete_misses,0)+1,
              COALESCE(first_missed_at,$3),$3,$1
            FROM missing
            ON CONFLICT(listing_id) DO UPDATE SET
              external_item_id=EXCLUDED.external_item_id,
              consecutive_complete_misses=listing_missing_evidence.consecutive_complete_misses+1,
              last_missed_at=EXCLUDED.last_missed_at,
              last_sync_run_id=EXCLUDED.last_sync_run_id,
              updated_at=now()
            RETURNING consecutive_complete_misses
          )
          SELECT COUNT(*)::int AS missing_evidence_count,
            COUNT(*) FILTER (WHERE consecutive_complete_misses>=2)::int AS confirmed_missing_count
          FROM upserted`,
          [syncRunId, seenIds, snapshot.capturedAt],
        );
        missingEvidenceCount = Number(reconciliation.rows[0]?.missing_evidence_count ?? 0);
        confirmedMissingCount = Number(reconciliation.rows[0]?.confirmed_missing_count ?? 0);
      }

      await client.query("COMMIT");
      return {
        syncRunId,
        observationsSaved: snapshot.items.length,
        missingEvidenceCount,
        confirmedMissingCount,
        snapshotComplete: snapshot.completed,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      (client as PoolClient).release();
    }
  }
}
