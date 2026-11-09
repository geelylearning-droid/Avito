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
      "SELECT id,position,original_name,mime_type,byte_size,is_cover FROM competitor_listing_media WHERE gallery_id=$1 ORDER BY position ASC,id ASC",
      [gallery.id],
    );
    return {
      id: String(gallery.id),
      observedAt: new Date(String(gallery.observed_at)).toISOString(),
      photos: photos.rows.map(serializePhoto),
    };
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
