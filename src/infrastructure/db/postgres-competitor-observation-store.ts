import { createHash } from "node:crypto";
import type { CompetitorSnapshotInput } from "../../application/competitive-intelligence/competitor-url.js";

interface QueryResult { rows: Array<Record<string, unknown>>; rowCount?: number | null }
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}
interface DbPool {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<DbClient>;
}

function fingerprint(snapshot: CompetitorSnapshotInput): string {
  const stable = {
    city: snapshot.city, district: snapshot.district, residentialComplex: snapshot.residentialComplex,
    propertyType: snapshot.propertyType, rooms: snapshot.rooms, areaSqm: snapshot.areaSqm,
    floor: snapshot.floor, floorsTotal: snapshot.floorsTotal, priceRub: snapshot.priceRub,
    title: snapshot.title, description: snapshot.description, photoCount: snapshot.photoCount,
    searchQuery: snapshot.searchQuery, searchPosition: snapshot.searchPosition,
    availabilityState: snapshot.availabilityState,
  };
  return createHash("sha256").update(JSON.stringify(stable), "utf8").digest("hex");
}

export class PostgresCompetitorObservationStore {
  constructor(private readonly db: DbPool) {}

  async recordObservation(snapshot: CompetitorSnapshotInput): Promise<{ id: string; externalItemId: string; snapshotCreated: boolean; lastObservedAt: string }> {
    const client = await this.db.connect();
    const payloadFingerprint = fingerprint(snapshot);
    try {
      await client.query("BEGIN");
      const listingResult = await client.query(
        `INSERT INTO competitor_listings(source_kind,source_url,canonical_url_hash,external_item_id,first_observed_at,last_observed_at,status)
         VALUES('manual_url',$1,$2,$3,$4,$4,'OBSERVED')
         ON CONFLICT(source_kind,canonical_url_hash) DO UPDATE SET
           source_url=EXCLUDED.source_url,external_item_id=COALESCE(competitor_listings.external_item_id,EXCLUDED.external_item_id),
           last_observed_at=EXCLUDED.last_observed_at,updated_at=now()
         RETURNING id,external_item_id,last_observed_at`,
        [snapshot.sourceUrl,snapshot.canonicalUrlHash,snapshot.externalItemId,snapshot.observedAt],
      );
      const listing = listingResult.rows[0];
      if (!listing) throw new Error("Не удалось зарегистрировать объявление конкурента");
      const listingId = String(listing.id);
      const latest = await client.query(
        "SELECT payload_fingerprint FROM competitor_listing_snapshots WHERE competitor_listing_id=$1 ORDER BY observed_at DESC,id DESC LIMIT 1",
        [listingId],
      );
      const unchanged = latest.rows[0]?.payload_fingerprint === payloadFingerprint;
      if (!unchanged) {
        await client.query(
          `INSERT INTO competitor_listing_snapshots(
             competitor_listing_id,observed_at,source_kind,source_reference,city,district,residential_complex,
             property_type,rooms,area_sqm,floor,floors_total,price_rub,title,description,photo_count,
             search_query,search_position,impressions,views,contacts,favorites,metrics_observed,
             availability_state,capture_quality,payload_fingerprint
           ) VALUES(
             $1,$2,'manual_url',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
             NULL,NULL,NULL,NULL,false,$18,$19,$20
           ) ON CONFLICT(competitor_listing_id,observed_at,payload_fingerprint) DO NOTHING`,
          [listingId,snapshot.observedAt,snapshot.sourceUrl,snapshot.city,snapshot.district,
           snapshot.residentialComplex,snapshot.propertyType,snapshot.rooms,snapshot.areaSqm,
           snapshot.floor,snapshot.floorsTotal,snapshot.priceRub,snapshot.title,snapshot.description,
           snapshot.photoCount,snapshot.searchQuery,snapshot.searchPosition,snapshot.availabilityState,
           snapshot.captureQuality,payloadFingerprint],
        );
      }
      await client.query("COMMIT");
      return {
        id: listingId,
        externalItemId: String(listing.external_item_id ?? snapshot.externalItemId),
        snapshotCreated: !unchanged,
        lastObservedAt: new Date(String(listing.last_observed_at ?? snapshot.observedAt)).toISOString(),
      };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async listLatest(limit = 100): Promise<Array<Record<string, unknown>>> {
    const result = await this.db.query(
      `SELECT l.id,l.source_url,l.external_item_id,l.first_observed_at,l.last_observed_at,
       s.observed_at,s.city,s.district,s.residential_complex,s.property_type,s.rooms,s.area_sqm,
       s.floor,s.floors_total,s.price_rub,s.title,s.description,s.photo_count,s.search_query,
       s.search_position,s.availability_state,s.capture_quality,s.metrics_observed,s.views,s.contacts
       FROM competitor_listings l
       JOIN LATERAL (
         SELECT * FROM competitor_listing_snapshots x WHERE x.competitor_listing_id=l.id
         ORDER BY x.observed_at DESC,x.id DESC LIMIT 1
       ) s ON true
       ORDER BY l.last_observed_at DESC LIMIT $1`,
      [Math.max(1,Math.min(200,Math.trunc(limit)))],
    );
    return result.rows.map(row => ({
      id: String(row.id), sourceUrl: String(row.source_url), externalItemId: String(row.external_item_id ?? ""),
      firstObservedAt: new Date(String(row.first_observed_at)).toISOString(),
      lastObservedAt: new Date(String(row.last_observed_at)).toISOString(),
      observedAt: new Date(String(row.observed_at)).toISOString(),
      city: row.city ?? null, district: row.district ?? null, residentialComplex: row.residential_complex ?? null,
      propertyType: row.property_type ?? null, rooms: row.rooms ?? null, areaSqm: row.area_sqm == null ? null : Number(row.area_sqm),
      floor: row.floor ?? null, floorsTotal: row.floors_total ?? null, priceRub: row.price_rub == null ? null : Number(row.price_rub),
      title: row.title ?? null, description: row.description ?? null, photoCount: row.photo_count ?? null,
      searchQuery: row.search_query ?? null, searchPosition: row.search_position ?? null,
      availabilityState: row.availability_state ?? "UNKNOWN", captureQuality: row.capture_quality,
      metricsObserved: row.metrics_observed === true, views: row.views ?? null, contacts: row.contacts ?? null,
    }));
  }

  async listHistory(id: string): Promise<Array<Record<string, unknown>>> {
    const result = await this.db.query(
      `SELECT id,observed_at,city,district,residential_complex,property_type,rooms,area_sqm,
       floor,floors_total,price_rub,title,description,photo_count,search_query,search_position,
       availability_state,capture_quality,metrics_observed,views,contacts
       FROM competitor_listing_snapshots WHERE competitor_listing_id=$1 ORDER BY observed_at DESC,id DESC LIMIT 100`,
      [id],
    );
    return result.rows.map(row => ({
      id: String(row.id), observedAt: new Date(String(row.observed_at)).toISOString(),
      city: row.city ?? null, district: row.district ?? null, residentialComplex: row.residential_complex ?? null,
      propertyType: row.property_type ?? null, rooms: row.rooms ?? null,
      areaSqm: row.area_sqm == null ? null : Number(row.area_sqm), floor: row.floor ?? null,
      floorsTotal: row.floors_total ?? null, priceRub: row.price_rub == null ? null : Number(row.price_rub),
      title: row.title ?? null, description: row.description ?? null, photoCount: row.photo_count ?? null,
      searchQuery: row.search_query ?? null, searchPosition: row.search_position ?? null,
      availabilityState: row.availability_state ?? "UNKNOWN", captureQuality: row.capture_quality,
      metricsObserved: row.metrics_observed === true, views: row.views ?? null, contacts: row.contacts ?? null,
    }));
  }
}
