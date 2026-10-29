import type { VerifiedPropertyFact } from "../../application/content/content-engine.js";
import type { LeadEvent, SourceKind } from "../../domain/model.js";
import type { AgentEvidenceProvider } from "../../application/agent/agent-evidence-provider.js";

export class PostgresAgentEvidenceProvider implements AgentEvidenceProvider {
  constructor(private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }) {}

  async loadLeads(listingIds: readonly string[], from: string, to: string): Promise<readonly LeadEvent[]> {
    if (!listingIds.length) return [];
    const r = await this.db.query(
      "SELECT * FROM lead_events WHERE listing_id = ANY($1) AND occurred_at >= $2 AND occurred_at <= $3 ORDER BY occurred_at",
      [listingIds, from, to],
    );
    return r.rows.map((x) => ({
      id:x.id, ...(x.property_id ? { propertyId:x.property_id } : {}), ...(x.listing_id ? { listingId:x.listing_id } : {}),
      personKey:x.person_key, stage:x.stage, occurredAt:new Date(x.occurred_at).toISOString(), source:x.source,
      ...(x.first_response_seconds == null ? {} : { firstResponseSeconds:Number(x.first_response_seconds) }),
    }));
  }

  async loadFacts(propertyId: string): Promise<readonly VerifiedPropertyFact[]> {
    const r = await this.db.query(
      "SELECT source,source_record_id,observed_at,verified_at,confidence,payload FROM source_records WHERE entity_type='property_fact' AND entity_id=$1 AND verified_at IS NOT NULL ORDER BY observed_at DESC",
      [propertyId],
    );
    const seen = new Set<string>();
    const facts: VerifiedPropertyFact[] = [];
    for (const x of r.rows) {
      const key = x.payload?.key;
      const value = x.payload?.value;
      const source = x.source as string;
      const validSources: SourceKind[] = ["property_system", "crm", "avito", "operator", "derived", "ai"];
      if (!validSources.includes(source as SourceKind) || source === "ai") continue;
      if (typeof key !== "string" || (typeof value !== "string" && typeof value !== "number") || seen.has(key)) continue;
      seen.add(key);
      facts.push({ key, value, provenance: {
        source:source as SourceKind, ...(x.source_record_id ? { sourceRecordId:x.source_record_id } : {}),
        observedAt:new Date(x.observed_at).toISOString(), verifiedAt:new Date(x.verified_at).toISOString(),
        ...(x.confidence == null ? {} : { confidence:Number(x.confidence) }),
      }});
    }
    return facts;
  }
}
