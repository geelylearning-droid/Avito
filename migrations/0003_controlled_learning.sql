BEGIN;

ALTER TABLE outcomes
  DROP CONSTRAINT IF EXISTS outcomes_causal_claim_allowed_check;

ALTER TABLE outcomes
  ADD COLUMN IF NOT EXISTS learning_eligible boolean NOT NULL DEFAULT false;

ALTER TABLE outcomes
  ADD CONSTRAINT outcomes_learning_requires_causal
  CHECK (NOT learning_eligible OR causal_claim_allowed);

CREATE TABLE IF NOT EXISTS experiment_assignments (
  experiment_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','TREATMENT')),
  variant_id uuid NOT NULL,
  assigned_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, unit_id)
);

CREATE TABLE IF NOT EXISTS experiment_exposures (
  experiment_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','TREATMENT')),
  variant_id uuid NOT NULL,
  exposed_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, unit_id, exposed_at)
);

CREATE INDEX IF NOT EXISTS experiment_exposures_experiment_idx
  ON experiment_exposures(experiment_id, exposed_at);

COMMIT;
