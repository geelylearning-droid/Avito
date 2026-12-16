BEGIN;
ALTER TABLE listing_media
  ADD COLUMN IF NOT EXISTS photo_role text;

ALTER TABLE listing_media
  DROP CONSTRAINT IF EXISTS listing_media_photo_role_check;

ALTER TABLE listing_media
  ADD CONSTRAINT listing_media_photo_role_check
  CHECK (photo_role IS NULL OR photo_role IN (
    'COVER_CANDIDATE','FLOORPLAN','LIVING_ROOM','KITCHEN','BEDROOM','BATHROOM',
    'VIEW','BUILDING','YARD','ENTRANCE','PARKING','INFRASTRUCTURE','MAP','OTHER'
  ));
COMMIT;
