BEGIN;
ALTER TABLE listing_media
  ADD COLUMN IF NOT EXISTS original_name text,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS byte_size bigint,
  ADD COLUMN IF NOT EXISTS sha256 text,
  ADD COLUMN IF NOT EXISTS storage_key text;

CREATE INDEX IF NOT EXISTS listing_media_sha256_idx
  ON listing_media(sha256) WHERE sha256 IS NOT NULL;
CREATE INDEX IF NOT EXISTS listing_media_property_capture_idx
  ON listing_media(listing_id,captured_at DESC);
COMMIT;
