import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { AvitoObserveSnapshot } from "../../application/ingestion/avito-observe-cycle.js";
import type { AvitoSnapshotStore } from "../../application/ingestion/avito-snapshot-store.js";
import { extractInventoryMedia } from "../../application/ingestion/avito-media-extractor.js";

async function tx<T>(pool: Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export class PostgresAvitoSnapshotStore implements AvitoSnapshotStore {
  constructor(private readonly pool: Pool) {}

  async save(snapshot: AvitoObserveSnapshot): Promise<void> {
    await tx(this.pool, async (client) => {
      const runId = randomUUID();
      await client.query(
        `INSERT INTO sync_runs(id,source,capability,started_at,completed_at,status,pages_read,records_seen,snapshot_complete)
         VALUES ($1,'avito','observe_cycle',$2,$2,'SUCCEEDED',$3,$4,true)`,
        [runId, snapshot.capturedAt, snapshot.inventory.pagesRead, snapshot.inventory.items.length],
      );

      for (const item of snapshot.inventory.items) {
        await client.query(
          `INSERT INTO inventory_observations(sync_run_id,external_item_id,platform_status,observed_at,raw_payload)
           VALUES ($1,$2,$3,$4,$5::jsonb)
           ON CONFLICT (sync_run_id,external_item_id) DO NOTHING`,
          [runId,item.externalItemId,item.status ?? null,snapshot.capturedAt,JSON.stringify(item.raw)],
        );
      }

      for (const item of snapshot.inventory.items) {
        const found = await client.query("SELECT id FROM listings WHERE platform='avito' AND external_item_id=$1 LIMIT 1", [item.externalItemId]);
        const listingId = found.rows[0]?.id;
        if (typeof listingId !== "string") continue;
        const media = extractInventoryMedia(item.externalItemId, item.raw);
        await client.query("DELETE FROM listing_media WHERE listing_id=$1", [listingId]);
        if (!media.length) continue;
        for (const m of media) {
          await client.query(
            "INSERT INTO listing_media(id,listing_id,position,kind,source_url,captured_at) VALUES ($1,$2,$3,$4,$5,$6)",
            [m.id,listingId,m.position,m.kind,m.sourceUrl,snapshot.capturedAt],
          );
        }
      }

      for (const metric of snapshot.metrics) {
        const listing = await client.query(
          "SELECT id FROM listings WHERE platform='avito' AND external_item_id=$1 LIMIT 1",
          [String(metric.itemId)],
        );
        const listingId = listing.rows[0]?.id;
        if (typeof listingId !== "string") continue;

        await client.query(
          `INSERT INTO metric_windows
           (id,listing_id,external_item_id,window_from,window_to,impressions,views,contacts,qualified_leads,
            spend_kopecks,revenue_kopecks,source,captured_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NULL,$9,NULL,'avito',$10)
           ON CONFLICT (listing_id,source,window_from,window_to,captured_at) DO NOTHING`,
          [
            randomUUID(), listingId, String(metric.itemId),
            snapshot.capturedAt, snapshot.capturedAt,
            metric.impressions ?? null, metric.views ?? null, metric.contacts ?? null,
            metric.allSpendingKopecks ?? null, snapshot.capturedAt,
          ],
        );
      }
    });
  }
}
