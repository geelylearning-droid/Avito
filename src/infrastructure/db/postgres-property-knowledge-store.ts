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
      `WITH property_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(hashtextextended('pkp:' || $1::text, 0))
       )
       INSERT INTO property_facts
         (property_id, scope, field_key, value, normalized_value, status, confidence, valid_until)
       SELECT $1::uuid, $2, $3, $4::jsonb, $5, 'pending_review', $6, $7::timestamptz
       FROM property_lock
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
      `WITH target AS MATERIALIZED (
         SELECT property_id FROM property_facts WHERE id=$1::uuid
       ), property_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(hashtextextended('pkp:' || property_id::text, 0))
         FROM target
       )
       INSERT INTO property_fact_evidence
         (fact_id, source_id, source_record_id, source_url, excerpt, observed_at, evidence_role)
       SELECT $1::uuid, $2::uuid, $3::uuid, $4, $5, $6::timestamptz, $7
       FROM property_lock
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
      `WITH property_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(hashtextextended('pkp:' || $1::text, 0))
       ), fact AS (
         INSERT INTO property_facts
           (property_id, scope, field_key, origin_key, value, normalized_value, status)
         SELECT $1::uuid, $2, $3, $4, to_jsonb($5::text), $5, 'pending_review'
         FROM property_lock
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

  async reviewFact(input: {
    factId: string;
    reviewerId: string;
    reviewerUserId: string;
    decision: "confirm" | "reject";
    note: string;
  }): Promise<{ factId: string; status: "confirmed" | "rejected" | "conflict" }> {
    const reviewerId = requiredText(input.reviewerId, "reviewerId", 160);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.reviewerUserId)) {
      throw new Error("reviewerUserId must be an authenticated employee UUID.");
    }
    const note = requiredText(input.note, "note", 2000);
    const result = await this.db.query(`WITH reviewer AS MATERIALIZED (
      SELECT id,role FROM content_studio_users
      WHERE id=$5::uuid AND is_active=true AND role IN ('admin','reviewer')
      FOR SHARE
    ), grant_lock AS MATERIALIZED (
      SELECT g.user_id
      FROM content_studio_property_grants g
      JOIN reviewer r ON r.role='reviewer' AND g.user_id=r.id
      JOIN property_facts f ON f.property_id=g.property_id AND f.id=$1::uuid
      FOR SHARE OF g
    ), authorized AS MATERIALIZED (
      SELECT id FROM reviewer WHERE role='admin'
      UNION ALL
      SELECT user_id FROM grant_lock
    ), property_lock AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended('pkp:' || f.property_id::text, 0))
      FROM property_facts f CROSS JOIN authorized
      WHERE f.id=$1::uuid
    ), target AS MATERIALIZED (
      SELECT f.id, f.property_id, f.scope, f.field_key, f.normalized_value
      FROM property_facts f CROSS JOIN property_lock
      WHERE f.id = $1::uuid FOR UPDATE OF f
    ), competing AS MATERIALIZED (
      SELECT EXISTS (
        SELECT 1 FROM property_facts other JOIN target t
          ON other.property_id=t.property_id AND other.scope=t.scope AND other.field_key=t.field_key
        WHERE other.id<>t.id AND other.normalized_value<>t.normalized_value
          AND other.status IN ('confirmed','pending_review','conflict','stale')
      ) AS has_conflict
    ), evidence AS MATERIALIZED (
      SELECT EXISTS (SELECT 1 FROM property_fact_evidence e JOIN target t ON e.fact_id=t.id) AS has_evidence
    ), updated AS (
      UPDATE property_facts f
      SET status=CASE WHEN $3='reject' THEN 'rejected' WHEN competing.has_conflict THEN 'conflict' ELSE 'confirmed' END,
          verified_at=CASE WHEN $3='confirm' AND NOT competing.has_conflict THEN now() ELSE NULL END,
          review_note=$4, updated_at=now()
      FROM target, competing, evidence
      WHERE f.id=target.id AND f.status IN ('pending_review','conflict','stale','confirmed')
        AND ($3='reject' OR evidence.has_evidence)
      RETURNING f.id,f.status,f.property_id,f.scope,f.field_key
    ), sibling_conflicts AS (
      UPDATE property_facts sibling SET status='conflict',verified_at=NULL,updated_at=now()
      FROM updated WHERE updated.status='conflict'
        AND sibling.property_id=updated.property_id AND sibling.scope=updated.scope
        AND sibling.field_key=updated.field_key AND sibling.id<>updated.id
        AND sibling.status IN ('confirmed','pending_review','conflict','stale')
      RETURNING sibling.id
    ), audit AS (
      INSERT INTO property_fact_reviews(fact_id,reviewer_id,reviewer_user_id,decision,resulting_status,review_note)
      SELECT id,$2,$5::uuid,$3,status,$4 FROM updated RETURNING fact_id
    )
    SELECT updated.id,updated.status FROM updated JOIN audit ON audit.fact_id=updated.id`,
    [input.factId,reviewerId,input.decision,note,input.reviewerUserId]);
    if (!result.rows[0]) throw new Error("Fact was not reviewable: it may not exist, may already be rejected, or may have no evidence.");
    return {factId:String(result.rows[0].id),status:result.rows[0].status as "confirmed" | "rejected" | "conflict"};
  }
  async getFactPropertyId(factId: string): Promise<string | undefined> {
    const result = await this.db.query(
      "SELECT property_id::text FROM property_facts WHERE id=$1::uuid",
      [factId],
    );
    return result.rows[0] ? String(result.rows[0].property_id) : undefined;
  }

  async listFactsWithEvidence(propertyId: string): Promise<Array<{
    id: string;
    scope: PropertyFactScope;
    fieldKey: string;
    value: unknown;
    normalizedValue: string;
    status: PropertyFactStatus;
    validUntil?: string;
    verifiedAt?: string;
    evidence: Array<{
      id: string;
      sourceId?: string;
      sourceRecordId?: string;
      sourceUrl?: string;
      sourceName?: string;
      excerpt?: string;
      observedAt: string;
      evidenceRole: "supports" | "contradicts" | "context";
    }>;
  }>> {
    const result = await this.db.query(
      `SELECT f.id, f.scope, f.field_key, f.value, f.normalized_value, f.status,
              f.valid_until, f.verified_at,
              e.id AS evidence_id, e.source_id, e.source_record_id, e.source_url,
              e.excerpt, e.observed_at, e.evidence_role, s.display_name AS source_name
       FROM property_facts f
       LEFT JOIN property_fact_evidence e ON e.fact_id=f.id
       LEFT JOIN knowledge_sources s ON s.id=e.source_id
       WHERE f.property_id=$1::uuid
       ORDER BY f.scope, f.field_key, f.created_at DESC, e.observed_at DESC`,
      [propertyId],
    );
    const facts = new Map<string, {
      id: string; scope: PropertyFactScope; fieldKey: string; value: unknown;
      normalizedValue: string; status: PropertyFactStatus; validUntil?: string;
      verifiedAt?: string; evidence: Array<{
        id: string; sourceId?: string; sourceRecordId?: string; sourceUrl?: string;
        sourceName?: string; excerpt?: string; observedAt: string;
        evidenceRole: "supports" | "contradicts" | "context";
      }>;
    }>();
    for (const row of result.rows) {
      const id = String(row.id);
      let fact = facts.get(id);
      if (!fact) {
        fact = {
          id, scope: row.scope as PropertyFactScope, fieldKey: String(row.field_key),
          value: row.value, normalizedValue: String(row.normalized_value),
          status: row.status as PropertyFactStatus,
          ...(row.valid_until == null ? {} : { validUntil: new Date(row.valid_until).toISOString() }),
          ...(row.verified_at == null ? {} : { verifiedAt: new Date(row.verified_at).toISOString() }),
          evidence: [],
        };
        facts.set(id, fact);
      }
      if (row.evidence_id) {
        fact.evidence.push({
          id: String(row.evidence_id),
          ...(row.source_id == null ? {} : { sourceId: String(row.source_id) }),
          ...(row.source_record_id == null ? {} : { sourceRecordId: String(row.source_record_id) }),
          ...(row.source_url == null ? {} : { sourceUrl: String(row.source_url) }),
          ...(row.source_name == null ? {} : { sourceName: String(row.source_name) }),
          ...(row.excerpt == null ? {} : { excerpt: String(row.excerpt) }),
          observedAt: new Date(row.observed_at).toISOString(),
          evidenceRole: row.evidence_role as "supports" | "contradicts" | "context",
        });
      }
    }
    return [...facts.values()];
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
