BEGIN;

ALTER TABLE newbuild_batch_runs
  ADD COLUMN IF NOT EXISTS generation_context jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE newbuild_batch_runs
  ADD CONSTRAINT newbuild_batch_generation_context_object
  CHECK (jsonb_typeof(generation_context) = 'object');

COMMIT;
