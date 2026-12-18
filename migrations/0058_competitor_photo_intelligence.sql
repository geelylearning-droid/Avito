BEGIN;

ALTER TABLE competitor_listing_media
  ADD COLUMN IF NOT EXISTS analysis_status text NOT NULL DEFAULT 'PENDING'
    CHECK (analysis_status IN ('PENDING', 'COMPLETED', 'FAILED', 'SKIPPED')),
  ADD COLUMN IF NOT EXISTS room_type text,
  ADD COLUMN IF NOT EXISTS scene text,
  ADD COLUMN IF NOT EXISTS visual_quality_score double precision,
  ADD COLUMN IF NOT EXISTS brightness_score double precision,
  ADD COLUMN IF NOT EXISTS clutter_score double precision,
  ADD COLUMN IF NOT EXISTS attractiveness_score double precision,
  ADD COLUMN IF NOT EXISTS information_score double precision,
  ADD COLUMN IF NOT EXISTS has_text_overlay boolean,
  ADD COLUMN IF NOT EXISTS has_watermark boolean,
  ADD COLUMN IF NOT EXISTS visual_feedback text,
  ADD COLUMN IF NOT EXISTS analysis_model text,
  ADD COLUMN IF NOT EXISTS analyzed_at timestamptz,
  ADD COLUMN IF NOT EXISTS analysis_error text;

ALTER TABLE competitor_listing_media
  ADD CONSTRAINT competitor_listing_media_room_type_check
    CHECK (room_type IS NULL OR room_type IN (
      'LIVING_ROOM', 'KITCHEN', 'BEDROOM', 'BATHROOM', 'FLOORPLAN',
      'EXTERIOR', 'VIEW', 'BUILDING', 'ENTRANCE', 'BALCONY',
      'PARKING', 'YARD', 'INFRASTRUCTURE', 'OTHER'
    )),
  ADD CONSTRAINT competitor_listing_media_scene_check
    CHECK (scene IS NULL OR scene IN ('INTERIOR', 'EXTERIOR', 'FLOORPLAN', 'OTHER')),
  ADD CONSTRAINT competitor_listing_media_visual_scores_check
    CHECK (
      (visual_quality_score IS NULL OR visual_quality_score BETWEEN 0 AND 1) AND
      (brightness_score IS NULL OR brightness_score BETWEEN 0 AND 1) AND
      (clutter_score IS NULL OR clutter_score BETWEEN 0 AND 1) AND
      (attractiveness_score IS NULL OR attractiveness_score BETWEEN 0 AND 1) AND
      (information_score IS NULL OR information_score BETWEEN 0 AND 1)
    );

CREATE INDEX IF NOT EXISTS competitor_listing_media_analysis_idx
  ON competitor_listing_media(gallery_id, analysis_status, position);

COMMIT;
