BEGIN;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS visual_feedback text;
COMMIT;
