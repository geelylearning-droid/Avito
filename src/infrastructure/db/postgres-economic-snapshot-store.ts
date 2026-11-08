import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { buildEconomicSnapshot, type EconomicSnapshot } from "../../application/analytics/economic-snapshot.js";

interface Db {
  query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }>;
}

function iso(value: unknown): string {
  return new Date(String(value)).toISOString();
}

export class PostgresEconomicSnapshotStore {
  constructor(private readonly db: Db) {}

  async build(listingIds: readonly UUID[], now = new Date().toISOString()): Promise<EconomicSnapshot> {
    if (listingIds.length === 0) {
      return buildEconomicSnapshot({ listingIds: [], windows: [], leads: [], dealFinancialOutcomes: [], now });
    }

    const [windowRows, leadRows, outcomeRows, activeRows, leadWatermarkRows, financialWatermarkRows] = await Promise.all([
      this.db.query(
        `SELECT id,listing_id,window_from,window_to,impressions,views,contacts,qualified_leads,
          spend_kopecks,source,captured_at
         FROM metric_windows WHERE listing_id=ANY($1::uuid[]) ORDER BY listing_id,window_from,window_to,captured_at`,
        [listingIds],
      ),
      // Read the complete CRM event identity history: uniqueness must be global,
      // not merely within the selected listing cohort.
      this.db.query(
        `SELECT id,property_id,listing_id,person_key,stage,occurred_at,source,source_record_id,originating_contact_source_record_id,first_response_seconds
         FROM lead_events WHERE source='crm' ORDER BY occurred_at`,
      ),
      this.db.query(
        `SELECT id,deal_id,property_id,listing_id,person_key,lead_source_record_id,
          revenue_kopecks,margin_kopecks,occurred_at,source,source_record_id
         FROM deal_financial_outcomes ORDER BY occurred_at`,
      ),
      this.db.query(
        `SELECT property_id,id FROM listings
         WHERE platform='avito' AND state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING')
         ORDER BY property_id,id`,
      ),
      this.db.query(`SELECT complete_through FROM crm_lead_sync_state WHERE source_key='crm' LIMIT 1`),
      this.db.query(`SELECT complete_through FROM crm_financial_sync_state WHERE source_key='crm' LIMIT 1`),
    ]);

    const windows: PlatformMetricWindow[] = windowRows.rows.map((r) => ({
      id: String(r.id),
      listingId: String(r.listing_id),
      from: iso(r.window_from),
      to: iso(r.window_to),
      ...(r.impressions == null ? {} : { impressions: Number(r.impressions) }),
      ...(r.views == null ? {} : { views: Number(r.views) }),
      ...(r.contacts == null ? {} : { contacts: Number(r.contacts) }),
      ...(r.qualified_leads == null ? {} : { qualifiedLeads: Number(r.qualified_leads) }),
      ...(r.spend_kopecks == null ? {} : { spendKopecks: Number(r.spend_kopecks) }),
      source: r.source as PlatformMetricWindow["source"],
      capturedAt: iso(r.captured_at),
    }));

    const leads: LeadEvent[] = leadRows.rows.map((r) => ({
      id: String(r.id),
      ...(r.property_id == null ? {} : { propertyId: String(r.property_id) }),
      ...(r.listing_id == null ? {} : { listingId: String(r.listing_id) }),
      personKey: String(r.person_key),
      stage: r.stage as LeadEvent["stage"],
      occurredAt: iso(r.occurred_at),
      source: "crm",
      ...(r.source_record_id == null ? {} : { sourceRecordId: String(r.source_record_id) }),
      ...(r.originating_contact_source_record_id == null ? {} : { originatingContactSourceRecordId: String(r.originating_contact_source_record_id) }),
      ...(r.first_response_seconds == null ? {} : { firstResponseSeconds: Number(r.first_response_seconds) }),
    }));

    const dealFinancialOutcomes: DealFinancialOutcome[] = outcomeRows.rows.map((r) => ({
      id: String(r.id),
      dealId: String(r.deal_id),
      ...(r.property_id == null ? {} : { propertyId: String(r.property_id) }),
      ...(r.listing_id == null ? {} : { listingId: String(r.listing_id) }),
      personKey: String(r.person_key),
      ...(r.lead_source_record_id == null ? {} : { leadSourceRecordId: String(r.lead_source_record_id) }),
      ...(r.revenue_kopecks == null ? {} : { revenueKopecks: Number(r.revenue_kopecks) }),
      marginKopecks: Number(r.margin_kopecks),
      occurredAt: iso(r.occurred_at),
      source: r.source as DealFinancialOutcome["source"],
      sourceRecordId: String(r.source_record_id),
    }));

    const activeListingIdsByProperty = new Map<UUID, UUID[]>();
    for (const row of activeRows.rows) {
      const propertyId = String(row.property_id);
      const ids = activeListingIdsByProperty.get(propertyId) ?? [];
      ids.push(String(row.id));
      activeListingIdsByProperty.set(propertyId, ids);
    }

    return buildEconomicSnapshot({
      listingIds,
      windows,
      leads,
      dealFinancialOutcomes,
      activeListingIdsByProperty,
      ...(leadWatermarkRows.rows[0]?.complete_through == null ? {} : { crmLeadsCompleteThrough: iso(leadWatermarkRows.rows[0].complete_through) }),
      ...(financialWatermarkRows.rows[0]?.complete_through == null ? {} : { crmFinancialsCompleteThrough: iso(financialWatermarkRows.rows[0].complete_through) }),
      now,
    });
  }
}
