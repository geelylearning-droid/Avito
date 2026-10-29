BEGIN;
CREATE TABLE IF NOT EXISTS listing_work_states (
  listing_id uuid PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('OBSERVING','ACTION_REQUIRED','EXPERIMENT_PLANNED','EXPERIMENT_RUNNING','WAITING_FOR_DATA','RESOLVED','NEXT_HYPOTHESIS')),
  experiment_id uuid,
  note text,
  updated_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS listing_work_states_status_idx ON listing_work_states(status);
COMMIT;
