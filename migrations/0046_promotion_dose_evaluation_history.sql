BEGIN;

CREATE TABLE promotion_dose_evaluation_history (
  id bigserial PRIMARY KEY,
  experiment_id uuid NOT NULL REFERENCES promotion_dose_experiments(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('INSUFFICIENT_DATA','VALIDATED','REJECTED')),
  confidence text NOT NULL CHECK (confidence IN ('INSUFFICIENT_DATA','MEDIUM','HIGH')),
  curve jsonb NOT NULL,
  evaluated_at timestamptz NOT NULL,
  UNIQUE (experiment_id, evaluated_at)
);

CREATE INDEX promotion_dose_evaluation_history_timeline_idx
  ON promotion_dose_evaluation_history (experiment_id, evaluated_at DESC);

-- Preserve the latest evaluation that existed before this append-only history was introduced.
INSERT INTO promotion_dose_evaluation_history(experiment_id,status,confidence,curve,evaluated_at)
SELECT experiment_id,status,confidence,curve,evaluated_at
FROM promotion_dose_evaluations
ON CONFLICT (experiment_id,evaluated_at) DO NOTHING;

COMMIT;
