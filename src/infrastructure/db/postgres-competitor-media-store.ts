interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}

interface DbPool {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<DbClient>;
}

export interface CompetitorGalleryPhotoInput {
  id: string;
  position: number;
  originalName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  byteSize: number;
  sha256: string;
  storageKey: string;
}

function serializePhoto(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    position: Number(row.position),
    originalName: String(row.original_name),
    mimeType: String(row.mime_type),
    byteSize: Number(row.byte_size),
    isCover: row.is_cover === true,
    analysisStatus: String(row.analysis_status ?? "PENDING"),
    roomType: row.room_type == null ? null : String(row.room_type),
    scene: row.scene == null ? null : String(row.scene),
    visualQualityScore: row.visual_quality_score == null ? null : Number(row.visual_quality_score),
    brightnessScore: row.brightness_score == null ? null : Number(row.brightness_score),
    clutterScore: row.clutter_score == null ? null : Number(row.clutter_score),
    attractivenessScore: row.attractiveness_score == null ? null : Number(row.attractiveness_score),
    informationScore: row.information_score == null ? null : Number(row.information_score),
    hasTextOverlay: row.has_text_overlay == null ? null : row.has_text_overlay === true,
    hasWatermark: row.has_watermark == null ? null : row.has_watermark === true,
    visualFeedback: row.visual_feedback == null ? null : String(row.visual_feedback),
    analysisError: row.analysis_error == null ? null : String(row.analysis_error),
    analyzedAt: row.analyzed_at == null ? null : new Date(String(row.analyzed_at)).toISOString(),
    url: "/api/competitor-photo-file/" + String(row.id),
  };
}

export class PostgresCompetitorMediaStore {
  constructor(private readonly db: DbPool) {}

