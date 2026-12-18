import { BulkPreparationLeaseLostError } from "../../application/bulk-publication/preparation-contract.js";
import type { BulkPreparationPersistenceContext } from "../../application/bulk-publication/preparation-contract.js";
import { createHash, randomUUID } from "node:crypto";
import type { ContentVersion, Property } from "../../domain/model.js";
import type { ReviewedDraftResponse } from "../../application/content/reviewed-draft-service.js";
import type { VerifiedPropertyFact } from "../../application/content/content-engine.js";
import { requireReviewedPassportDocument } from "../../application/content/passport-review.js";
import { verifyDraftClaims } from "../../application/content/fact-verification.js";

interface QueryResult { rows: Record<string, unknown>[]; rowCount?: number | null }
function canonicalJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") {
    const encoded = JSON.stringify(value);
    if (encoded === undefined) throw new Error("Idempotency payload contains a non-JSON value.");
    return encoded;
  }
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  const record = value as Record<string, unknown>;
  return "{" + Object.keys(record).filter(key => record[key] !== undefined).sort()
    .map(key => JSON.stringify(key) + ":" + canonicalJson(record[key])).join(",") + "}";
}

function canonicalPayloadSha256(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value), "utf8").digest("hex");
}

function stringArray(value: unknown): string[] | undefined {
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed) as unknown; } catch { return undefined; }
  }
  if (!Array.isArray(parsed) || !parsed.every(item => typeof item === "string")) return undefined;
  return parsed as string[];
}

function payloadVersionIds(value: unknown): string[] | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const variants = (value as Record<string, unknown>).variants;
  if (!Array.isArray(variants)) return undefined;
  const ids = variants.map(variant =>
    variant && typeof variant === "object" && !Array.isArray(variant)
      ? (variant as Record<string, unknown>).id
      : undefined,
  );
  if (!ids.every(id => typeof id === "string")) return undefined;
  return ids as string[];
}

function authorizationDenied(message: string): Error {
  const error = new Error(message);
  error.name = "BulkPreparationAuthorizationError";
  return error;
}

interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<QueryResult>; release(): void }>;
}

export class PostgresContentStudioStore {
  constructor(private readonly db: DbClient) {}

