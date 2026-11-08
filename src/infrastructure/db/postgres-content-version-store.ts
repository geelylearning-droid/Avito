import type { ContentVersion } from "../../domain/model.js";

export interface ContentVersionStore {
  getCurrentForListing(listingId: string): Promise<ContentVersion | undefined>;
  save(version: ContentVersion): Promise<void>;
}

export class PostgresContentVersionStore implements ContentVersionStore {
  constructor(private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }) {}

  async getCurrentForListing(listingId: string): Promise<ContentVersion | undefined> {
    const result = await this.db.query(
      "SELECT * FROM content_versions WHERE id=COALESCE(" +
      "(SELECT content_version_id FROM listing_content_assignments WHERE listing_id=$1 AND ends_at IS NULL)," +
      "(SELECT id FROM content_versions WHERE listing_id=$1 ORDER BY created_at DESC LIMIT 1)) LIMIT 1",
      [listingId],
    );
    const r = result.rows[0];
    if (!r) return undefined;
    return {
      id:r.id, propertyId:r.property_id, listingId:r.listing_id ?? listingId, title:r.title, description:r.description,
      ...(r.audience ? { audience:r.audience } : {}), sellingPoints:r.selling_points ?? [], claims:r.claims ?? [],
      ...(r.generator ? { generator:r.generator } : {}), complianceStatus:r.compliance_status,
      createdAt:new Date(r.created_at).toISOString(),
    };
  }

  async save(v: ContentVersion): Promise<void> {
    await this.db.query(
      "INSERT INTO content_versions(id,property_id,listing_id,title,description,audience,selling_points,claims,generator,compliance_status,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING",
      [v.id,v.propertyId,v.listingId ?? null,v.title,v.description,v.audience ?? null,
       JSON.stringify(v.sellingPoints),JSON.stringify(v.claims),v.generator ? JSON.stringify(v.generator) : null,
       v.complianceStatus,v.createdAt],
    );
  }
}
