import type { AvitoStatsStore, TrackedAvitoListing } from "../../application/ingestion/sync-avito-stats.js";

export class PostgresAvitoStatsStore implements AvitoStatsStore {
  constructor(private readonly db: { query(sql:string, params?:unknown[]):Promise<{rows:any[]}> }) {}

  async listTrackedListings(): Promise<TrackedAvitoListing[]> {
    const result=await this.db.query(
      "SELECT id,external_item_id FROM listings WHERE platform='avito' AND external_item_id IS NOT NULL AND state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') ORDER BY id"
    );
    return result.rows.map((row) => ({id:row.id,externalItemId:String(row.external_item_id)}));
  }

  async saveMetricWindows(input: Parameters<AvitoStatsStore["saveMetricWindows"]>[0]): Promise<void> {
    if(input.metrics.length===0) return;
    await this.db.query("BEGIN");
    try {
      for(const row of input.metrics) {
        await this.db.query(
          `INSERT INTO metric_windows
           (id,listing_id,external_item_id,window_from,window_to,impressions,views,contacts,spend_kopecks,source,captured_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'avito',$10)
           ON CONFLICT (listing_id,source,window_from,window_to,captured_at) DO NOTHING`,
          [
            row.id,row.listingId,row.externalItemId,input.from,input.to,
            row.metric.impressions ?? null,row.metric.views ?? null,row.metric.contacts ?? null,
            row.metric.allSpendingKopecks ?? null,input.capturedAt,
          ],
        );
      }
      await this.db.query("COMMIT");
    } catch(error) {
      await this.db.query("ROLLBACK");
      throw error;
    }
  }
}
