import { randomUUID } from "node:crypto";
import type { ContentVersion, Property } from "../../domain/model.js";
import type { ReviewedDraftResponse } from "../../application/content/reviewed-draft-service.js";

interface QueryResult { rows: Record<string, unknown>[]; rowCount?: number | null }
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
    },
  ): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      if (audit?.idempotencyKey) {
        if (audit.idempotencyKey.trim().length < 8 || audit.idempotencyKey.length > 200 || !audit.resultPayload) {
          throw new Error("Idempotent content generation requires a valid key and result payload.");
        }
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [audit.idempotencyKey]);
        const existing = await client.query(
          "SELECT input_sha256 FROM content_generation_audit WHERE idempotency_key=$1 FOR UPDATE",
          [audit.idempotencyKey],
        );
        if (existing.rows[0]) {
          if (String(existing.rows[0].input_sha256) !== audit.inputSha256) {
            throw new Error("Content generation idempotency key was already used for different verified input.");
          }
          await client.query("COMMIT");
          return true;
        }
      }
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
      for (const v of versions) {
        await client.query(
          `INSERT INTO content_versions(id,property_id,listing_id,title,description,audience,selling_points,claims,generator,compliance_status,created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11) ON CONFLICT(id) DO NOTHING`,
          [v.id,v.propertyId,v.listingId ?? null,v.title,v.description,v.audience ?? null,
           JSON.stringify(v.sellingPoints),JSON.stringify(v.claims),JSON.stringify(v.generator ?? {}),
           v.complianceStatus,v.createdAt],
        );
      }
      if (audit) {
        if (!/^[0-9a-f]{64}$/.test(audit.inputSha256) || audit.generatedVersionIds.length !== versions.length ||
            audit.generatedVersionIds.some((id, index) => id !== versions[index]?.id)) {
          throw new Error("Content generation audit must match the saved version set and input hash.");
        }
        if (audit.idempotencyKey) {
          await client.query(
            `INSERT INTO content_generation_audit
              (property_id, generated_by_user_id, passport_id, model, input_sha256, generated_version_ids,
               idempotency_key, result_payload)
             VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6::jsonb, $7, $8::jsonb)
             ON CONFLICT (idempotency_key) DO NOTHING`,
            [property.id, audit.generatedByUserId, audit.passportId ?? null, audit.model,
             audit.inputSha256, JSON.stringify(audit.generatedVersionIds), audit.idempotencyKey,
             JSON.stringify(audit.resultPayload)],
          );
          const persisted = await client.query(
            "SELECT input_sha256 FROM content_generation_audit WHERE idempotency_key=$1",
            [audit.idempotencyKey],
          );
          if (!persisted.rows[0] || String(persisted.rows[0].input_sha256) !== audit.inputSha256) {
            throw new Error("Idempotent content generation audit could not be reconciled.");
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

  async findIdempotentDraft(idempotencyKey: string, inputSha256: string): Promise<ReviewedDraftResponse | undefined> {
    if (idempotencyKey.trim().length < 8 || idempotencyKey.length > 200 ||
        !/^[0-9a-f]{64}$/.test(inputSha256)) {
      throw new Error("Invalid content generation idempotency lookup.");
    }
    const result = await this.db.query(
      "SELECT input_sha256,result_payload FROM content_generation_audit WHERE idempotency_key=$1",
      [idempotencyKey],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    if (String(row.input_sha256) !== inputSha256) {
      throw new Error("Content generation idempotency key was already used for different verified input.");
    }
    if (!row.result_payload || typeof row.result_payload !== "object" || Array.isArray(row.result_payload)) {
      throw new Error("Persisted idempotent generation result is missing or invalid.");
    }
    return row.result_payload as ReviewedDraftResponse;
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

  async selectVersion(propertyId: string, versionId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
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

  async updateVersion(id: string,title: string,description: string): Promise<string | undefined> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query("SELECT * FROM content_versions WHERE id=$1 FOR UPDATE",[id]);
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
