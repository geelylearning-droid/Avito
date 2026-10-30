BEGIN;

CREATE TABLE promotion_experiments (
  id uuid PRIMARY KEY,
  action_plan_id uuid NOT NULL REFERENCES action_plans(id),
  decision_id uuid NOT NULL REFERENCES decisions(id),
  treatment_listing_ids uuid[] NOT NULL,
  control_listing_ids uuid[] NOT NULL,
  scope_key text,
  primary_metric text NOT NULL CHECK (primary_metric = 'MARGIN_PER_RUBLE'),
  expected_direction text NOT NULL CHECK (expected_direction = 'INCREASE'),
  minimum_relative_lift double precision NOT NULL CHECK (minimum_relative_lift > 0),
  measurement_starts_at timestamptz NOT NULL,
  measurement_ends_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','COMPLETED','INSUFFICIENT_DATA','VALIDATED','REJECTED','STALE')),
  created_at timestamptz NOT NULL,
  CHECK (measurement_ends_at > measurement_starts_at),
  CHECK (cardinality(treatment_listing_ids) > 0),
  CHECK (cardinality(control_listing_ids) > 0)
);

CREATE INDEX promotion_experiments_status_idx ON promotion_experiments(status);
CREATE INDEX promotion_experiments_scope_idx ON promotion_experiments(scope_key);

CREATE TABLE promotion_experiment_observations (
  experiment_id uuid NOT NULL REFERENCES promotion_experiments(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL,
  observation_group text NOT NULL CHECK (observation_group IN ('TREATMENT','CONTROL')),
  spend_kopecks bigint NOT NULL CHECK (spend_kopecks >= 0),
  margin_kopecks bigint NOT NULL CHECK (margin_kopecks >= 0),
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, listing_id, observed_at)
);

CREATE INDEX promotion_observations_experiment_listing_idx
  ON promotion_experiment_observations(experiment_id, listing_id, observed_at);

CREATE TABLE promotion_experiment_evaluations (
  experiment_id uuid PRIMARY KEY REFERENCES promotion_experiments(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','COMPLETED','INSUFFICIENT_DATA','VALIDATED','REJECTED','STALE')),
  confidence text NOT NULL CHECK (confidence IN ('INSUFFICIENT_DATA','LOW','MEDIUM','HIGH')),
  treatment_mean_margin_per_ruble double precision,
  control_mean_margin_per_ruble double precision,
  relative_lift double precision,
  actual_treatment_romi double precision,
  actual_control_romi double precision,
  p_value double precision,
  sample_size jsonb NOT NULL,
  evidence jsonb NOT NULL,
  evaluated_at timestamptz NOT NULL
);

CREATE TABLE promotion_patterns (
  id uuid PRIMARY KEY,
  source_experiment_id uuid NOT NULL REFERENCES promotion_experiments(id),
  scope_key text,
  statement text NOT NULL,
  status text NOT NULL CHECK (status IN ('INSUFFICIENT_DATA','CORRELATION','HYPOTHESIS','VALIDATED','REJECTED','STALE')),
  effect double precision NOT NULL,
  confidence text NOT NULL CHECK (confidence IN ('INSUFFICIENT_DATA','LOW','MEDIUM','HIGH')),
  sample jsonb NOT NULL,
  observed_at timestamptz NOT NULL,
  validated_at timestamptz,
  stale_after timestamptz,
  limitations jsonb NOT NULL,
  UNIQUE (source_experiment_id)
);

CREATE INDEX promotion_patterns_active_idx
  ON promotion_patterns(status, confidence, stale_after);

CREATE INDEX promotion_patterns_scope_idx
  ON promotion_patterns(scope_key);

COMMIT;
