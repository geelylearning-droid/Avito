import type { DailyAgentDataProvider, DailyAgentDataset } from "../../application/agent/daily-agent-data-provider.js";
import type { ContentVersionStore } from "./postgres-content-version-store.js";

export class PostgresDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly content: ContentVersionStore,
  ) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const listings = (await this.db.query("SELECT * FROM listings WHERE platform='avito' AND state NOT IN ('ARCHIVED','EXPIRED')")).rows;
    const properties = (await this.db.query("SELECT * FROM properties WHERE id = ANY($1)", [listings.map((x) => x.property_id)])).rows;
    const windows = (await this.db.query("SELECT * FROM metric_windows WHERE window_to >= $1 AND window_from <= $2", [input.from,input.to])).rows;
    const mappedProperties = properties.map((p) => ({
      id:p.id, complex:p.complex_name ?? undefined, address:p.address ?? undefined, propertyType:p.property_type,
      rooms:p.rooms ?? undefined, areaM2:p.area_m2 == null ? undefined : Number(p.area_m2), floor:p.floor ?? undefined,
      floorsTotal:p.floors_total ?? undefined, priceKopecks:p.price_kopecks == null ? undefined : Number(p.price_kopecks),
      status:p.status, available:p.available ?? undefined, features:[], advantages:[], disadvantages:[],
      infrastructureFacts:[], transportFacts:[], targetAudiences:[], provenance:{},
      createdAt:new Date(p.created_at).toISOString(), updatedAt:new Date(p.updated_at).toISOString(),
    }));
    const mappedListings = listings.map((l) => ({
      id:l.id, propertyId:l.property_id, platform:"avito" as const, externalItemId:l.external_item_id ?? undefined,
      state:l.state, autonomyLevel:l.autonomy_level, createdAt:new Date(l.created_at).toISOString(),
      updatedAt:new Date(l.updated_at).toISOString(),
    }));
    const items = [];
    for (const listing of mappedListings) {
      const currentContent = await this.content.getCurrentForListing(listing.id);
      if (!currentContent) continue;
      items.push({ listing, currentContent, facts:[] });
    }
    return {
      items, properties:mappedProperties,
      windows:windows.map((w) => ({
        id:w.id, listingId:w.listing_id, externalItemId:w.external_item_id ?? undefined,
        from:new Date(w.window_from).toISOString(), to:new Date(w.window_to).toISOString(),
        impressions:w.impressions == null ? undefined : Number(w.impressions), views:w.views == null ? undefined : Number(w.views),
        contacts:w.contacts == null ? undefined : Number(w.contacts), qualifiedLeads:w.qualified_leads == null ? undefined : Number(w.qualified_leads),
        spendKopecks:w.spend_kopecks == null ? undefined : Number(w.spend_kopecks), revenueKopecks:w.revenue_kopecks == null ? undefined : Number(w.revenue_kopecks),
        source:w.source, capturedAt:new Date(w.captured_at).toISOString(),
      })),
      leads:[],
    };
  }
}
