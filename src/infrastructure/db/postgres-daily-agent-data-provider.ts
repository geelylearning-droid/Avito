import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow } from "../../domain/model.js";
import type { DailyAgentDataProvider, DailyAgentDataset } from "../../application/agent/daily-agent-data-provider.js";
import type { ContentVersionStore } from "./postgres-content-version-store.js";


const sourcePriority: Record<PlatformMetricWindow["source"], number> = {
  avito: 0,
  crm: 1,
  derived: 2,
};

function mapMetricWindows(rows: any[]): PlatformMetricWindow[] {
  const mapped: PlatformMetricWindow[] = rows.map((row) => ({
    id: row.id,
    listingId: row.listing_id,
    ...(row.external_item_id ? { externalItemId: row.external_item_id } : {}),
    from: new Date(row.window_from).toISOString(),
    to: new Date(row.window_to).toISOString(),
    ...(row.impressions == null ? {} : { impressions: Number(row.impressions) }),
    ...(row.views == null ? {} : { views: Number(row.views) }),
    ...(row.contacts == null ? {} : { contacts: Number(row.contacts) }),
    ...(row.qualified_leads == null ? {} : { qualifiedLeads: Number(row.qualified_leads) }),
    ...(row.spend_kopecks == null ? {} : { spendKopecks: Number(row.spend_kopecks) }),
    source: row.source as PlatformMetricWindow["source"],
    capturedAt: new Date(row.captured_at).toISOString(),
  }));
  const groups = new Map<string, PlatformMetricWindow[]>();
  for (const window of mapped) {
    const key = `${window.listingId}|${window.from}|${window.to}`;
    groups.set(key, [...(groups.get(key) ?? []), window]);
  }

  return [...groups.values()].map((group) => {
    const ordered = [...group].sort((a, b) =>
      sourcePriority[a.source] - sourcePriority[b.source] ||
      b.capturedAt.localeCompare(a.capturedAt));
    const pick = (
      field: "impressions" | "views" | "contacts" | "qualifiedLeads" | "spendKopecks",
      priorities: PlatformMetricWindow["source"][],
    ): number | undefined => {
      for (const source of priorities) {
        const found = group.find((window) => window.source === source && window[field] !== undefined);
        if (found) return found[field];
      }
      return undefined;
    };
    const latestCapture = group.reduce((latest, window) =>
      window.capturedAt > latest ? window.capturedAt : latest, group[0]!.capturedAt);
    const primary = ordered[0]!;
    return {
      ...primary,
      ...(pick("impressions", ["avito", "crm", "derived"]) === undefined ? {} : { impressions: pick("impressions", ["avito", "crm", "derived"]) }),
      ...(pick("views", ["avito", "crm", "derived"]) === undefined ? {} : { views: pick("views", ["avito", "crm", "derived"]) }),
      ...(pick("contacts", ["avito", "crm", "derived"]) === undefined ? {} : { contacts: pick("contacts", ["avito", "crm", "derived"]) }),
      ...(pick("qualifiedLeads", ["crm", "avito", "derived"]) === undefined ? {} : { qualifiedLeads: pick("qualifiedLeads", ["crm", "avito", "derived"]) }),
      ...(pick("spendKopecks", ["avito", "crm", "derived"]) === undefined ? {} : { spendKopecks: pick("spendKopecks", ["avito", "crm", "derived"]) }),
      capturedAt: latestCapture,
    };
  });
}

export class PostgresDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly content: ContentVersionStore,
  ) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const listings = (await this.db.query("SELECT l.* FROM listings l JOIN properties p ON p.id=l.property_id LEFT JOIN listing_work_states ws ON ws.listing_id=l.id WHERE l.platform='avito' AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') AND p.status='AVAILABLE' AND p.available IS DISTINCT FROM FALSE ORDER BY COALESCE(ws.updated_at, to_timestamp(0)), l.id")).rows;
    const properties = (await this.db.query("SELECT * FROM properties WHERE id = ANY($1)", [listings.map((x) => x.property_id)])).rows;
    const windows = (await this.db.query(
      "SELECT DISTINCT ON (listing_id, source, window_from, window_to) * FROM metric_windows WHERE window_from >= $1 AND window_to <= $2 ORDER BY listing_id, source, window_from, window_to, captured_at DESC, id DESC",
      [input.from, input.to],
    )).rows;
    const listingIds = listings.map((x) => x.id);
    const propertyIds = [...new Set(listings.map((x) => x.property_id))];
    const financialOutcomes = listings.length ? (await this.db.query(
      "SELECT * FROM deal_financial_outcomes WHERE occurred_at >= $1 AND occurred_at < $2 AND (listing_id = ANY($3::uuid[]) OR property_id = ANY($4::uuid[])) ORDER BY occurred_at",
      [input.from, input.to, listingIds, propertyIds],
    )).rows : [];
    const media = listings.length ? (await this.db.query("SELECT * FROM listing_media WHERE listing_id = ANY($1) ORDER BY listing_id,position", [listings.map((x) => x.id)])).rows : [];
    const leads = listings.length ? (await this.db.query(
      "SELECT * FROM lead_events WHERE occurred_at >= $1 AND occurred_at < $2 AND (listing_id = ANY($3::uuid[]) OR property_id = ANY($4::uuid[])) ORDER BY occurred_at",
      [input.from, input.to, listingIds, propertyIds],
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
      windows: mapMetricWindows(windows),
      activeListingIdsByProperty:(() => { const map = new Map<string, string[]>(); for (const listing of mappedListings) { const ids = map.get(listing.propertyId) ?? []; ids.push(listing.id); map.set(listing.propertyId, ids); } return map; })(),
      dealFinancialOutcomes:financialOutcomes.map((row): DealFinancialOutcome => ({
        id:row.id, dealId:row.deal_id, personKey:row.person_key,
        marginKopecks:Number(row.margin_kopecks), occurredAt:new Date(row.occurred_at).toISOString(),
        source:row.source, sourceRecordId:row.source_record_id,
        ...(row.property_id ? { propertyId:row.property_id } : {}),
        ...(row.listing_id ? { listingId:row.listing_id } : {}),
        ...(row.revenue_kopecks == null ? {} : { revenueKopecks:Number(row.revenue_kopecks) }),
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
