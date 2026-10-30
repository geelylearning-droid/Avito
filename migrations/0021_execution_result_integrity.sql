BEGIN;

ALTER TABLE execution_records
  ADD CONSTRAINT execution_records_result_allowed
    CHECK (result IN ('IN_PROGRESS','UNCERTAIN','SUCCEEDED','FAILED','CANCELLED'));

COMMIT;