  async saveGallery(
    competitorListingId: string,
    photos: CompetitorGalleryPhotoInput[],
  ): Promise<{ id: string; observedAt: string; count: number }> {
    if (photos.length < 1 || photos.length > 8) {
      throw new Error("В одной галерее должно быть от 1 до 8 фотографий");
    }
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const listing = await client.query(
        "SELECT id FROM competitor_listings WHERE id=$1 FOR UPDATE",
        [competitorListingId],
      );
      if (!listing.rows.length) throw new Error("Объявление конкурента не найдено");

      const created = await client.query(
        "INSERT INTO competitor_listing_galleries(competitor_listing_id,capture_method) VALUES($1,'MANUAL_UPLOAD') RETURNING id,observed_at",
        [competitorListingId],
      );
      const gallery = created.rows[0];
      if (!gallery) throw new Error("Не удалось создать галерею конкурента");

      for (const photo of photos) {
        await client.query(
          "INSERT INTO competitor_listing_media(id,gallery_id,position,original_name,mime_type,byte_size,sha256,storage_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
          [photo.id, gallery.id, photo.position, photo.originalName, photo.mimeType,
            photo.byteSize, photo.sha256, photo.storageKey],
        );
      }
      await client.query("COMMIT");
      return {
        id: String(gallery.id),
        observedAt: new Date(String(gallery.observed_at)).toISOString(),
        count: photos.length,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async getLatestGallery(competitorListingId: string): Promise<{
    id: string;
    observedAt: string;
    photos: ReturnType<typeof serializePhoto>[];
  } | null> {
    const result = await this.db.query(
      "SELECT id,observed_at FROM competitor_listing_galleries WHERE competitor_listing_id=$1 ORDER BY observed_at DESC,id DESC LIMIT 1",
      [competitorListingId],
    );
    const gallery = result.rows[0];
    if (!gallery) return null;

    const photos = await this.db.query(
      "SELECT id,position,original_name,mime_type,byte_size,is_cover,analysis_status,room_type,scene,visual_quality_score,brightness_score,clutter_score,attractiveness_score,information_score,has_text_overlay,has_watermark,visual_feedback,analysis_error,analyzed_at FROM competitor_listing_media WHERE gallery_id=$1 ORDER BY position ASC,id ASC",
      [gallery.id],
    );
    return {
      id: String(gallery.id),
      observedAt: new Date(String(gallery.observed_at)).toISOString(),
      photos: photos.rows.map(serializePhoto),
    };
  }


  async getLatestVisualObservations(limit = 2000): Promise<Array<{
    listingId: string; city: string | null; propertyType: string | null; rooms: number | null;
    district: string | null; areaSqm: number | null; priceRub: number | null; observedAt: string | null;
    photoId: string; position: number; isCover: boolean; analysisStatus: string;
    roomType: string | null; scene: string | null; visualQualityScore: number | null;
    brightnessScore: number | null; clutterScore: number | null; attractivenessScore: number | null;
    informationScore: number | null; hasTextOverlay: boolean | null; hasWatermark: boolean | null;
  }>> {
    const result = await this.db.query(
      `WITH latest_gallery AS (
         SELECT DISTINCT ON (competitor_listing_id) id,competitor_listing_id,observed_at
         FROM competitor_listing_galleries
         ORDER BY competitor_listing_id,observed_at DESC,id DESC
       ), latest_snapshot AS (
         SELECT DISTINCT ON (competitor_listing_id)
           competitor_listing_id,city,property_type,rooms,district,area_sqm,price_rub
         FROM competitor_listing_snapshots
         ORDER BY competitor_listing_id,observed_at DESC,id DESC
       )
       SELECT g.competitor_listing_id AS listing_id,s.city,s.property_type,s.rooms,s.district,
         s.area_sqm,s.price_rub,g.observed_at,m.id AS photo_id,m.position,m.is_cover,
         m.analysis_status,m.room_type,m.scene,m.visual_quality_score,m.brightness_score,
         m.clutter_score,m.attractiveness_score,m.information_score,m.has_text_overlay,m.has_watermark
       FROM latest_gallery g
       JOIN latest_snapshot s ON s.competitor_listing_id=g.competitor_listing_id
       JOIN competitor_listing_media m ON m.gallery_id=g.id
       ORDER BY g.observed_at DESC,g.competitor_listing_id,m.position
       LIMIT $1`,
      [Math.max(1, Math.min(10000, Math.floor(limit)))],
    );
    return result.rows.map(row => ({
      listingId:String(row.listing_id),city:row.city==null?null:String(row.city),
      propertyType:row.property_type==null?null:String(row.property_type),
      rooms:row.rooms==null?null:Number(row.rooms),district:row.district==null?null:String(row.district),
      areaSqm:row.area_sqm==null?null:Number(row.area_sqm),priceRub:row.price_rub==null?null:Number(row.price_rub),
      observedAt:row.observed_at==null?null:new Date(String(row.observed_at)).toISOString(),
      photoId:String(row.photo_id),position:Number(row.position),isCover:row.is_cover===true,
      analysisStatus:String(row.analysis_status??"PENDING"),roomType:row.room_type==null?null:String(row.room_type),
      scene:row.scene==null?null:String(row.scene),
      visualQualityScore:row.visual_quality_score==null?null:Number(row.visual_quality_score),
      brightnessScore:row.brightness_score==null?null:Number(row.brightness_score),
      clutterScore:row.clutter_score==null?null:Number(row.clutter_score),
      attractivenessScore:row.attractiveness_score==null?null:Number(row.attractiveness_score),
      informationScore:row.information_score==null?null:Number(row.information_score),
      hasTextOverlay:row.has_text_overlay==null?null:row.has_text_overlay===true,
      hasWatermark:row.has_watermark==null?null:row.has_watermark===true,
    }));
  }

  async getGalleryPhotosForAnalysis(galleryId: string): Promise<Array<{
    id: string;
    storageKey: string;
    mimeType: "image/jpeg" | "image/png" | "image/webp";
    analysisStatus: string;
  }>> {
    const result = await this.db.query(
      "SELECT id,storage_key,mime_type,analysis_status FROM competitor_listing_media WHERE gallery_id=$1 ORDER BY position ASC,id ASC",
      [galleryId],
    );
    return result.rows.map(row => ({
      id: String(row.id),
      storageKey: String(row.storage_key),
      mimeType: String(row.mime_type) as "image/jpeg" | "image/png" | "image/webp",
      analysisStatus: String(row.analysis_status ?? "PENDING"),
    }));
  }

  async savePhotoAssessment(
    photoId: string,
    assessment: {
      roomType: string;
      scene: string;
      visualQualityScore: number;
      brightnessScore: number;
      clutterScore: number;
      attractivenessScore: number;
      informationScore: number;
      hasTextOverlay: boolean;
      hasWatermark: boolean;
      visualFeedback: string;
      model: string;
    },
  ): Promise<void> {
    await this.db.query(
      "UPDATE competitor_listing_media SET analysis_status='COMPLETED',room_type=$2,scene=$3,visual_quality_score=$4,brightness_score=$5,clutter_score=$6,attractiveness_score=$7,information_score=$8,has_text_overlay=$9,has_watermark=$10,visual_feedback=$11,analysis_model=$12,analyzed_at=NOW(),analysis_error=NULL WHERE id=$1",
      [photoId,assessment.roomType,assessment.scene,assessment.visualQualityScore,
        assessment.brightnessScore,assessment.clutterScore,assessment.attractivenessScore,
        assessment.informationScore,assessment.hasTextOverlay,assessment.hasWatermark,
        assessment.visualFeedback,assessment.model],
    );
  }

  async markPhotoAnalysisFailed(photoId: string, message: string): Promise<void> {
    await this.db.query(
      "UPDATE competitor_listing_media SET analysis_status='FAILED',analysis_error=$2,analyzed_at=NOW() WHERE id=$1",
      [photoId,message.slice(0,1000)],
    );
  }

  async getPhotoFile(photoId: string): Promise<{ storageKey: string; mimeType: string } | null> {
    const result = await this.db.query(
      "SELECT storage_key,mime_type FROM competitor_listing_media WHERE id=$1",
      [photoId],
    );
    const row = result.rows[0];
    return row ? { storageKey: String(row.storage_key), mimeType: String(row.mime_type) } : null;
  }

  async reorderGallery(galleryId: string, photoIds: string[]): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const gallery = await client.query(
        "SELECT id FROM competitor_listing_galleries WHERE id=$1 FOR UPDATE",
        [galleryId],
      );
      if (!gallery.rows.length) {
        await client.query("ROLLBACK");
        return false;
      }
      const found = await client.query(
        "SELECT id FROM competitor_listing_media WHERE gallery_id=$1 FOR UPDATE",
        [galleryId],
      );
      const existingIds = new Set(found.rows.map(row => String(row.id)));
      if (found.rows.length !== photoIds.length || photoIds.some(id => !existingIds.has(id))) {
        await client.query("ROLLBACK");
        return false;
      }
      await client.query(
        "UPDATE competitor_listing_media SET position=position+100000 WHERE gallery_id=$1",
        [galleryId],
      );
      for (let index = 0; index < photoIds.length; index++) {
        await client.query(
          "UPDATE competitor_listing_media SET position=$3 WHERE gallery_id=$1 AND id=$2",
          [galleryId, photoIds[index], index + 1],
        );
      }
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async selectCover(galleryId: string, photoId: string): Promise<boolean> {
    const client = await this.db.connect();
    try {
      await client.query("BEGIN");
      const found = await client.query(
        "SELECT id FROM competitor_listing_media WHERE gallery_id=$1 AND id=$2 FOR UPDATE",
        [galleryId, photoId],
      );
      if (!found.rows.length) {
        await client.query("ROLLBACK");
        return false;
      }
      await client.query(
        "UPDATE competitor_listing_media SET is_cover=FALSE WHERE gallery_id=$1",
        [galleryId],
      );
      await client.query(
        "UPDATE competitor_listing_media SET is_cover=TRUE WHERE gallery_id=$1 AND id=$2",
        [galleryId, photoId],
      );
      await client.query("COMMIT");
      return true;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }
}
