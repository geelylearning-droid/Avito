import type { LeadEvent } from "../../domain/model.js";
import type { DailyAgentDataProvider, DailyAgentDataset } from "../../application/agent/daily-agent-data-provider.js";
import type { ContentVersionStore } from "./postgres-content-version-store.js";

export class PostgresDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly content: ContentVersionStore,
  ) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const listings = (await this.db.query("SELECT l.* FROM listings l JOIN properties p ON p.id=l.property_id LEFT JOIN listing_work_states ws ON ws.listing_id=l.id WHERE l.platform='avito' AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') AND p.status='AVAILABLE' AND p.available IS DISTINCT FROM FALSE ORDER BY COALESCE(ws.updated_at, to_timestamp(0)), l.id")).rows;
    const properties = (await this.db.query("SELECT * FROM properties WHERE id = ANY($1)", [listings.map((x) => x.property_id)])).rows;
    const windows = (await this.db.query(
      "SELECT DISTINCT ON (listing_id, source, window_from, window_to) * FROM metric_windows WHERE window_to >= $1 AND window_from <= $2 ORDER BY listing_id, source, window_from, window_to, captured_at DESC, id DESC",
      [input.from, input.to],
    )).rows;
    const media = listings.length ? (await this.db.query("SELECT * FROM listing_media WHERE listing_id = ANY($1) ORDER BY listing_id,position", [listings.map((x) => x.id)])).rows : [];
    const leads = listings.length ? (await this.db.query(
      "SELECT * FROM lead_events WHERE occurred_at >= $1 AND occurred_at <= $2 AND listing_id = ANY($3) ORDER BY occurred_at",
      [input.from, input.to, listings.map((x) => x.id)],
    )).rows : [];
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
      const listingMedia = media.filter((m) => m.listing_id === listing.id).map((m) => ({
        id:m.id, position:Number(m.position), kind:m.kind,
        ...(m.width == null ? {} : { width:Number(m.width) }), ...(m.height == null ? {} : { height:Number(m.height) }),
        ...(m.quality_score == null ? {} : { qualityScore:Number(m.quality_score) }),
        ...(m.brightness_score == null ? {} : { brightnessScore:Number(m.brightness_score) }),
        ...(m.clutter_score == null ? {} : { clutterScore:Number(m.clutter_score) }),
        ...(m.scene == null ? {} : { scene:m.scene }), ...(m.has_text_overlay == null ? {} : { hasTextOverlay:m.has_text_overlay }),
        ...(m.has_watermark == null ? {} : { hasWatermark:m.has_watermark }),
        ...(m.attractiveness_score == null ? {} : { attractivenessScore:Number(m.attractiveness_score) }),
        ...(m.information_score == null ? {} : { informationScore:Number(m.information_score) }),
        ...(m.visual_feedback == null ? {} : { visualFeedback:String(m.visual_feedback) }),
      }));
      items.push({ listing, currentContent, facts:[], ...(listingMedia.length ? { media:listingMedia } : {}) });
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
      leads:leads.map((event): LeadEvent => ({
        id:event.id, personKey:event.person_key, stage:event.stage,
        occurredAt:new Date(event.occurred_at).toISOString(), source:event.source,
        ...(event.property_id ? { propertyId:event.property_id } : {}),
        ...(event.listing_id ? { listingId:event.listing_id } : {}),
        ...(event.first_response_seconds == null ? {} : { firstResponseSeconds:Number(event.first_response_seconds) }),
      })),
    };
  }
}
