BEGIN;
ALTER TABLE promotion_rank_observations
  ADD COLUMN IF NOT EXISTS avito_quote_kopecks bigint
  CHECK (avito_quote_kopecks IS NULL OR avito_quote_kopecks >= 0);
COMMIT;
