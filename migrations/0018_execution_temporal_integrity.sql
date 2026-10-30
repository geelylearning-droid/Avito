BEGIN;

ALTER TABLE execution_records
  ADD CONSTRAINT execution_records_completed_after_started
    CHECK (completed_at IS NULL OR completed_at >= started_at),
  ADD CONSTRAINT execution_records_reconciled_after_started
    CHECK (reconciled_at IS NULL OR reconciled_at >= started_at),
  ADD CONSTRAINT execution_records_reconciled_after_completed
    CHECK (reconciled_at IS NULL OR completed_at IS NULL OR reconciled_at >= completed_at),
  ADD CONSTRAINT execution_records_state_timestamps_consistent
    CHECK (
      (result='IN_PROGRESS' AND completed_at IS NULL AND reconciled_at IS NULL)
      OR (result='UNCERTAIN' AND completed_at IS NULL AND reconciled_at IS NULL)
      OR (result IN ('SUCCEEDED','FAILED','CANCELLED') AND completed_at IS NOT NULL)
    );

COMMIT;
