import { randomUUID } from "node:crypto";
import type { ContentCriticFeedback, ContentCriticFeedbackPattern, ContentVersion, Property } from "../../domain/model.js";

interface QueryResult { rows: Record<string, unknown>[]; rowCount?: number | null }
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<QueryResult>; release(): void }>;
}

export class PostgresContentStudioStore {
  constructor(private readonly db: DbClient) {}

  async saveDraft(property: Property, versions: readonly ContentVersion[]): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO properties(id,property_type,status,complex_name,address,rooms,area_m2,floor,floors_total,price_kopecks,source_payload,created_at,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$12)
         ON CONFLICT(id) DO UPDATE SET property_type=EXCLUDED.property_type,status=EXCLUDED.status,
         complex_name=EXCLUDED.complex_name,address=EXCLUDED.address,rooms=EXCLUDED.rooms,area_m2=EXCLUDED.area_m2,
         floor=EXCLUDED.floor,floors_total=EXCLUDED.floors_total,price_kopecks=EXCLUDED.price_kopecks,
         source_payload=EXCLUDED.source_payload,updated_at=EXCLUDED.updated_at`,
        [property.id,property.propertyType,property.status,property.complex ?? null,property.address ?? null,
         property.rooms ?? null,property.areaM2 ?? null,property.floor ?? null,property.floorsTotal ?? null,
         property.priceKopecks ?? null,JSON.stringify({kitchenAreaM2:property.kitchenAreaM2,features:property.features,
         advantages:property.advantages,disadvantages:property.disadvantages,transportFacts:property.transportFacts,
         infrastructureFacts:property.infrastructureFacts,targetAudiences:property.targetAudiences,provenance:property.provenance}),
         property.createdAt],
      );
      for (const v of versions) {
        await client.query(
          `INSERT INTO content_versions(id,property_id,listing_id,title,description,audience,selling_points,claims,generator,compliance_status,created_at)
           VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11) ON CONFLICT DO NOTHING`,
          [v.id,v.propertyId,v.listingId ?? null,v.title,v.description,v.audience ?? null,
           JSON.stringify(v.sellingPoints),JSON.stringify(v.claims),JSON.stringify(v.generator ?? {}),
           v.complianceStatus,v.createdAt],
        );
      }
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async listBatchLotContentVersionIds(idempotencyKey: string): Promise<string[]> {
    const result = await this.db.query(
      `SELECT id FROM content_versions
       WHERE generator->>'batchLotIdempotencyKey'=$1
       ORDER BY created_at,CASE WHEN generator->>'batchVariantRank' ~ '^[0-9]+`,
      [idempotencyKey],
    );
    return result.rows.map((row) => String(row.id));
  }

  async listBatchLotContentVersions(contentVersionIds: readonly string[]): Promise<Array<{
    id: string;
    title: string;
    description: string;
    angle?: string;
    complianceStatus: ContentVersion["complianceStatus"];
    displayedCharacteristics: string[];
    claims: ContentVersion["claims"];
    strategyMap?: Record<string, unknown>;
    newBuildAcceptance?: Record<string, unknown>;
  }>> {
    const ids = [...new Set(contentVersionIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))];
    if (!ids.length) return [];
    const result = await this.db.query(
      `SELECT cv.id,cv.title,cv.description,cv.compliance_status,cv.generator,cv.claims
       FROM unnest($1::uuid[]) WITH ORDINALITY AS requested(id,position)
       INNER JOIN content_versions cv ON cv.id=requested.id
       ORDER BY requested.position`,
      [ids],
    );
    return result.rows.map((row) => {
      const generator = row.generator && typeof row.generator === "object" && !Array.isArray(row.generator)
        ? row.generator as Record<string, unknown> : {};
      return {
        id: String(row.id),
        title: String(row.title ?? ""),
        description: String(row.description ?? ""),
        ...(typeof generator.angle === "string" ? { angle: generator.angle } : {}),
        complianceStatus: String(row.compliance_status) as ContentVersion["complianceStatus"],
        displayedCharacteristics: Array.isArray(generator.displayedCharacteristics)
          ? generator.displayedCharacteristics.filter((item): item is string => typeof item === "string")
          : [],
        claims: Array.isArray(row.claims) ? row.claims as ContentVersion["claims"] : [],
        ...(generator.strategyMap && typeof generator.strategyMap === "object" && !Array.isArray(generator.strategyMap)
          ? { strategyMap: generator.strategyMap as Record<string, unknown> } : {}),
        ...(generator.newBuildAcceptance && typeof generator.newBuildAcceptance === "object" && !Array.isArray(generator.newBuildAcceptance)
          ? { newBuildAcceptance: generator.newBuildAcceptance as Record<string, unknown> } : {}),
      };
    });
  }

  async getObject(id: string): Promise<Record<string, unknown> | undefined> {
    const r = await this.db.query("SELECT * FROM properties WHERE id=$1",[id]);
    const x = r.rows[0];
    if (!x) return undefined;
    const payload = (x.source_payload ?? {}) as Record<string,unknown>;
    return {
      id:String(x.id),complex:x.complex_name,address:x.address,rooms:x.rooms,area:x.area_m2 == null ? null : Number(x.area_m2),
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

  async listVersions(propertyId: string): Promise<Array<ContentVersion & {angle?:string;selected:boolean;passportSourceCurrent:boolean}>> {
    const r = await this.db.query(
      `SELECT cv.*,
        passport_freshness.latest_version AS latest_passport_version,
        latest_review.decision AS operator_review_decision,
        latest_review.rationale AS operator_review_rationale,
        latest_review.reviewer_label AS operator_review_reviewer_label,
        latest_review.recorded_at AS operator_review_recorded_at,
        COALESCE(review_history.entries, '[]'::json) AS operator_review_history
       FROM content_versions cv
       LEFT JOIN LATERAL (
         SELECT decision,rationale,reviewer_label,recorded_at
         FROM content_operator_reviews
         WHERE content_version_id=cv.id
         ORDER BY recorded_at DESC,id DESC
         LIMIT 1
       ) latest_review ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'decision',decision,'rationale',rationale,'reviewerLabel',reviewer_label,'recordedAt',recorded_at
         ) ORDER BY recorded_at ASC,id ASC) AS entries
         FROM content_operator_reviews
         WHERE content_version_id=cv.id
       ) review_history ON true
       LEFT JOIN LATERAL (
         SELECT MAX(passport_version.version) AS latest_version
         FROM property_passport_versions passport_version
         WHERE passport_version.passport_id=cv.generator->>'passportId'
       ) passport_freshness ON true
       WHERE cv.property_id=$1
       ORDER BY cv.created_at DESC
       LIMIT 100`,
      [propertyId],
    );
    return r.rows.map(x => {
      const generator = (x.generator ?? {}) as Record<string,unknown>;
      const hasPassportLineage = generator.passportId !== undefined || generator.passportVersion !== undefined;
      const passportSourceCurrent = !hasPassportLineage || (
        typeof generator.passportId === "string" && !!generator.passportId.trim() &&
        Number.isSafeInteger(generator.passportVersion) && Number(generator.passportVersion) > 0 &&
        Number.isSafeInteger(Number(x.latest_passport_version)) &&
        Number(x.latest_passport_version) === Number(generator.passportVersion)
      );
      return {
        id:String(x.id),propertyId:String(x.property_id),...(x.listing_id ? {listingId:String(x.listing_id)} : {}),
        title:String(x.title),description:String(x.description),...(x.audience ? {audience:String(x.audience)} : {}),
        sellingPoints:Array.isArray(x.selling_points) ? x.selling_points as string[] : [],
        claims:Array.isArray(x.claims) ? x.claims as ContentVersion["claims"] : [],
        ...(Object.keys(generator).length ? {generator:generator as ContentVersion["generator"]} : {}),
        ...(typeof x.operator_review_decision === "string" ? {operatorReview:{
          decision:x.operator_review_decision as NonNullable<ContentVersion["operatorReview"]>["decision"],
          rationale:String(x.operator_review_rationale ?? ""),
          reviewerLabel:String(x.operator_review_reviewer_label ?? ""),
          recordedAt:new Date(String(x.operator_review_recorded_at)).toISOString(),
        }} : {}),
        ...(Array.isArray(x.operator_review_history) ? {operatorReviewHistory:x.operator_review_history.map((item) => {
          const review = item as Record<string,unknown>;
          return {
            decision:String(review.decision) as NonNullable<ContentVersion["operatorReview"]>["decision"],
            rationale:String(review.rationale ?? ""),
            reviewerLabel:String(review.reviewerLabel ?? ""),
            recordedAt:new Date(String(review.recordedAt)).toISOString(),
          };
        })} : {}),
        complianceStatus:String(x.compliance_status) as ContentVersion["complianceStatus"],
        createdAt:new Date(String(x.created_at)).toISOString(),
        ...(typeof generator.angle === "string" ? {angle:generator.angle} : {}),
        selected:x.is_selected === true,
        passportSourceCurrent,
      };
    });
  }

  async recordOperatorReview(input: {
    contentVersionId: string;
    decision: "APPROVED" | "REJECTED" | "NEEDS_CHANGES";
    rationale: string;
    reviewerLabel: string;
  }): Promise<NonNullable<ContentVersion["operatorReview"]>> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const version = await client.query(
        "SELECT compliance_status,generator FROM content_versions WHERE id=$1 FOR UPDATE",
        [input.contentVersionId],
      );
      const row = version.rows[0];
      if (!row) throw new Error("Версия объявления не найдена.");
      if (input.decision === "APPROVED") {
        const generator = (row.generator ?? {}) as Record<string,unknown>;
        // The owner makes the publication decision. Automated scores do not
        // act as a permission system or prevent recording that decision.
        // Passport lineage is retained in version metadata for traceability,
        // but it is not an approval or export permission gate.
      }
      const record = {
        decision:input.decision,
        rationale:input.rationale,
        reviewerLabel:input.reviewerLabel,
        recordedAt:new Date().toISOString(),
      };
      await client.query(
        `INSERT INTO content_operator_reviews(id,content_version_id,decision,rationale,reviewer_label,recorded_at)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [randomUUID(),input.contentVersionId,record.decision,record.rationale,record.reviewerLabel,record.recordedAt],
      );
      await client.query("COMMIT");
      return record;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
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

  async recordCriticFeedback(input: Omit<ContentCriticFeedback, "id" | "recordedAt">): Promise<ContentCriticFeedback> {
    const record: ContentCriticFeedback = {
      ...input,
      id: randomUUID(),
      recordedAt: new Date().toISOString(),
    };
    await this.db.query(
      `INSERT INTO content_critic_feedback(
        id,content_version_id,issue_code,route,severity,excerpt,reason,suggested_action,
        decision,rationale,reviewer_label,recorded_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [record.id,record.contentVersionId,record.issueCode,record.route,record.severity,
       record.excerpt ?? null,record.reason,record.suggestedAction,record.decision,
       record.rationale,record.reviewerLabel,record.recordedAt],
    );
    return record;
  }

  async listCriticFeedbackPatterns(): Promise<ContentCriticFeedbackPattern[]> {
    const result = await this.db.query(
      `WITH grouped AS (
        SELECT issue_code,route,COUNT(*)::int AS total_count,
          COUNT(*) FILTER (WHERE decision='ACCEPTED')::int AS accepted_count,
          COUNT(*) FILTER (WHERE decision='REJECTED')::int AS rejected_count,
          COUNT(DISTINCT content_version_id)::int AS distinct_content_versions,
          MAX(recorded_at) AS latest_recorded_at
        FROM content_critic_feedback
        GROUP BY issue_code,route
        HAVING COUNT(*) >= 3 AND COUNT(DISTINCT content_version_id) >= 2
      )
      SELECT grouped.*,
        ARRAY(
          SELECT sample.rationale FROM content_critic_feedback sample
          WHERE sample.issue_code=grouped.issue_code AND sample.route=grouped.route
          ORDER BY sample.recorded_at DESC,sample.id LIMIT 3
        ) AS sample_rationales,
        (
          SELECT latest.suggested_action FROM content_critic_feedback latest
          WHERE latest.issue_code=grouped.issue_code AND latest.route=grouped.route
          ORDER BY latest.recorded_at DESC,latest.id LIMIT 1
        ) AS suggested_action
      FROM grouped
      ORDER BY total_count DESC,latest_recorded_at DESC`,
    );
    return result.rows.map(row => {
      const acceptedCount = Number(row.accepted_count ?? 0);
      const rejectedCount = Number(row.rejected_count ?? 0);
      return {
        issueCode:String(row.issue_code),
        route:String(row.route) as ContentCriticFeedbackPattern["route"],
        totalCount:Number(row.total_count ?? 0),
        acceptedCount,
        rejectedCount,
        distinctContentVersions:Number(row.distinct_content_versions ?? 0),
        latestRecordedAt:new Date(String(row.latest_recorded_at)).toISOString(),
        patternStatus:acceptedCount > rejectedCount ? "ACCEPTED_PATTERN_CANDIDATE" :
          rejectedCount > acceptedCount ? "REJECTED_PATTERN_CANDIDATE" : "MIXED_REVIEW_REQUIRED",
        sampleRationales:Array.isArray(row.sample_rationales) ? row.sample_rationales.map(String) : [],
        suggestedAction:String(row.suggested_action ?? ""),
      };
    });
  }

  async listCriticFeedback(contentVersionId: string): Promise<ContentCriticFeedback[]> {
    const result = await this.db.query(
      "SELECT * FROM content_critic_feedback WHERE content_version_id=$1 ORDER BY recorded_at DESC,id",
      [contentVersionId],
    );
    return result.rows.map(row => ({
      id:String(row.id),
      contentVersionId:String(row.content_version_id),
      issueCode:String(row.issue_code),
      route:String(row.route) as ContentCriticFeedback["route"],
      severity:String(row.severity) as ContentCriticFeedback["severity"],
      ...(typeof row.excerpt === "string" ? { excerpt:row.excerpt } : {}),
      reason:String(row.reason),
      suggestedAction:String(row.suggested_action),
      decision:String(row.decision) as ContentCriticFeedback["decision"],
      rationale:String(row.rationale),
      reviewerLabel:String(row.reviewer_label),
      recordedAt:new Date(String(row.recorded_at)).toISOString(),
    }));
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
      const generator: Record<string,unknown> = {
        ...((previous.generator ?? {}) as Record<string,unknown>),
        editedFromVersionId: id,
        editedAt: new Date().toISOString(),
      };
      // A raw history edit has not rerun Copy Critic or New Build Acceptance.
      // Never carry a previous automated acceptance result onto changed copy.
      delete generator.newBuildAcceptance;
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
 THEN (generator->>'batchVariantRank')::integer ELSE 999 END,id`,
      [idempotencyKey],
    );
    return result.rows.map((row) => String(row.id));
  }

  async listBatchLotContentVersions(contentVersionIds: readonly string[]): Promise<Array<{
    id: string;
    title: string;
    description: string;
    angle?: string;
    complianceStatus: ContentVersion["complianceStatus"];
    displayedCharacteristics: string[];
    claims: ContentVersion["claims"];
    strategyMap?: Record<string, unknown>;
    newBuildAcceptance?: Record<string, unknown>;
  }>> {
    const ids = [...new Set(contentVersionIds.filter((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)))];
    if (!ids.length) return [];
    const result = await this.db.query(
      `SELECT cv.id,cv.title,cv.description,cv.compliance_status,cv.generator,cv.claims
       FROM unnest($1::uuid[]) WITH ORDINALITY AS requested(id,position)
       INNER JOIN content_versions cv ON cv.id=requested.id
       ORDER BY requested.position`,
      [ids],
    );
    return result.rows.map((row) => {
      const generator = row.generator && typeof row.generator === "object" && !Array.isArray(row.generator)
        ? row.generator as Record<string, unknown> : {};
      return {
        id: String(row.id),
        title: String(row.title ?? ""),
        description: String(row.description ?? ""),
        ...(typeof generator.angle === "string" ? { angle: generator.angle } : {}),
        complianceStatus: String(row.compliance_status) as ContentVersion["complianceStatus"],
        displayedCharacteristics: Array.isArray(generator.displayedCharacteristics)
          ? generator.displayedCharacteristics.filter((item): item is string => typeof item === "string")
          : [],
        claims: Array.isArray(row.claims) ? row.claims as ContentVersion["claims"] : [],
        ...(generator.strategyMap && typeof generator.strategyMap === "object" && !Array.isArray(generator.strategyMap)
          ? { strategyMap: generator.strategyMap as Record<string, unknown> } : {}),
        ...(generator.newBuildAcceptance && typeof generator.newBuildAcceptance === "object" && !Array.isArray(generator.newBuildAcceptance)
          ? { newBuildAcceptance: generator.newBuildAcceptance as Record<string, unknown> } : {}),
      };
    });
  }

  async getObject(id: string): Promise<Record<string, unknown> | undefined> {
    const r = await this.db.query("SELECT * FROM properties WHERE id=$1",[id]);
    const x = r.rows[0];
    if (!x) return undefined;
    const payload = (x.source_payload ?? {}) as Record<string,unknown>;
    return {
      id:String(x.id),complex:x.complex_name,address:x.address,rooms:x.rooms,area:x.area_m2 == null ? null : Number(x.area_m2),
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

  async listVersions(propertyId: string): Promise<Array<ContentVersion & {angle?:string;selected:boolean;passportSourceCurrent:boolean}>> {
    const r = await this.db.query(
      `SELECT cv.*,
        passport_freshness.latest_version AS latest_passport_version,
        latest_review.decision AS operator_review_decision,
        latest_review.rationale AS operator_review_rationale,
        latest_review.reviewer_label AS operator_review_reviewer_label,
        latest_review.recorded_at AS operator_review_recorded_at,
        COALESCE(review_history.entries, '[]'::json) AS operator_review_history
       FROM content_versions cv
       LEFT JOIN LATERAL (
         SELECT decision,rationale,reviewer_label,recorded_at
         FROM content_operator_reviews
         WHERE content_version_id=cv.id
         ORDER BY recorded_at DESC,id DESC
         LIMIT 1
       ) latest_review ON true
       LEFT JOIN LATERAL (
         SELECT json_agg(json_build_object(
           'decision',decision,'rationale',rationale,'reviewerLabel',reviewer_label,'recordedAt',recorded_at
         ) ORDER BY recorded_at ASC,id ASC) AS entries
         FROM content_operator_reviews
         WHERE content_version_id=cv.id
       ) review_history ON true
       LEFT JOIN LATERAL (
         SELECT MAX(passport_version.version) AS latest_version
         FROM property_passport_versions passport_version
         WHERE passport_version.passport_id=cv.generator->>'passportId'
       ) passport_freshness ON true
       WHERE cv.property_id=$1
       ORDER BY cv.created_at DESC
       LIMIT 100`,
      [propertyId],
    );
    return r.rows.map(x => {
      const generator = (x.generator ?? {}) as Record<string,unknown>;
      const hasPassportLineage = generator.passportId !== undefined || generator.passportVersion !== undefined;
      const passportSourceCurrent = !hasPassportLineage || (
        typeof generator.passportId === "string" && !!generator.passportId.trim() &&
        Number.isSafeInteger(generator.passportVersion) && Number(generator.passportVersion) > 0 &&
        Number.isSafeInteger(Number(x.latest_passport_version)) &&
        Number(x.latest_passport_version) === Number(generator.passportVersion)
      );
      return {
        id:String(x.id),propertyId:String(x.property_id),...(x.listing_id ? {listingId:String(x.listing_id)} : {}),
        title:String(x.title),description:String(x.description),...(x.audience ? {audience:String(x.audience)} : {}),
        sellingPoints:Array.isArray(x.selling_points) ? x.selling_points as string[] : [],
        claims:Array.isArray(x.claims) ? x.claims as ContentVersion["claims"] : [],
        ...(Object.keys(generator).length ? {generator:generator as ContentVersion["generator"]} : {}),
        ...(typeof x.operator_review_decision === "string" ? {operatorReview:{
          decision:x.operator_review_decision as NonNullable<ContentVersion["operatorReview"]>["decision"],
          rationale:String(x.operator_review_rationale ?? ""),
          reviewerLabel:String(x.operator_review_reviewer_label ?? ""),
          recordedAt:new Date(String(x.operator_review_recorded_at)).toISOString(),
        }} : {}),
        ...(Array.isArray(x.operator_review_history) ? {operatorReviewHistory:x.operator_review_history.map((item) => {
          const review = item as Record<string,unknown>;
          return {
            decision:String(review.decision) as NonNullable<ContentVersion["operatorReview"]>["decision"],
            rationale:String(review.rationale ?? ""),
            reviewerLabel:String(review.reviewerLabel ?? ""),
            recordedAt:new Date(String(review.recordedAt)).toISOString(),
          };
        })} : {}),
        complianceStatus:String(x.compliance_status) as ContentVersion["complianceStatus"],
        createdAt:new Date(String(x.created_at)).toISOString(),
        ...(typeof generator.angle === "string" ? {angle:generator.angle} : {}),
        selected:x.is_selected === true,
        passportSourceCurrent,
      };
    });
  }

  async recordOperatorReview(input: {
    contentVersionId: string;
    decision: "APPROVED" | "REJECTED" | "NEEDS_CHANGES";
    rationale: string;
    reviewerLabel: string;
  }): Promise<NonNullable<ContentVersion["operatorReview"]>> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const version = await client.query(
        "SELECT compliance_status,generator FROM content_versions WHERE id=$1 FOR UPDATE",
        [input.contentVersionId],
      );
      const row = version.rows[0];
      if (!row) throw new Error("Версия объявления не найдена.");
      if (input.decision === "APPROVED") {
        const generator = (row.generator ?? {}) as Record<string,unknown>;
        // The owner makes the publication decision. Automated scores do not
        // act as a permission system or prevent recording that decision.
        // Passport lineage is retained in version metadata for traceability,
        // but it is not an approval or export permission gate.
      }
      const record = {
        decision:input.decision,
        rationale:input.rationale,
        reviewerLabel:input.reviewerLabel,
        recordedAt:new Date().toISOString(),
      };
      await client.query(
        `INSERT INTO content_operator_reviews(id,content_version_id,decision,rationale,reviewer_label,recorded_at)
         VALUES($1,$2,$3,$4,$5,$6)`,
        [randomUUID(),input.contentVersionId,record.decision,record.rationale,record.reviewerLabel,record.recordedAt],
      );
      await client.query("COMMIT");
      return record;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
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

  async recordCriticFeedback(input: Omit<ContentCriticFeedback, "id" | "recordedAt">): Promise<ContentCriticFeedback> {
    const record: ContentCriticFeedback = {
      ...input,
      id: randomUUID(),
      recordedAt: new Date().toISOString(),
    };
    await this.db.query(
      `INSERT INTO content_critic_feedback(
        id,content_version_id,issue_code,route,severity,excerpt,reason,suggested_action,
        decision,rationale,reviewer_label,recorded_at
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [record.id,record.contentVersionId,record.issueCode,record.route,record.severity,
       record.excerpt ?? null,record.reason,record.suggestedAction,record.decision,
       record.rationale,record.reviewerLabel,record.recordedAt],
    );
    return record;
  }

  async listCriticFeedbackPatterns(): Promise<ContentCriticFeedbackPattern[]> {
    const result = await this.db.query(
      `WITH grouped AS (
        SELECT issue_code,route,COUNT(*)::int AS total_count,
          COUNT(*) FILTER (WHERE decision='ACCEPTED')::int AS accepted_count,
          COUNT(*) FILTER (WHERE decision='REJECTED')::int AS rejected_count,
          COUNT(DISTINCT content_version_id)::int AS distinct_content_versions,
          MAX(recorded_at) AS latest_recorded_at
        FROM content_critic_feedback
        GROUP BY issue_code,route
        HAVING COUNT(*) >= 3 AND COUNT(DISTINCT content_version_id) >= 2
      )
      SELECT grouped.*,
        ARRAY(
          SELECT sample.rationale FROM content_critic_feedback sample
          WHERE sample.issue_code=grouped.issue_code AND sample.route=grouped.route
          ORDER BY sample.recorded_at DESC,sample.id LIMIT 3
        ) AS sample_rationales,
        (
          SELECT latest.suggested_action FROM content_critic_feedback latest
          WHERE latest.issue_code=grouped.issue_code AND latest.route=grouped.route
          ORDER BY latest.recorded_at DESC,latest.id LIMIT 1
        ) AS suggested_action
      FROM grouped
      ORDER BY total_count DESC,latest_recorded_at DESC`,
    );
    return result.rows.map(row => {
      const acceptedCount = Number(row.accepted_count ?? 0);
      const rejectedCount = Number(row.rejected_count ?? 0);
      return {
        issueCode:String(row.issue_code),
        route:String(row.route) as ContentCriticFeedbackPattern["route"],
        totalCount:Number(row.total_count ?? 0),
        acceptedCount,
        rejectedCount,
        distinctContentVersions:Number(row.distinct_content_versions ?? 0),
        latestRecordedAt:new Date(String(row.latest_recorded_at)).toISOString(),
        patternStatus:acceptedCount > rejectedCount ? "ACCEPTED_PATTERN_CANDIDATE" :
          rejectedCount > acceptedCount ? "REJECTED_PATTERN_CANDIDATE" : "MIXED_REVIEW_REQUIRED",
        sampleRationales:Array.isArray(row.sample_rationales) ? row.sample_rationales.map(String) : [],
        suggestedAction:String(row.suggested_action ?? ""),
      };
    });
  }

  async listCriticFeedback(contentVersionId: string): Promise<ContentCriticFeedback[]> {
    const result = await this.db.query(
      "SELECT * FROM content_critic_feedback WHERE content_version_id=$1 ORDER BY recorded_at DESC,id",
      [contentVersionId],
    );
    return result.rows.map(row => ({
      id:String(row.id),
      contentVersionId:String(row.content_version_id),
      issueCode:String(row.issue_code),
      route:String(row.route) as ContentCriticFeedback["route"],
      severity:String(row.severity) as ContentCriticFeedback["severity"],
      ...(typeof row.excerpt === "string" ? { excerpt:row.excerpt } : {}),
      reason:String(row.reason),
      suggestedAction:String(row.suggested_action),
      decision:String(row.decision) as ContentCriticFeedback["decision"],
      rationale:String(row.rationale),
      reviewerLabel:String(row.reviewer_label),
      recordedAt:new Date(String(row.recorded_at)).toISOString(),
    }));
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
      const generator: Record<string,unknown> = {
        ...((previous.generator ?? {}) as Record<string,unknown>),
        editedFromVersionId: id,
        editedAt: new Date().toISOString(),
      };
      // A raw history edit has not rerun Copy Critic or New Build Acceptance.
      // Never carry a previous automated acceptance result onto changed copy.
      delete generator.newBuildAcceptance;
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
