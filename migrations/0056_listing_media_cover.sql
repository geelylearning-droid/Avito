BEGIN;
ALTER TABLE listing_media
  ADD COLUMN IF NOT EXISTS is_cover boolean NOT NULL DEFAULT FALSE;

CREATE UNIQUE INDEX IF NOT EXISTS listing_media_one_cover_per_property_idx
  ON listing_media(property_id)
  WHERE property_id IS NOT NULL AND is_cover = TRUE;
COMMIT;
