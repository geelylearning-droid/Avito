import type { ListingConversionObservation } from "../../application/content/listing-conversion-intelligence.js";

export interface ListingConversionIntelligenceStore {
  save(observation: ListingConversionObservation): Promise<void>;
  loadRecent(limit?: number): Promise<readonly ListingConversionObservation[]>;
}

export class PostgresListingConversionIntelligenceStore implements ListingConversionIntelligenceStore {
  constructor(private readonly db:{query(sql:string,params?:unknown[]):Promise<{rows:any[]}>}) {}

  async save(observation:ListingConversionObservation):Promise<void>{
    await this.db.query(
      "INSERT INTO listing_conversion_feature_snapshots(listing_id,content_version_id,captured_at,features,performance,evidence) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (listing_id,content_version_id,captured_at) DO UPDATE SET features=EXCLUDED.features,performance=EXCLUDED.performance,evidence=EXCLUDED.evidence",
      [observation.listingId,observation.features.contentVersionId,observation.capturedAt,JSON.stringify(observation.features),JSON.stringify(observation.performance),observation.evidence],
    );
  }

  async loadRecent(limit=5000):Promise<readonly ListingConversionObservation[]>{
    const r=await this.db.query(
      "SELECT listing_id,captured_at,features,performance,evidence FROM listing_conversion_feature_snapshots ORDER BY captured_at DESC LIMIT $1",
      [limit],
    );
    return r.rows.map((row)=>({
      listingId:row.listing_id,
      capturedAt:new Date(row.captured_at).toISOString(),
      features:row.features,
      performance:row.performance,
      evidence:row.evidence,
    }));
  }
}
