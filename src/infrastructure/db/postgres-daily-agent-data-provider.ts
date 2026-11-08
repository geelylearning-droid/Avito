import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow } from "../../domain/model.js";
import type { DailyAgentDataProvider, DailyAgentDataset } from "../../application/agent/daily-agent-data-provider.js";
import type { ContentVersionStore } from "./postgres-content-version-store.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../../domain/financial-policy.js";

function safeInteger(value: unknown, field: string, rowId: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`Database evidence ${field} for row ${rowId} is not a safe integer`);
  }
  return parsed;
}

function mapMetricWindows(rows: any[]): PlatformMetricWindow[] {
  // Preserve one row per source. Source ownership is part of the evidence:
  // collapsing CRM and Avito into a synthetic Avito row destroys provenance
  // and can make downstream decisions trust evidence from the wrong system.
  return rows.map((row) => ({
    id: row.id,
    listingId: row.listing_id,
    ...(row.external_item_id ? { externalItemId: row.external_item_id } : {}),
    from: new Date(row.window_from).toISOString(),
    to: new Date(row.window_to).toISOString(),
    ...(row.impressions == null ? {} : { impressions: safeInteger(row.impressions, "impressions", row.id) }),
    ...(row.views == null ? {} : { views: safeInteger(row.views, "views", row.id) }),
    ...(row.contacts == null ? {} : { contacts: safeInteger(row.contacts, "contacts", row.id) }),
    ...(row.qualified_leads == null ? {} : { qualifiedLeads: safeInteger(row.qualified_leads, "qualified_leads", row.id) }),
    ...(row.spend_kopecks == null ? {} : { spendKopecks: safeInteger(row.spend_kopecks, "spend_kopecks", row.id) }),
    source: row.source as PlatformMetricWindow["source"],
    capturedAt: new Date(row.captured_at).toISOString(),
  }));
}

