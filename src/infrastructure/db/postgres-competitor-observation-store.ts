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

  async recordObservation(snapshot: CompetitorSnapshotInput): Promise<{ id: string; snapshotId: string; externalItemId: string; snapshotCreated: boolean; lastObservedAt: string }> {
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
      const inserted = await client.query(
        `INSERT INTO competitor_listing_snapshots(
           competitor_listing_id,observed_at,source_kind,source_reference,city,district,residential_complex,
           property_type,rooms,area_sqm,floor,floors_total,price_rub,title,description,photo_count,
           search_query,search_position,impressions,views,contacts,favorites,metrics_observed,
           availability_state,capture_quality,payload_fingerprint
         ) VALUES(
           $1,$2,'manual_url',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
           NULL,NULL,NULL,NULL,false,$18,$19,$20
         ) ON CONFLICT(competitor_listing_id,observed_at,payload_fingerprint) DO NOTHING RETURNING id`,
        [listingId,snapshot.observedAt,snapshot.sourceUrl,snapshot.city,snapshot.district,
         snapshot.residentialComplex,snapshot.propertyType,snapshot.rooms,snapshot.areaSqm,
         snapshot.floor,snapshot.floorsTotal,snapshot.priceRub,snapshot.title,snapshot.description,
         snapshot.photoCount,snapshot.searchQuery,snapshot.searchPosition,snapshot.availabilityState,
         snapshot.captureQuality,payloadFingerprint],
      );
      let snapshotId = String(inserted.rows[0]?.id ?? "");
      const snapshotCreated = snapshotId.length > 0;
      if (!snapshotId) {
        const found = await client.query(
          "SELECT id FROM competitor_listing_snapshots WHERE competitor_listing_id=$1 AND observed_at=$2 AND payload_fingerprint=$3",
          [listingId,snapshot.observedAt,payloadFingerprint],
        );
        snapshotId = String(found.rows[0]?.id ?? "");
      }
      if (!snapshotId) throw new Error("Не удалось получить снимок объявления конкурента");
      await client.query("COMMIT");
      return {
        id: listingId,
        snapshotId,
        externalItemId: String(listing.external_item_id ?? snapshot.externalItemId),
        snapshotCreated,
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
       s.id AS snapshot_id,s.observed_at,s.city,s.district,s.residential_complex,s.property_type,s.rooms,s.area_sqm,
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
      id: String(row.id), snapshotId:String(row.snapshot_id), sourceUrl: String(row.source_url), externalItemId: String(row.external_item_id ?? ""),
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

  async snapshotBelongsToListing(listingId:string,snapshotId:string):Promise<boolean> {
    if(!/^[0-9a-f-]{36}$/i.test(listingId)||!/^[0-9a-f-]{36}$/i.test(snapshotId))return false;
    const result=await this.db.query(
      "SELECT 1 FROM competitor_listing_snapshots WHERE id=$1 AND competitor_listing_id=$2 LIMIT 1",
      [snapshotId,listingId],
    );
    return !!result.rows[0];
  }

  async recordPhotoObservations(listingId:string,snapshotId:string,photos:Array<Record<string,unknown>>,modelName:string):Promise<{saved:number}> {
    if(!/^[0-9a-f-]{36}$/i.test(snapshotId))throw new Error("Некорректный ID снимка конкурента");
    if(!photos.length||photos.length>40)throw new Error("Передайте от 1 до 40 фотографий");
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const snapshot=await client.query("SELECT id FROM competitor_listing_snapshots WHERE id=$1 AND competitor_listing_id=$2 FOR UPDATE",[snapshotId,listingId]);
      if(!snapshot.rows[0])throw new Error("Снимок конкурента не найден");
      const existing=await client.query("SELECT count(*)::int AS count FROM competitor_listing_photo_observations WHERE snapshot_id=$1",[snapshotId]);
      const existingCount=Number(existing.rows[0]?.count??0);
      const positions=new Set<number>();
      const hashes=new Set<string>();
      for(const item of photos){
        const position=Number(item.position),sha256=String(item.sha256??"");
        if(!Number.isInteger(position)||position<1||position>40)throw new Error("Позиция фотографии должна быть от 1 до 40");
        if(positions.has(position))throw new Error("Позиции фотографий должны быть уникальными");
        if(!/^[a-f0-9]{64}$/.test(sha256))throw new Error("Некорректный SHA-256 фотографии");
        if(hashes.has(sha256))throw new Error("В одной партии обнаружены одинаковые фотографии");
        positions.add(position);hashes.add(sha256);
      }
      if(existingCount>0)throw new Error("Для этого снимка галерея уже сохранена. Создайте новое наблюдение, чтобы зафиксировать другую версию.");
      if(photos.length>40)throw new Error("В галерее конкурента допускается не более 40 фотографий");
      const ordered=[...positions].sort((a,b)=>a-b);
      if(ordered.some((position,index)=>position!==index+1))throw new Error("Позиции фотографий должны идти подряд от 1 до N");
      for(const item of photos){
        await client.query(
          `INSERT INTO competitor_listing_photo_observations(
            snapshot_id,position,file_name,sha256,scene,quality_score,brightness_score,clutter_score,
            information_score,has_text_overlay,has_watermark,width,height,visual_feedback,model_confidence,model_name
          ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
          [snapshotId,item.position,item.fileName,item.sha256,item.scene,item.qualityScore,item.brightnessScore,
           item.clutterScore,item.informationScore,item.hasTextOverlay,item.hasWatermark,item.width,item.height,
           item.visualFeedback,item.modelConfidence,modelName],
        );
      }
      await client.query("COMMIT");
      return {saved:photos.length};
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }

  async listLatestPhotoCohort(limit=200):Promise<Array<Record<string,unknown>>> {
    const result=await this.db.query(
      `SELECT l.id AS listing_id,s.id AS snapshot_id,s.city,s.district,s.residential_complex,s.property_type,s.rooms,s.area_sqm,s.price_rub,
       s.search_query,s.search_position,s.observed_at,
       (SELECT max(p.analyzed_at) FROM competitor_listing_photo_observations p WHERE p.snapshot_id=s.id) AS photo_captured_at,
       COALESCE((SELECT json_agg(json_build_object(
         'position',p.position,'fileName',p.file_name,'sha256',p.sha256,'scene',p.scene,
         'qualityScore',p.quality_score,'brightnessScore',p.brightness_score,'clutterScore',p.clutter_score,
         'informationScore',p.information_score,'hasTextOverlay',p.has_text_overlay,'hasWatermark',p.has_watermark,
         'width',p.width,'height',p.height,'visualFeedback',p.visual_feedback,'modelConfidence',p.model_confidence
       ) ORDER BY p.position) FROM competitor_listing_photo_observations p WHERE p.snapshot_id=s.id),'[]'::json) AS photos
       FROM competitor_listings l
       JOIN LATERAL(SELECT * FROM competitor_listing_snapshots x WHERE x.competitor_listing_id=l.id
         ORDER BY x.observed_at DESC,x.id DESC LIMIT 1)s ON true
       ORDER BY s.observed_at DESC LIMIT $1`,
      [Math.max(1,Math.min(200,Math.trunc(limit)))],
    );
    return result.rows.map(row=>{
      const rawPhotos=row.photos;
      const photos=Array.isArray(rawPhotos)?rawPhotos:typeof rawPhotos==="string"?JSON.parse(rawPhotos) as unknown[]:[];
      return {listingId:String(row.listing_id),snapshotId:String(row.snapshot_id),city:row.city??null,district:row.district??null,
        residentialComplex:row.residential_complex??null,propertyType:row.property_type??null,rooms:row.rooms==null?null:Number(row.rooms),
        areaSqm:row.area_sqm==null?null:Number(row.area_sqm),priceRub:row.price_rub==null?null:Number(row.price_rub),searchQuery:row.search_query??null,
        searchPosition:row.search_position==null?null:Number(row.search_position),
        observedAt:new Date(String(row.observed_at)).toISOString(),photoCapturedAt:row.photo_captured_at?new Date(String(row.photo_captured_at)).toISOString():null,photos};
    });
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
