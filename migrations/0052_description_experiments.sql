BEGIN;
CREATE TABLE IF NOT EXISTS description_experiments (
  id text PRIMARY KEY,
  seed text NOT NULL,
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','CONTAMINATED','CLOSED','CANCELLED')),
  plan jsonb NOT NULL,
  planned_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status='PLANNED' AND started_at IS NULL) OR status<>'PLANNED'),
  CHECK ((status='CLOSED' AND closed_at IS NOT NULL) OR status<>'CLOSED')
);
CREATE TABLE IF NOT EXISTS description_experiment_assignments (
  experiment_id text NOT NULL REFERENCES description_experiments(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  pair_id text NOT NULL,
  stratum text NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','VARIANT')),
  content_version_id uuid NOT NULL REFERENCES content_versions(id) ON DELETE RESTRICT,
  description_hash text NOT NULL,
  baseline_snapshot jsonb NOT NULL,
  activated_assignment_id uuid REFERENCES listing_content_assignments(id) ON DELETE RESTRICT,
  activated_at timestamptz,
  PRIMARY KEY (experiment_id,listing_id),
  UNIQUE (experiment_id,pair_id,arm)
);
CREATE INDEX IF NOT EXISTS description_experiment_assignments_listing_idx
  ON description_experiment_assignments(listing_id,experiment_id);
CREATE TABLE IF NOT EXISTS description_experiment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id text NOT NULL REFERENCES description_experiments(id) ON DELETE CASCADE,
  listing_id uuid REFERENCES listings(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('PLAN_CREATED','STARTED','CONFOUNDER_CHANGED','CLOSED','CANCELLED')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS description_experiment_events_history_idx
  ON description_experiment_events(experiment_id,occurred_at,id);
COMMIT;