BEGIN;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS analysis_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS last_analysis_error text;
ALTER TABLE listing_media ADD COLUMN IF NOT EXISTS last_analysis_at timestamptz;
COMMIT;
