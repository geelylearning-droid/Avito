BEGIN;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS scene text;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS has_text_overlay boolean;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS has_watermark boolean;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS attractiveness_score double precision;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS information_score double precision;
COMMIT;
