BEGIN;

ALTER TABLE promotion_patterns
  ADD COLUMN IF NOT EXISTS causal_eligible boolean NOT NULL DEFAULT false;

COMMIT;
