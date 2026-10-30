BEGIN;

-- Avito statistics for the same listing/source/evidence interval are snapshots
-- of one platform fact, not additive observations. Keep the latest capture.
DELETE FROM metric_windows older
USING metric_windows newer
WHERE older.listing_id = newer.listing_id
  AND older.source = newer.source
  AND older.window_from = newer.window_from
  AND older.window_to = newer.window_to
  AND (older.captured_at < newer.captured_at OR (older.captured_at = newer.captured_at AND older.id < newer.id));

ALTER TABLE metric_windows
  DROP CONSTRAINT IF EXISTS metric_windows_listing_id_source_window_from_window_to_captured_key;

ALTER TABLE metric_windows
  ADD CONSTRAINT metric_windows_listing_source_window_unique
  UNIQUE (listing_id, source, window_from, window_to);

COMMIT;
