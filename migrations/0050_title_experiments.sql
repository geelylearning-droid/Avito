BEGIN;

CREATE TABLE IF NOT EXISTS title_experiments (
  id text PRIMARY KEY,
  seed text NOT NULL,
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','EVALUATED','CANCELLED')),
  plan jsonb NOT NULL,
  evaluation jsonb,
  planned_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  evaluated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'PLANNED' AND started_at IS NULL) OR status <> 'PLANNED'),
  CHECK ((status = 'EVALUATED' AND evaluated_at IS NOT NULL AND evaluation IS NOT NULL) OR status <> 'EVALUATED')
);

CREATE TABLE IF NOT EXISTS title_experiment_assignments (
  experiment_id text NOT NULL REFERENCES title_experiments(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE RESTRICT,
  pair_id text NOT NULL,
  stratum text NOT NULL,
  arm text NOT NULL CHECK (arm IN ('CONTROL','VARIANT')),
  content_version_id uuid NOT NULL REFERENCES content_versions(id) ON DELETE RESTRICT,
  title text NOT NULL,
  PRIMARY KEY (experiment_id, listing_id),
  UNIQUE (experiment_id, pair_id, arm)
);
CREATE INDEX IF NOT EXISTS title_experiment_assignments_listing_idx
  ON title_experiment_assignments(listing_id, experiment_id);

CREATE TABLE IF NOT EXISTS title_experiment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  experiment_id text NOT NULL REFERENCES title_experiments(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('PLAN_CREATED','STARTED','EVALUATION_ATTEMPT','EVALUATED','CANCELLED')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS title_experiment_events_history_idx
  ON title_experiment_events(experiment_id, occurred_at, id);

COMMIT;
