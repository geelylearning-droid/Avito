import type {
  PropertyFactScope,
  PropertyFactStatus,
  PropertyFactRecord,
} from "../../domain/property-knowledge.js";

export interface PropertyKnowledgeDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>;
}

export interface RegisterKnowledgeSourceInput {
  sourceKey: string;
  displayName: string;
  sourceType: "official" | "developer" | "government" | "marketplace" | "operator" | "other";
  accessMode: "public" | "authorized" | "manual" | "derived";
  baseUrl?: string;
  termsUrl?: string;
  trustLevel?: number;
  metadata?: Record<string, unknown>;
}

export interface CreatePropertyFactInput {
  propertyId: string;
  scope: PropertyFactScope;
  fieldKey: string;
  value: unknown;
  normalizedValue: string;
  confidence?: number;
  validUntil?: string;
}

export interface AddPropertyFactEvidenceInput {
  factId: string;
  sourceId?: string;
  sourceRecordId?: string;
  sourceUrl?: string;
  excerpt?: string;
  observedAt: string;
  evidenceRole?: "supports" | "contradicts" | "context";
}

function requiredText(value: string, field: string, maxLength = 500): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`${field} must contain between 1 and ${maxLength} characters.`);
  }
  return normalized;
}

function serializeJson(value: unknown, field: string): string {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new Error(field + " must be JSON-serializable.");
  return serialized;
}

function mapFact(row: any): PropertyFactRecord {
  return {
    id: String(row.id),
    propertyId: String(row.property_id),
    scope: row.scope as PropertyFactScope,
    fieldKey: String(row.field_key),
    value: row.value,
    normalizedValue: String(row.normalized_value),
    status: row.status as PropertyFactStatus,
    ...(row.confidence == null ? {} : { confidence: Number(row.confidence) }),
    ...(row.valid_until == null ? {} : { validUntil: new Date(row.valid_until).toISOString() }),
    ...(row.verified_at == null ? {} : { verifiedAt: new Date(row.verified_at).toISOString() }),
  };
}

/**
 * Persistence adapter for PKP. It deliberately creates facts as pending_review;
 * only a separate human review workflow may confirm them.
 */
export class PostgresPropertyKnowledgeStore {
  constructor(private readonly db: PropertyKnowledgeDb) {}

