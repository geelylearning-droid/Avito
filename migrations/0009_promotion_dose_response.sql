BEGIN;
CREATE TABLE promotion_dose_experiments (
  id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decisions(id),
  scope_key text,
  target_spends_kopecks jsonb NOT NULL,
  measurement_starts_at timestamptz NOT NULL,
  measurement_ends_at timestamptz NOT NULL,
  minimum_listings_per_arm integer NOT NULL CHECK (minimum_listings_per_arm >= 10),
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','INSUFFICIENT_DATA','VALIDATED','REJECTED')),
  created_at timestamptz NOT NULL,
  CHECK (measurement_ends_at > measurement_starts_at)
);
CREATE TABLE promotion_dose_assignments (
  experiment_id uuid NOT NULL REFERENCES promotion_dose_experiments(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','LOW','MEDIUM','HIGH')),
  target_spend_kopecks bigint NOT NULL CHECK (target_spend_kopecks >= 0),
  assigned_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, listing_id)
);
CREATE INDEX promotion_dose_assignments_arm_idx ON promotion_dose_assignments(experiment_id, arm);
CREATE TABLE promotion_dose_observations (
  experiment_id uuid NOT NULL REFERENCES promotion_dose_experiments(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','LOW','MEDIUM','HIGH')),
  spend_kopecks bigint NOT NULL CHECK (spend_kopecks >= 0),
  impressions bigint NOT NULL CHECK (impressions >= 0),
  margin_kopecks bigint NOT NULL,
  observed_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, listing_id, observed_at)
);
CREATE INDEX promotion_dose_observations_lookup_idx ON promotion_dose_observations(experiment_id, listing_id, observed_at);
CREATE TABLE promotion_dose_evaluations (
  experiment_id uuid PRIMARY KEY REFERENCES promotion_dose_experiments(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('INSUFFICIENT_DATA','VALIDATED','REJECTED')),
  confidence text NOT NULL CHECK (confidence IN ('INSUFFICIENT_DATA','MEDIUM','HIGH')),
  curve jsonb NOT NULL,
  evaluated_at timestamptz NOT NULL
);
COMMIT;