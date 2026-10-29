BEGIN;

ALTER TABLE execution_records DROP CONSTRAINT IF EXISTS execution_records_result_check;
ALTER TABLE execution_records ADD CONSTRAINT execution_records_result_check
  CHECK (result IN ('IN_PROGRESS','SUCCEEDED','FAILED','UNCERTAIN','CANCELLED'));

COMMIT;
