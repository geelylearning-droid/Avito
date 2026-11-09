BEGIN;
ALTER TABLE listing_media
  ALTER COLUMN listing_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS property_id uuid,
  ADD COLUMN IF NOT EXISTS width integer,
  ADD COLUMN IF NOT EXISTS height integer,
  ADD COLUMN IF NOT EXISTS quality_score double precision,
  ADD COLUMN IF NOT EXISTS brightness_score double precision,
  ADD COLUMN IF NOT EXISTS clutter_score double precision,
  ADD COLUMN IF NOT EXISTS original_name text,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS byte_size bigint,
  ADD COLUMN IF NOT EXISTS sha256 text,
  ADD COLUMN IF NOT EXISTS storage_key text;

CREATE INDEX IF NOT EXISTS listing_media_sha256_idx
  ON listing_media(sha256) WHERE sha256 IS NOT NULL;
CREATE INDEX IF NOT EXISTS listing_media_property_capture_idx
  ON listing_media(property_id,captured_at DESC) WHERE property_id IS NOT NULL;
COMMIT;
