import type { ListingMediaCandidate } from "../../application/content/cover-intelligence.js";

export interface ListingMediaStore {
  loadForListings(listingIds: readonly string[]): Promise<ReadonlyMap<string, readonly ListingMediaCandidate[]>>;
}

export class PostgresListingMediaStore implements ListingMediaStore {
  constructor(private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }) {}

  async loadForListings(listingIds: readonly string[]): Promise<ReadonlyMap<string, readonly ListingMediaCandidate[]>> {
    const grouped = new Map<string, ListingMediaCandidate[]>();
    if (!listingIds.length) return grouped;
    const r = await this.db.query(
      "SELECT * FROM listing_media WHERE listing_id = ANY($1) ORDER BY listing_id,position", [listingIds],
    );
    for (const x of r.rows) {
      const media: ListingMediaCandidate = {
        id:x.id, position:Number(x.position), kind:x.kind,
        ...(x.width == null ? {} : { width:Number(x.width) }), ...(x.height == null ? {} : { height:Number(x.height) }),
        ...(x.quality_score == null ? {} : { qualityScore:Number(x.quality_score) }),
        ...(x.brightness_score == null ? {} : { brightnessScore:Number(x.brightness_score) }),
        ...(x.clutter_score == null ? {} : { clutterScore:Number(x.clutter_score) }),
      };
      grouped.set(x.listing_id, [...(grouped.get(x.listing_id) ?? []), media]);
    }
    return grouped;
  }
}
