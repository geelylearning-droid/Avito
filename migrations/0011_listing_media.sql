BEGIN;
CREATE TABLE IF NOT EXISTS listing_media (
  id uuid PRIMARY KEY,
  listing_id uuid NOT NULL,
  position integer NOT NULL,
  kind text NOT NULL,
  width integer,
  height integer,
  quality_score double precision,
  brightness_score double precision,
  clutter_score double precision,
  source_url text,
  captured_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS listing_media_listing_position_idx ON listing_media(listing_id,position);
COMMIT;
