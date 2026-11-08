import type { Pool, PoolClient } from "pg";
import type { CrmIngestionStore } from "../../application/ingestion/crm-ingestion.js";
import type { DealFinancialOutcome, LeadEvent } from "../../domain/model.js";

interface OriginatingLeadRow {
  person_key: string;
  listing_id: string | null;
  property_id: string | null;
  occurred_at: Date | string;
  stage: string;
}

interface OriginatingContactRow {
  person_key: string;
  listing_id: string | null;
  property_id: string | null;
  occurred_at: Date | string;
  stage: string;
}

function validateOriginatingContact(event: LeadEvent, contact: OriginatingContactRow | undefined): void {
  if (!contact) throw new Error("CRM pipeline originatingContactSourceRecordId does not reference an imported CRM lead");
  if (contact.stage !== "CONTACT") throw new Error("CRM pipeline originatingContactSourceRecordId must reference a CRM CONTACT event");
  if (contact.person_key !== event.personKey) throw new Error("CRM pipeline originating CONTACT personKey does not match");
  if (contact.listing_id && event.listingId && contact.listing_id !== event.listingId) {
    throw new Error("CRM pipeline listingId does not match its originating CONTACT");
  }
  if (contact.property_id && event.propertyId && contact.property_id !== event.propertyId) {
    throw new Error("CRM pipeline propertyId does not match its originating CONTACT");
  }
  if (Date.parse(new Date(contact.occurred_at).toISOString()) > Date.parse(event.occurredAt)) {
    throw new Error("CRM pipeline event occurredAt precedes its originating CONTACT");
  }
}

function validateOriginatingLead(deal: DealFinancialOutcome, lead: OriginatingLeadRow | undefined): void {
  if (!lead) throw new Error("CRM deal leadSourceRecordId does not reference an imported CRM lead");
  if (lead.stage !== "CONTACT") throw new Error("CRM deal leadSourceRecordId must reference a CRM CONTACT event");
  if (lead.person_key !== deal.personKey) throw new Error("CRM deal originating lead personKey does not match");
  if (lead.listing_id && deal.listingId && lead.listing_id !== deal.listingId) {
    throw new Error("CRM deal listingId does not match its originating lead");
  }
  if (lead.property_id && deal.propertyId && lead.property_id !== deal.propertyId) {
    throw new Error("CRM deal propertyId does not match its originating lead");
  }
  if (Date.parse(new Date(lead.occurred_at).toISOString()) > Date.parse(deal.occurredAt)) {
    throw new Error("CRM deal occurredAt precedes its originating lead");
  }
}

export class PostgresCrmIngestionStore implements CrmIngestionStore {
  constructor(private readonly pool: Pick<Pool, "connect">) {}