export class PostgresDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly content: ContentVersionStore,
  ) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const financialSync = (await this.db.query("SELECT complete_through FROM crm_financial_sync_state WHERE source_key='crm'")).rows[0];
    const leadSync = (await this.db.query("SELECT complete_through FROM crm_lead_sync_state WHERE source_key='crm'")).rows[0];
    const listings = (await this.db.query("SELECT l.* FROM listings l JOIN properties p ON p.id=l.property_id LEFT JOIN listing_work_states ws ON ws.listing_id=l.id WHERE l.platform='avito' AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') AND p.status='AVAILABLE' AND p.available IS DISTINCT FROM FALSE ORDER BY COALESCE(ws.updated_at, to_timestamp(0)), l.id")).rows;
    // Platform-active inventory is a different fact from sellable agency inventory.
    // Keep every active Avito listing in the source snapshot, including listings
    // attached to reserved/sold/unavailable properties; those must not disappear
    // merely because the analytics working set excludes them.
    const activeInventoryRows = (await this.db.query(
      "SELECT l.id, l.property_id, p.id AS matched_property_id, p.status AS property_status, p.available AS property_available FROM listings l LEFT JOIN properties p ON p.id=l.property_id WHERE l.platform='avito' AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING') ORDER BY l.id",
    )).rows;
    const listingStateRows = (await this.db.query(
      'SELECT state, COUNT(*)::int AS count FROM "listings" WHERE platform=\'avito\' GROUP BY state ORDER BY state',
    )).rows;
    const orphanContentRow = (await this.db.query(
      'SELECT COUNT(*)::int AS count FROM content_versions cv LEFT JOIN "listings" l ON l.id=cv.listing_id WHERE cv.listing_id IS NOT NULL AND l.id IS NULL',
    )).rows[0];
    const activeListingIdsByProperty = new Map<string, string[]>();
    for (const row of activeInventoryRows) {
      if (!row.property_id) continue;
      const ids = activeListingIdsByProperty.get(row.property_id) ?? [];
      ids.push(row.id);
      activeListingIdsByProperty.set(row.property_id, ids);
    }
    const propertiesWithMultipleActiveListings = [...activeListingIdsByProperty.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([propertyId, listingIds]) => ({ propertyId, listingIds }));
    // Keep historical experiment assignments in the evidence dataset even after
    // a property is reserved/sold and its listing leaves the active portfolio.
    const experimentListings = (await this.db.query(
      "SELECT DISTINCT l.id, l.property_id FROM promotion_dose_assignments a JOIN promotion_dose_experiments e ON e.id=a.experiment_id JOIN listings l ON l.id=a.listing_id WHERE e.status IN ('RUNNING','INSUFFICIENT_DATA') AND e.measurement_starts_at <= $2 AND e.measurement_ends_at >= $1 AND e.measurement_ends_at + INTERVAL '120 days' >= $2",
      [input.from, input.to],
    )).rows;
    const listingIds = [...new Set([...listings.map((x) => x.id), ...experimentListings.map((x) => x.id)])];
    const propertyIds = [...new Set([...listings.map((x) => x.property_id), ...experimentListings.map((x) => x.property_id)])];
    const properties = (await this.db.query("SELECT * FROM properties WHERE id = ANY($1)", [propertyIds])).rows;
    const windows = (await this.db.query(
      "SELECT DISTINCT ON (listing_id, source, window_from, window_to) * FROM metric_windows WHERE window_from >= $1 AND window_to <= $2 ORDER BY listing_id, source, window_from, window_to, captured_at DESC, id DESC",
      [input.from, input.to],
    )).rows;
    // Pull deal closures through the cohort maturation horizon, capped at the dataset capture time.
    // A deal closed after the Avito exposure window can still belong to a lead acquired inside it.
    const financialOutcomes = listingIds.length ? (await this.db.query(
      "SELECT * FROM deal_financial_outcomes WHERE occurred_at >= $1 AND occurred_at < LEAST($2::timestamptz + ($6::int * INTERVAL '1 day'), $5::timestamptz) AND (listing_id = ANY($3::uuid[]) OR property_id = ANY($4::uuid[])) ORDER BY occurred_at",
      [input.from, input.to, listingIds, propertyIds, input.capturedAt, LEAD_TO_DEAL_MATURATION_DAYS],
    )).rows : [];
    const media = listings.length ? (await this.db.query("SELECT * FROM listing_media WHERE listing_id = ANY($1) ORDER BY listing_id,position", [listings.map((x) => x.id)])).rows : [];
    // Include exposure-period leads and every originating lead referenced by a
    // financial outcome in the maturation horizon, even when that lead predates the window.
    const leads = listingIds.length ? (await this.db.query(
      \`SELECT DISTINCT le.* FROM lead_events le WHERE ((le.occurred_at >= $1 AND le.occurred_at <= $2) OR le.source_record_id IN (SELECT d.lead_source_record_id FROM deal_financial_outcomes d WHERE d.occurred_at >= $1 AND d.occurred_at < LEAST($2::timestamptz + ($6::int * INTERVAL '1 day'), $5::timestamptz) AND d.lead_source_record_id IS NOT NULL AND (d.listing_id = ANY($3::uuid[]) OR d.property_id = ANY($4::uuid[])))) AND (le.listing_id = ANY($3::uuid[]) OR le.property_id = ANY($4::uuid[])
        OR EXISTS (
          SELECT 1 FROM lead_events originating_contact
          WHERE originating_contact.source='crm'
            AND originating_contact.source_record_id=le.originating_contact_source_record_id
            AND (originating_contact.listing_id = ANY($3::uuid[]) OR originating_contact.property_id = ANY($4::uuid[]))
        )
        OR (le.source='crm' AND le.listing_id IS NULL AND le.property_id IS NULL)) ORDER BY le.occurred_at\`,
      [input.from, input.to, listingIds, propertyIds, input.capturedAt, LEAD_TO_DEAL_MATURATION_DAYS],
    )).rows : [];
    const activePropertyIds = new Set(listings.map((listing) => listing.property_id));
    const mappedProperties = properties.filter((p) => activePropertyIds.has(p.id)).map((p) => ({
      id:p.id, complex:p.complex_name ?? undefined, address:p.address ?? undefined, propertyType:p.property_type,
      rooms:p.rooms ?? undefined, areaM2:p.area_m2 == null ? undefined : Number(p.area_m2), floor:p.floor ?? undefined,
      floorsTotal:p.floors_total ?? undefined, priceKopecks:p.price_kopecks == null ? undefined : safeInteger(p.price_kopecks, "price_kopecks", p.id),
      status:p.status, available:p.available ?? undefined, features:[], advantages:[], disadvantages:[],
      infrastructureFacts:[], transportFacts:[], targetAudiences:[], provenance:{},
      createdAt:new Date(p.created_at).toISOString(), updatedAt:new Date(p.updated_at).toISOString(),
    }));
    const mappedListings = listings.map((l) => ({
      id:l.id, propertyId:l.property_id, platform:"avito" as const, externalItemId:l.external_item_id ?? undefined,
      state:l.state, autonomyLevel:l.autonomy_level, createdAt:new Date(l.created_at).toISOString(),
      updatedAt:new Date(l.updated_at).toISOString(),
    }));
    const currentContentByListingId = new Map<string, Awaited<ReturnType<ContentVersionStore["getCurrentForListing"]>>>();
    const inventoryListingIds = [...new Set(activeInventoryRows.map((row) => row.id as string))];
    for (const listingId of new Set([...inventoryListingIds, ...mappedListings.map((listing) => listing.id)])) {
      currentContentByListingId.set(listingId, await this.content.getCurrentForListing(listingId));
    }
    const items = [];
    for (const listing of mappedListings) {
      const currentContent = currentContentByListingId.get(listing.id);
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
      ...(financialSync?.complete_through ? {crmFinancialsCompleteThrough:new Date(financialSync.complete_through).toISOString()} : {}),
      ...(leadSync?.complete_through ? {crmLeadsCompleteThrough:new Date(leadSync.complete_through).toISOString()} : {}),
      inventory: {
        activeListingIds: inventoryListingIds,
        financialEvidenceListingIds: listingIds,
        financialEvidencePropertyIds: propertyIds,
        experimentListingIds: [...new Set(experimentListings.map((listing) => listing.id as string))],
        activeListingsMissingContentIds: inventoryListingIds.filter((listingId) => !currentContentByListingId.get(listingId)),
        experimentListingsMissingContentIds: experimentListings.filter((listing) => !currentContentByListingId.get(listing.id)).map((listing) => listing.id),
        activeListingsWithNonAvailablePropertyIds: activeInventoryRows.filter((row) => row.matched_property_id && (row.property_status !== "AVAILABLE" || row.property_available === false)).map((row) => row.id),
        activeListingsWithMissingPropertyIds: activeInventoryRows.filter((row) => !row.matched_property_id).map((row) => row.id),
        propertiesWithMultipleActiveListings,
        listingStateCounts: Object.fromEntries(listingStateRows.map((row) => [String(row.state ?? "UNKNOWN"), Number(row.count ?? 0)])),
        orphanContentVersionCount: Number(orphanContentRow?.count ?? 0),
        agencyOwnershipVerification: "NOT_CONFIGURED",
      },
      activeListingIdsByProperty:(() => { const map = new Map<string, string[]>(); for (const listing of mappedListings) { const ids = map.get(listing.propertyId) ?? []; ids.push(listing.id); map.set(listing.propertyId, ids); } return map; })(),
      dealFinancialOutcomes:financialOutcomes.map((row): DealFinancialOutcome => ({
        id:row.id, dealId:row.deal_id, personKey:row.person_key,
        ...(row.lead_source_record_id ? {leadSourceRecordId:row.lead_source_record_id} : {}),
        marginKopecks:safeInteger(row.margin_kopecks, "margin_kopecks", row.id), occurredAt:new Date(row.occurred_at).toISOString(),
        source:row.source, sourceRecordId:row.source_record_id,
        ...(row.property_id ? { propertyId:row.property_id } : {}),
        ...(row.listing_id ? { listingId:row.listing_id } : {}),
        ...(row.revenue_kopecks == null ? {} : { revenueKopecks:safeInteger(row.revenue_kopecks, "revenue_kopecks", row.id) }),
      })),
      leads:leads.map((event): LeadEvent => ({
        id:event.id, personKey:event.person_key, stage:event.stage,
        occurredAt:new Date(event.occurred_at).toISOString(), source:event.source,
        ...(event.source_record_id ? { sourceRecordId:event.source_record_id } : {}),
        ...(event.originating_contact_source_record_id ? { originatingContactSourceRecordId:event.originating_contact_source_record_id } : {}),
        ...(event.property_id ? { propertyId:event.property_id } : {}),
        ...(event.listing_id ? { listingId:event.listing_id } : {}),
        ...(event.first_response_seconds == null ? {} : { firstResponseSeconds:safeInteger(event.first_response_seconds, "first_response_seconds", event.id) }),
      })),
    };
  }
}