  async ensureProfile(propertyId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO property_knowledge_profiles(property_id)
       SELECT id FROM properties WHERE id = $1::uuid
       ON CONFLICT (property_id) DO NOTHING`,
      [propertyId],
    );
    const result = await this.db.query(
      "SELECT property_id FROM property_knowledge_profiles WHERE property_id = $1::uuid",
      [propertyId],
    );
    if (!result.rows[0]) throw new Error("Property does not exist; PKP profile was not created.");
  }

  async registerSource(input: RegisterKnowledgeSourceInput): Promise<string> {
    const sourceKey = requiredText(input.sourceKey, "sourceKey", 160);
    const displayName = requiredText(input.displayName, "displayName", 200);
    if (input.trustLevel !== undefined && (!Number.isInteger(input.trustLevel) || input.trustLevel < 1 || input.trustLevel > 5)) {
      throw new Error("trustLevel must be an integer from 1 to 5.");
    }
    const result = await this.db.query(
      `INSERT INTO knowledge_sources
        (source_key, display_name, source_type, access_mode, trust_level, base_url, terms_url, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (source_key) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         source_type = EXCLUDED.source_type,
         access_mode = EXCLUDED.access_mode,
         trust_level = EXCLUDED.trust_level,
         base_url = EXCLUDED.base_url,
         terms_url = EXCLUDED.terms_url,
         metadata = EXCLUDED.metadata,
         access_review_status = 'pending',
         reviewed_at = NULL,
         updated_at = now()
       RETURNING id, access_review_status`,
      [
        sourceKey,
        displayName,
        input.sourceType,
        input.accessMode,
        input.trustLevel ?? null,
        input.baseUrl?.trim() || null,
        input.termsUrl?.trim() || null,
        serializeJson(input.metadata ?? {}, "metadata"),
      ],
    );
    return String(result.rows[0].id);
  }

  async createFact(input: CreatePropertyFactInput): Promise<string> {
    const fieldKey = requiredText(input.fieldKey, "fieldKey", 120);
    const normalizedValue = requiredText(input.normalizedValue, "normalizedValue", 2000);
    if (input.confidence !== undefined && (!Number.isFinite(input.confidence) || input.confidence < 0 || input.confidence > 1)) {
      throw new Error("confidence must be between 0 and 1.");
    }
    const result = await this.db.query(
      `INSERT INTO property_facts
        (property_id, scope, field_key, value, normalized_value, status, confidence, valid_until)
       VALUES ($1::uuid, $2, $3, $4::jsonb, $5, 'pending_review', $6, $7::timestamptz)
       RETURNING id`,
      [
        input.propertyId,
        input.scope,
        fieldKey,
        serializeJson(input.value, "value"),
        normalizedValue,
        input.confidence ?? null,
        input.validUntil ?? null,
      ],
    );
    return String(result.rows[0].id);
  }

  async addEvidence(input: AddPropertyFactEvidenceInput): Promise<string> {
    if (!input.sourceId && !input.sourceRecordId && !input.sourceUrl) {
      throw new Error("Evidence must reference a registered source, source record or URL.");
    }
    const result = await this.db.query(
      `INSERT INTO property_fact_evidence
        (fact_id, source_id, source_record_id, source_url, excerpt, observed_at, evidence_role)
       VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::timestamptz, $7)
       RETURNING id`,
      [
        input.factId,
        input.sourceId ?? null,
        input.sourceRecordId ?? null,
        input.sourceUrl?.trim() || null,
        input.excerpt?.trim() || null,
        input.observedAt,
        input.evidenceRole ?? "supports",
      ],
    );
    return String(result.rows[0].id);
  }

  async upsertReviewedPassportFact(input: {
    propertyId: string;
    passportId: string;
    scope: PropertyFactScope;
    fieldKey: string;
    value: string;
    observedAt: string;
  }): Promise<string> {
    const fieldKey = requiredText(input.fieldKey, "fieldKey", 120);
    const value = requiredText(input.value, "value", 2000);
    const originKey = ["passport", input.propertyId, input.passportId, fieldKey, value].join(":");
    const sourceUrl = "passport-document:" + input.propertyId + ":" + input.passportId + "#field=" + encodeURIComponent(fieldKey) + "&value=" + encodeURIComponent(value);
    const result = await this.db.query(
      `WITH fact AS (
         INSERT INTO property_facts
           (property_id, scope, field_key, origin_key, value, normalized_value, status)
         VALUES ($1::uuid, $2, $3, $4, to_jsonb($5::text), $5, 'pending_review')
         ON CONFLICT (origin_key) DO UPDATE SET updated_at = property_facts.updated_at
         RETURNING id
       ), evidence AS (
         INSERT INTO property_fact_evidence
           (fact_id, source_url, excerpt, observed_at, evidence_role)
         SELECT id, $6, $7, $8::timestamptz, 'supports' FROM fact
         ON CONFLICT (source_url) WHERE source_url LIKE 'passport-document:%' DO NOTHING
       )
       SELECT id FROM fact`,
      [
        input.propertyId,
        input.scope,
        fieldKey,
        originKey,
        value,
        sourceUrl,
        "Employee-reviewed passport field " + fieldKey + ": " + value,
        input.observedAt,
      ],
    );
    return String(result.rows[0].id);
  }

  async listFacts(propertyId: string): Promise<PropertyFactRecord[]> {
    const result = await this.db.query(
      `SELECT id, property_id, scope, field_key, value, normalized_value,
              status, confidence, valid_until, verified_at
       FROM property_facts
       WHERE property_id = $1::uuid
       ORDER BY scope, field_key, created_at DESC`,
      [propertyId],
    );
    return result.rows.map(mapFact);
  }
}