  async saveBatch(input: {leads:readonly LeadEvent[];deals:readonly DealFinancialOutcome[];financialsCompleteThrough?:string;leadsCompleteThrough?:string}): Promise<void> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query("BEGIN");
      // CONTACT rows are inserted first so later stage events in the same batch can
      // validate their exact source link without relying on personKey matching.
      const orderedLeads = [...input.leads].sort((a,b) =>
        Number(b.stage === "CONTACT") - Number(a.stage === "CONTACT"));
      for (const lead of orderedLeads) {
        if (!lead.sourceRecordId) throw new Error("CRM lead sourceRecordId is required for idempotent persistence");
        if (lead.originatingContactSourceRecordId) {
          const contact = await client.query<OriginatingContactRow>(
            `SELECT person_key,listing_id,property_id,occurred_at,stage
             FROM lead_events WHERE source='crm' AND source_record_id=$1 FOR SHARE`,
            [lead.originatingContactSourceRecordId],
          );
          validateOriginatingContact(lead, contact.rows[0]);
        }
        const result = await client.query(
          `INSERT INTO lead_events(id,property_id,listing_id,person_key,stage,occurred_at,source,first_response_seconds,source_record_id,originating_contact_source_record_id)
           VALUES($1,$2,$3,$4,$5,$6,'crm',$7,$8,$9)
           ON CONFLICT (source,source_record_id) WHERE source_record_id IS NOT NULL
           DO UPDATE SET property_id=EXCLUDED.property_id,listing_id=EXCLUDED.listing_id,
             person_key=EXCLUDED.person_key,stage=EXCLUDED.stage,occurred_at=EXCLUDED.occurred_at,
             first_response_seconds=EXCLUDED.first_response_seconds,
             originating_contact_source_record_id=COALESCE(lead_events.originating_contact_source_record_id,EXCLUDED.originating_contact_source_record_id)
           WHERE lead_events.person_key=EXCLUDED.person_key
             AND lead_events.stage=EXCLUDED.stage
             AND lead_events.occurred_at=EXCLUDED.occurred_at
             AND lead_events.listing_id IS NOT DISTINCT FROM EXCLUDED.listing_id
             AND lead_events.property_id IS NOT DISTINCT FROM EXCLUDED.property_id
             AND (EXCLUDED.originating_contact_source_record_id IS NULL
               OR lead_events.originating_contact_source_record_id IS NULL
               OR lead_events.originating_contact_source_record_id IS NOT DISTINCT FROM EXCLUDED.originating_contact_source_record_id)
           RETURNING id`,
          [lead.id,lead.propertyId??null,lead.listingId??null,lead.personKey,lead.stage,lead.occurredAt,
            lead.firstResponseSeconds??null,lead.sourceRecordId,lead.originatingContactSourceRecordId??null],
        );
        if (result.rowCount === 0) {
          throw new Error("CRM lead sourceRecordId conflicts with an existing event identity; corrections require an explicit source-side reconciliation");
        }
      }
      for (const deal of input.deals) {
        if (deal.leadSourceRecordId) {
          const result = await client.query<OriginatingLeadRow>(
            `SELECT person_key, listing_id, property_id, occurred_at, stage
             FROM lead_events
             WHERE source='crm' AND source_record_id=$1
             FOR SHARE`,
            [deal.leadSourceRecordId],
          );
          validateOriginatingLead(deal, result.rows[0]);
        }
        const result = await client.query(
          `INSERT INTO deal_financial_outcomes(id,deal_id,property_id,listing_id,person_key,lead_source_record_id,revenue_kopecks,margin_kopecks,occurred_at,source,source_record_id)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'crm',$10)
           ON CONFLICT (source,source_record_id)
           DO UPDATE SET deal_id=EXCLUDED.deal_id,property_id=EXCLUDED.property_id,listing_id=EXCLUDED.listing_id,
             person_key=EXCLUDED.person_key,lead_source_record_id=EXCLUDED.lead_source_record_id,revenue_kopecks=EXCLUDED.revenue_kopecks,
             margin_kopecks=EXCLUDED.margin_kopecks
           WHERE deal_financial_outcomes.deal_id=EXCLUDED.deal_id
             AND deal_financial_outcomes.person_key=EXCLUDED.person_key
             AND deal_financial_outcomes.occurred_at=EXCLUDED.occurred_at
             AND deal_financial_outcomes.listing_id IS NOT DISTINCT FROM EXCLUDED.listing_id
             AND deal_financial_outcomes.property_id IS NOT DISTINCT FROM EXCLUDED.property_id
             AND deal_financial_outcomes.lead_source_record_id IS NOT DISTINCT FROM EXCLUDED.lead_source_record_id
           RETURNING id`,
          [deal.id,deal.dealId,deal.propertyId??null,deal.listingId??null,deal.personKey,
            deal.leadSourceRecordId??null,deal.revenueKopecks??null,deal.marginKopecks,deal.occurredAt,deal.sourceRecordId],
        );
        if (result.rowCount === 0) {
          throw new Error("CRM financial sourceRecordId conflicts with an existing deal identity; corrections require explicit source-side reconciliation");
        }
      }
      if (input.leadsCompleteThrough !== undefined) {
        await client.query(
          `INSERT INTO crm_lead_sync_state(source_key,complete_through)
           VALUES('crm',$1)
           ON CONFLICT (source_key) DO UPDATE
             SET complete_through=GREATEST(crm_lead_sync_state.complete_through,EXCLUDED.complete_through),
                 updated_at=now()`,
          [input.leadsCompleteThrough],
        );
      }
      if (input.financialsCompleteThrough !== undefined) {
        await client.query(
          `INSERT INTO crm_financial_sync_state(source_key,complete_through)
           VALUES('crm',$1)
           ON CONFLICT (source_key) DO UPDATE
             SET complete_through=GREATEST(crm_financial_sync_state.complete_through,EXCLUDED.complete_through),
                 updated_at=now()`,
          [input.financialsCompleteThrough],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}