  async saveDraft(
    property: Property,
    versions: readonly ContentVersion[],
    context: { city?: string; district?: string; searchIntent?: string } = {},
    audit?: {
      generatedByUserId: string;
      passportId?: string;
      model: string;
      inputSha256: string;
      generatedVersionIds: readonly string[];
      idempotencyKey?: string;
      resultPayload?: ReviewedDraftResponse;
      reviewedPassportFields?: Record<string, unknown>;
      verifiedFacts?: readonly VerifiedPropertyFact[];
      strictExistingProperty?: boolean;
      bulkPreparation?: BulkPreparationPersistenceContext;
    },
  ): Promise<boolean> {
    if (versions.some(version => version.propertyId !== property.id) ||
        new Set(versions.map(version => version.id)).size !== versions.length) {
      throw new Error("Generated versions must have unique IDs and belong to the exact target property.");
    }
    if (audit && (!/^[0-9a-f]{64}$/.test(audit.inputSha256) ||
        audit.generatedVersionIds.length !== versions.length ||
        audit.generatedVersionIds.some((id, index) => id !== versions[index]?.id))) {
      throw new Error("Content generation audit must match the saved version set and input hash.");
    }
    if (audit?.idempotencyKey) {
      if (!audit.passportId || !audit.resultPayload ||
          audit.resultPayload.propertyId !== property.id ||
          JSON.stringify(payloadVersionIds(audit.resultPayload)) !== JSON.stringify([...audit.generatedVersionIds])) {
        throw new Error("Idempotent content generation requires an exact property, passport and ordered result version set.");
      }
    }
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      if (audit?.bulkPreparation && (
          audit.bulkPreparation.userId !== audit.generatedByUserId ||
          audit.bulkPreparation.itemId.length === 0 || !audit.passportId || !audit.idempotencyKey || !audit.resultPayload ||
          audit.idempotencyKey !== "bulk-preparation:" + audit.bulkPreparation.batchId + ":" + audit.bulkPreparation.itemId
      )) {
        throw authorizationDenied("Bulk preparation persistence context does not match the generation actor, item or idempotency contract.");
      }
      // Canonical lock order: employee → grant → property → passport → batch → item → PKP/source locks.
      if (audit?.strictExistingProperty || audit?.idempotencyKey) {
        await this.requireAuthorizedBulkPersistence(client, property.id, audit);
      }
      if (audit?.bulkPreparation) {
        await this.requireBulkPreparationLease(client, audit.bulkPreparation, property.id, audit.passportId!);
      }
      if (audit?.strictExistingProperty || audit?.idempotencyKey) {
        await this.requireVerifiedBulkFacts(client, property.id, audit.verifiedFacts ?? []);
      }
      if (audit?.idempotencyKey) {
        if (audit.idempotencyKey.trim().length < 8 || audit.idempotencyKey.length > 200 || !audit.resultPayload) {
          throw new Error("Idempotent content generation requires a valid key and result payload.");
        }
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [audit.idempotencyKey]);
        const expectedPayloadSha256 = canonicalPayloadSha256(audit.resultPayload);
        const existing = await client.query(
          `SELECT input_sha256,generated_by_user_id::text AS generated_by_user_id,
                  property_id::text AS property_id,passport_id::text AS passport_id,
                  generated_version_ids,result_payload,result_payload_sha256
           FROM content_generation_audit WHERE idempotency_key=$1 FOR UPDATE`,
          [audit.idempotencyKey],
        );
        if (existing.rows[0]) {
          const row = existing.rows[0];
          const storedVersionIds = stringArray(row.generated_version_ids);
          const storedPayloadVersionIds = payloadVersionIds(row.result_payload);
          const exact = String(row.input_sha256) === audit.inputSha256 &&
            String(row.generated_by_user_id) === audit.generatedByUserId &&
            String(row.property_id) === property.id &&
            String(row.passport_id) === audit.passportId &&
            JSON.stringify(storedVersionIds) === JSON.stringify([...audit.generatedVersionIds]) &&
            JSON.stringify(storedPayloadVersionIds) === JSON.stringify([...audit.generatedVersionIds]) &&
            String(row.result_payload_sha256 ?? "").trim() === expectedPayloadSha256 &&
            row.result_payload && typeof row.result_payload === "object" && !Array.isArray(row.result_payload) &&
            canonicalPayloadSha256(row.result_payload) === expectedPayloadSha256;
          if (!exact) {
            throw new Error("Content generation idempotency key conflicts with actor, property, passport, ordered versions or canonical result payload.");
          }
          await client.query("COMMIT");
          return true;
        }
      }
      if (!audit?.strictExistingProperty) {
        await client.query(
          `INSERT INTO properties(id,property_type,status,complex_name,address,rooms,area_m2,floor,floors_total,price_kopecks,source_payload,created_at,updated_at)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$12)
           ON CONFLICT(id) DO NOTHING`,
          [property.id,property.propertyType,property.status,property.complex ?? null,property.address ?? null,
           property.rooms ?? null,property.areaM2 ?? null,property.floor ?? null,property.floorsTotal ?? null,
           property.priceKopecks ?? null,JSON.stringify({kitchenAreaM2:property.kitchenAreaM2,features:property.features,
           advantages:property.advantages,disadvantages:property.disadvantages,transportFacts:property.transportFacts,
           infrastructureFacts:property.infrastructureFacts,targetAudiences:property.targetAudiences,provenance:property.provenance,city:context.city,district:context.district,searchIntent:context.searchIntent}),
           property.createdAt],
        );
      }
      for (const v of versions) {
        await client.query(
          `INSERT INTO content_versions(id,property_id,listing_id,title,description,audience,selling_points,claims,generator,compliance_status,created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11)`,
          [v.id,v.propertyId,v.listingId ?? null,v.title,v.description,v.audience ?? null,
           JSON.stringify(v.sellingPoints),JSON.stringify(v.claims),JSON.stringify(v.generator ?? {}),
           v.complianceStatus,v.createdAt],
        );
      }
      if (audit) {
        if (audit.idempotencyKey) {
          await client.query(
            `INSERT INTO content_generation_audit
              (property_id, generated_by_user_id, passport_id, model, input_sha256, generated_version_ids,
               idempotency_key, result_payload, result_payload_sha256)
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::jsonb, $7, $8::jsonb, $9)
             ON CONFLICT (idempotency_key) DO NOTHING`,
            [property.id, audit.generatedByUserId, audit.passportId ?? null, audit.model,
             audit.inputSha256, JSON.stringify(audit.generatedVersionIds), audit.idempotencyKey,
             JSON.stringify(audit.resultPayload), canonicalPayloadSha256(audit.resultPayload)],
          );
          const persisted = await client.query(
            `SELECT input_sha256,generated_by_user_id::text AS generated_by_user_id,
                    property_id::text AS property_id,passport_id::text AS passport_id,
                    generated_version_ids,result_payload,result_payload_sha256
             FROM content_generation_audit WHERE idempotency_key=$1 FOR UPDATE`,
            [audit.idempotencyKey],
          );
          const row = persisted.rows[0];
          const payloadSha256 = canonicalPayloadSha256(audit.resultPayload);
          if (!row || String(row.input_sha256) !== audit.inputSha256 ||
              String(row.generated_by_user_id) !== audit.generatedByUserId ||
              String(row.property_id) !== property.id ||
              String(row.passport_id) !== audit.passportId ||
              JSON.stringify(stringArray(row.generated_version_ids)) !== JSON.stringify([...audit.generatedVersionIds]) ||
              JSON.stringify(payloadVersionIds(row.result_payload)) !== JSON.stringify([...audit.generatedVersionIds]) ||
              String(row.result_payload_sha256 ?? "").trim() !== payloadSha256 ||
              !row.result_payload || typeof row.result_payload !== "object" || Array.isArray(row.result_payload) ||
              canonicalPayloadSha256(row.result_payload) !== payloadSha256) {
            throw new Error("Idempotent content generation audit could not be reconciled to the complete canonical tuple.");
          }
        } else {
          await client.query(
            `INSERT INTO content_generation_audit
              (property_id, generated_by_user_id, passport_id, model, input_sha256, generated_version_ids)
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::jsonb)`,
            [property.id, audit.generatedByUserId, audit.passportId ?? null, audit.model,
             audit.inputSha256, JSON.stringify(audit.generatedVersionIds)],
          );
        }
      }
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async findIdempotentDraft(input: {
    idempotencyKey: string;
    inputSha256: string;
    generatedByUserId: string;
    propertyId: string;
    passportId: string;
    reviewedPassportFields: Record<string, unknown>;
    verifiedFacts: readonly VerifiedPropertyFact[];
  }): Promise<ReviewedDraftResponse | undefined> {
    const { idempotencyKey, inputSha256 } = input;
    if (idempotencyKey.trim().length < 8 || idempotencyKey.length > 200 ||
        !/^[0-9a-f]{64}$/.test(inputSha256) || !input.passportId) {
      throw new Error("Invalid content generation idempotency lookup.");
    }
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      await this.requireAuthorizedBulkPersistence(client, input.propertyId, {
        generatedByUserId: input.generatedByUserId,
        passportId: input.passportId,
        reviewedPassportFields: input.reviewedPassportFields,
        verifiedFacts: input.verifiedFacts,
        strictExistingProperty: true,
      });
      await this.requireVerifiedBulkFacts(client, input.propertyId, input.verifiedFacts);
      const result = await client.query(
        `SELECT input_sha256,result_payload,generated_by_user_id::text AS generated_by_user_id,
                property_id::text AS property_id,passport_id::text AS passport_id,
                generated_version_ids,result_payload_sha256
         FROM content_generation_audit WHERE idempotency_key=$1 FOR SHARE`,
        [idempotencyKey],
      );
      const row = result.rows[0];
      if (!row) {
        await client.query("COMMIT");
        return undefined;
      }
      if (String(row.input_sha256) !== inputSha256 ||
          String(row.generated_by_user_id) !== input.generatedByUserId ||
          String(row.property_id) !== input.propertyId ||
          String(row.passport_id) !== input.passportId) {
        throw new Error("Content generation idempotency key is not available for this employee and property.");
      }
      if (!row.result_payload || typeof row.result_payload !== "object" || Array.isArray(row.result_payload)) {
        throw new Error("Persisted idempotent generation result is missing or invalid.");
      }
      const storedVersionIds = stringArray(row.generated_version_ids);
      const storedPayloadVersionIds = payloadVersionIds(row.result_payload);
      const payloadSha256 = canonicalPayloadSha256(row.result_payload);
      if (!storedVersionIds || !storedPayloadVersionIds ||
          JSON.stringify(storedVersionIds) !== JSON.stringify(storedPayloadVersionIds) ||
          String(row.result_payload_sha256 ?? "").trim() !== payloadSha256) {
        throw new Error("Persisted idempotent generation result failed canonical payload/version integrity verification.");
      }
      await client.query("COMMIT");
      return row.result_payload as ReviewedDraftResponse;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  private async requireBulkPreparationLease(
    client: { query(sql: string, params?: unknown[]): Promise<QueryResult> },
    context: BulkPreparationPersistenceContext,
    propertyId: string,
    passportId: string,
  ): Promise<void> {
    const batch = await client.query(
      `SELECT id FROM bulk_publication_batches
       WHERE id=$1::uuid AND created_by_user_id=$2::uuid
         AND status='COMPLETED' AND mapping_status='COMPLETED'
         AND preparation_status='RUNNING'
         AND preparation_lease_token=$3::uuid
         AND preparation_lease_expires_at>clock_timestamp()
       FOR UPDATE`,
      [context.batchId,context.userId,context.batchLeaseToken],
    );
    if (!batch.rows.length) throw new BulkPreparationLeaseLostError();
    const item = await client.query(
      `SELECT id FROM bulk_publication_batch_items
       WHERE id=$1::uuid AND batch_id=$2::uuid
         AND preparation_status='PROCESSING'
         AND preparation_claim_token=$3::uuid
         AND preparation_lease_expires_at>clock_timestamp()
         AND preparation_property_id=$4::uuid
         AND preparation_passport_id=$5::uuid
       FOR UPDATE`,
      [context.itemId,context.batchId,context.itemClaimToken,propertyId,passportId],
    );
    if (!item.rows.length) throw new BulkPreparationLeaseLostError();
  }

  private async requireAuthorizedBulkPersistence(
    client: { query(sql: string, params?: unknown[]): Promise<QueryResult> },
    propertyId: string,
    audit: {
      generatedByUserId: string;
      passportId?: string;
      reviewedPassportFields?: Record<string, unknown>;
      verifiedFacts?: readonly VerifiedPropertyFact[];
      strictExistingProperty?: boolean;
    },
  ): Promise<void> {
    const user = await client.query(
      `SELECT id,role FROM content_studio_users
       WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
       FOR SHARE`,
      [audit.generatedByUserId],
    );
    if (!user.rows.length) throw authorizationDenied("Draft persistence authorization denied: employee is inactive or role is not permitted.");
    if (String(user.rows[0]!.role) === "reviewer") {
      const grant = await client.query(
        `SELECT user_id FROM content_studio_property_grants
         WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE`,
        [audit.generatedByUserId, propertyId],
      );
      if (!grant.rows.length) throw authorizationDenied("Bulk preparation authorization denied: current property grant is missing.");
    }
    const property = await client.query(
      "SELECT id FROM properties WHERE id=$1::uuid FOR KEY SHARE",
      [propertyId],
    );
    if (!property.rows.length) throw new Error("Bulk preparation requires an existing canonical property.");
    if (!audit.verifiedFacts) {
      throw new Error("Draft persistence requires the verified fact set used for generation.");
    }
    if (audit.passportId) {
      if (!audit.reviewedPassportFields) {
        throw new Error("Draft persistence requires the exact reviewed passport snapshot.");
      }
      const passport = await client.query(
        `SELECT id FROM passport_documents
         WHERE id=$1::uuid AND property_id=$2::uuid AND status='REVIEWED'
         FOR SHARE`,
        [audit.passportId, propertyId],
      );
      if (!passport.rows.length) throw new Error("Draft persistence passport is not reviewed for this property.");
      await requireReviewedPassportDocument(client, audit.passportId, propertyId, audit.reviewedPassportFields);
    }
  }

  private async requireVerifiedBulkFacts(
    client: { query(sql: string, params?: unknown[]): Promise<QueryResult> },
    propertyId: string,
    verifiedFacts: readonly VerifiedPropertyFact[],
  ): Promise<void> {
    // These locks follow the batch/item lease locks in the canonical order.
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", ["pkp:" + propertyId]);
    await client.query("LOCK TABLE knowledge_sources IN SHARE MODE");
    const checks = await verifyDraftClaims(client, propertyId, [...verifiedFacts]);
    if (checks.some(check => !check.eligible)) {
      throw new Error("Bulk preparation facts changed or are no longer verified.");
    }
  }

  async getObject(id: string): Promise<Record<string, unknown> | undefined> {
    const r = await this.db.query("SELECT * FROM properties WHERE id=$1",[id]);
    const x = r.rows[0];
    if (!x) return undefined;
    const payload = (x.source_payload ?? {}) as Record<string,unknown>;
    return {
      id:String(x.id),city:payload.city ?? "",district:payload.district ?? "",searchIntent:payload.searchIntent ?? "",complex:x.complex_name,address:x.address,rooms:x.rooms,area:x.area_m2,
      floor:x.floor,floorsTotal:x.floors_total,price:x.price_kopecks == null ? null : Number(x.price_kopecks)/100,
      kitchenArea:payload.kitchenAreaM2,features:Array.isArray(payload.features) ? payload.features.join("\n") : "",
      transport:Array.isArray(payload.transportFacts) ? payload.transportFacts.join("\n") : "",
      audience:Array.isArray(payload.targetAudiences) ? payload.targetAudiences[0] : "",
    };
  }

  async listObjects(): Promise<Array<{id:string;label:string;versionsCount:number;updatedAt:string}>> {
    const r = await this.db.query(
      `SELECT p.id,p.complex_name,p.address,p.rooms,p.area_m2,COUNT(cv.id)::int AS versions_count,
       MAX(cv.created_at) AS updated_at FROM properties p
       INNER JOIN content_versions cv ON cv.property_id=p.id
       GROUP BY p.id ORDER BY MAX(cv.created_at) DESC LIMIT 100`,
    );
    return r.rows.map(x => ({
      id:String(x.id),
      label:[x.complex_name,x.address,[x.rooms == null ? null : x.rooms+" комн.",x.area_m2 == null ? null : x.area_m2+" м²"].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Объект",
      versionsCount:Number(x.versions_count ?? 0),
      updatedAt:new Date(String(x.updated_at)).toISOString(),
    }));
  }

  async listVersions(propertyId: string): Promise<Array<ContentVersion & {angle?:string;selected:boolean}>> {
    const r = await this.db.query("SELECT * FROM content_versions WHERE property_id=$1 ORDER BY created_at DESC LIMIT 100",[propertyId]);
    return r.rows.map(x => {
      const generator = (x.generator ?? {}) as Record<string,unknown>;
      return {
        id:String(x.id),propertyId:String(x.property_id),...(x.listing_id ? {listingId:String(x.listing_id)} : {}),
        title:String(x.title),description:String(x.description),...(x.audience ? {audience:String(x.audience)} : {}),
        sellingPoints:Array.isArray(x.selling_points) ? x.selling_points as string[] : [],
        claims:Array.isArray(x.claims) ? x.claims as ContentVersion["claims"] : [],
        ...(Object.keys(generator).length ? {generator:generator as ContentVersion["generator"]} : {}),
        complianceStatus:String(x.compliance_status) as ContentVersion["complianceStatus"],
        createdAt:new Date(String(x.created_at)).toISOString(),
        ...(typeof generator.angle === "string" ? {angle:generator.angle} : {}),
        selected:x.is_selected === true,
      };
    });
  }

  async selectVersion(propertyId: string, versionId: string, actorUserId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const identity = await client.query(
        "SELECT property_id::text AS property_id FROM content_versions WHERE id=$1 AND property_id=$2",
        [versionId,propertyId],
      );
      if (!identity.rows[0]) {
        await client.query("ROLLBACK");
        return false;
      }
      const actor = await client.query(
        "SELECT id::text,role FROM content_studio_users WHERE id=$1::uuid AND is_active=true FOR SHARE",
        [actorUserId],
      );
      const role = actor.rows[0]?.role;
      if (role !== "admin" && role !== "reviewer") {
        await client.query("ROLLBACK");
        return false;
      }
      if (role !== "admin") {
        const grant = await client.query(
          "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
          [actorUserId,propertyId],
        );
        if (!grant.rows[0]) {
          await client.query("ROLLBACK");
          return false;
        }
      }
      const property = await client.query(
        "SELECT id FROM properties WHERE id=$1::uuid FOR SHARE",
        [propertyId],
      );
      if (!property.rows[0]) {
        await client.query("ROLLBACK");
        return false;
      }
      const exists = await client.query(
        "SELECT id FROM content_versions WHERE id=$1 AND property_id=$2 FOR UPDATE",
        [versionId,propertyId],
      );
      if (!exists.rows.length) {
        await client.query("ROLLBACK");
        return false;
      }
      await client.query("UPDATE content_versions SET is_selected=false WHERE property_id=$1",[propertyId]);
      await client.query("UPDATE content_versions SET is_selected=true WHERE id=$1 AND property_id=$2",[versionId,propertyId]);
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async updateVersion(id: string,title: string,description: string,actorUserId: string): Promise<string | undefined> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      // Read the immutable version's property identity without taking a lock;
      // all authorization and mutation locks then follow employee -> grant ->
      // property -> version, matching the shared Content Studio lock order.
      const identity = await client.query(
        "SELECT property_id::text AS property_id FROM content_versions WHERE id=$1",
        [id],
      );
      const propertyId = identity.rows[0]?.property_id ? String(identity.rows[0].property_id) : undefined;
      if (!propertyId) {
        await client.query("ROLLBACK");
        return undefined;
      }
      const actor = await client.query(
        "SELECT id::text,role FROM content_studio_users WHERE id=$1::uuid AND is_active=true FOR SHARE",
        [actorUserId],
      );
      const role = actor.rows[0]?.role;
      if (role !== "admin" && role !== "reviewer") {
        await client.query("ROLLBACK");
        return undefined;
      }
      if (role !== "admin") {
        const grant = await client.query(
          "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
          [actorUserId,propertyId],
        );
        if (!grant.rows[0]) {
          await client.query("ROLLBACK");
          return undefined;
        }
      }
      const property = await client.query(
        "SELECT id FROM properties WHERE id=$1::uuid FOR SHARE",
        [propertyId],
      );
      if (!property.rows[0]) {
        await client.query("ROLLBACK");
        return undefined;
      }
      const result = await client.query(
        "SELECT * FROM content_versions WHERE id=$1 AND property_id=$2::uuid FOR UPDATE",
        [id,propertyId],
      );
      const previous = result.rows[0];
      if (!previous) {
        await client.query("ROLLBACK");
        return undefined;
      }
      const nextId = randomUUID();
      const generator = {
        ...((previous.generator ?? {}) as Record<string,unknown>),
        editedFromVersionId: id,
        editedAt: new Date().toISOString(),
      };
      await client.query(
        `INSERT INTO content_versions(id,property_id,listing_id,title,description,audience,selling_points,claims,generator,compliance_status,created_at,is_selected)
         VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,'REVIEW',NOW(),false)`,
        [nextId,previous.property_id,previous.listing_id ?? null,title,description,previous.audience ?? null,
         JSON.stringify(previous.selling_points ?? []),JSON.stringify(previous.claims ?? []),JSON.stringify(generator)],
      );
      await client.query("COMMIT");
      return nextId;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }
}
