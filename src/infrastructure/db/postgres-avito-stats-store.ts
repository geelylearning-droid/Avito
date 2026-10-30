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
    const params:unknown[]=[];
    const values=input.metrics.map((row,index) => {
      const base=index*10;
      params.push(
        row.id,row.listingId,row.externalItemId,input.from,input.to,
        row.metric.impressions ?? null,row.metric.views ?? null,row.metric.contacts ?? null,
        row.metric.allSpendingKopecks ?? null,input.capturedAt,
      );
      return `($${base+1},$${base+2},$${base+3},$${base+4},$${base+5},$${base+6},$${base+7},$${base+8},$${base+9},'avito',$${base+10})`;
    }).join(",");
    await this.db.query(
      `INSERT INTO metric_windows
       (id,listing_id,external_item_id,window_from,window_to,impressions,views,contacts,spend_kopecks,source,captured_at)
       VALUES ${values}
       ON CONFLICT (listing_id,source,window_from,window_to) DO UPDATE SET
         external_item_id=EXCLUDED.external_item_id,
         impressions=EXCLUDED.impressions,
         views=EXCLUDED.views,
         contacts=EXCLUDED.contacts,
         spend_kopecks=EXCLUDED.spend_kopecks,
         captured_at=EXCLUDED.captured_at
       WHERE metric_windows.captured_at <= EXCLUDED.captured_at`,
      params,
    );
  }
}
