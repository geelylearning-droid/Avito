BEGIN;

CREATE TABLE IF NOT EXISTS competitor_listing_photo_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES competitor_listing_snapshots(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 40),
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 160),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  scene text NOT NULL CHECK (scene IN (
    'LIVING_ROOM','KITCHEN','BEDROOM','BATHROOM','FLOORPLAN','BUILDING',
    'ENTRANCE','YARD','VIEW','PARKING','INFRASTRUCTURE','MAP','OTHER'
  )),
  quality_score numeric(5,4) NOT NULL CHECK (quality_score BETWEEN 0 AND 1),
  brightness_score numeric(5,4) NOT NULL CHECK (brightness_score BETWEEN 0 AND 1),
  clutter_score numeric(5,4) NOT NULL CHECK (clutter_score BETWEEN 0 AND 1),
  information_score numeric(5,4) NOT NULL CHECK (information_score BETWEEN 0 AND 1),
  has_text_overlay boolean NOT NULL,
  has_watermark boolean NOT NULL,
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  visual_feedback text NOT NULL DEFAULT '',
  model_confidence numeric(5,4) NOT NULL CHECK (model_confidence BETWEEN 0 AND 1),
  model_name text NOT NULL,
  analyzed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(snapshot_id, position),
  UNIQUE(snapshot_id, sha256)
);

CREATE INDEX IF NOT EXISTS competitor_photo_snapshot_position_idx
  ON competitor_listing_photo_observations(snapshot_id, position);

CREATE OR REPLACE FUNCTION reject_competitor_photo_observation_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Competitor photo observations are append-only';
END;
$$;
DROP TRIGGER IF EXISTS competitor_photo_observations_immutable ON competitor_listing_photo_observations;
CREATE TRIGGER competitor_photo_observations_immutable
BEFORE UPDATE OR DELETE ON competitor_listing_photo_observations
FOR EACH ROW EXECUTE FUNCTION reject_competitor_photo_observation_mutation();

COMMIT;
