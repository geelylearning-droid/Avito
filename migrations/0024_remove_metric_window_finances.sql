BEGIN;

ALTER TABLE metric_windows
  DROP COLUMN IF EXISTS revenue_kopecks;

COMMIT;
