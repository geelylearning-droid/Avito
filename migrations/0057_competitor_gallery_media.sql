BEGIN;

CREATE TABLE IF NOT EXISTS competitor_listing_galleries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competitor_listing_id uuid NOT NULL REFERENCES competitor_listings(id) ON DELETE CASCADE,
  observed_at timestamptz NOT NULL DEFAULT now(),
  capture_method text NOT NULL DEFAULT 'MANUAL_UPLOAD'
    CHECK (capture_method IN ('MANUAL_UPLOAD', 'APPROVED_SOURCE')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS competitor_listing_galleries_listing_time_idx
  ON competitor_listing_galleries(competitor_listing_id, observed_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS competitor_listing_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gallery_id uuid NOT NULL REFERENCES competitor_listing_galleries(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position > 0),
  original_name text NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  byte_size bigint NOT NULL CHECK (byte_size > 0 AND byte_size <= 4194304),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  storage_key text NOT NULL,
  is_cover boolean NOT NULL DEFAULT FALSE,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (gallery_id, position),
  UNIQUE (gallery_id, sha256)
);

CREATE UNIQUE INDEX IF NOT EXISTS competitor_listing_media_one_cover_idx
  ON competitor_listing_media(gallery_id)
  WHERE is_cover = TRUE;

CREATE INDEX IF NOT EXISTS competitor_listing_media_gallery_position_idx
  ON competitor_listing_media(gallery_id, position);

COMMIT;
