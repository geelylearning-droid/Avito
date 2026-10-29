BEGIN;

ALTER TABLE outcomes
  ADD COLUMN IF NOT EXISTS learning_eligible boolean NOT NULL DEFAULT false;

COMMIT;
