BEGIN;
ALTER TABLE listing_work_states
  DROP CONSTRAINT IF EXISTS listing_work_states_status_check;
ALTER TABLE listing_work_states
  ADD CONSTRAINT listing_work_states_status_check
  CHECK (status IN (
    'OBSERVING','ACTION_REQUIRED','EXPERIMENT_PLANNED','EXPERIMENT_RUNNING',
    'WAITING_FOR_DATA','RESOLVED','NEXT_HYPOTHESIS','ANALYSIS_FAILED'
  ));
COMMIT;
