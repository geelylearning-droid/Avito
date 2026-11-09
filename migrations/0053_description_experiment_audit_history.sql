BEGIN;

CREATE TABLE IF NOT EXISTS description_experiment_evaluations (
  id uuid PRIMARY KEY,
  experiment_id text NOT NULL REFERENCES description_experiments(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('NOT_EVALUABLE','OBSERVATION_ONLY')),
  evaluated_at timestamptz NOT NULL DEFAULT now(),
  input_sha256 char(64) NOT NULL,
  snapshot_count integer NOT NULL CHECK (snapshot_count >= 0),
  result jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS description_experiment_evaluations_history_idx
  ON description_experiment_evaluations(experiment_id,evaluated_at DESC,id);

CREATE TABLE IF NOT EXISTS description_experiment_metric_snapshots (
  id uuid PRIMARY KEY,
  evaluation_id uuid NOT NULL REFERENCES description_experiment_evaluations(id) ON DELETE RESTRICT,
  ordinal integer NOT NULL CHECK (ordinal >= 0),
  listing_id text,
  source text,
  snapshot jsonb NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(evaluation_id,ordinal)
);
CREATE INDEX IF NOT EXISTS description_experiment_metric_snapshots_evaluation_idx
  ON description_experiment_metric_snapshots(evaluation_id,ordinal);

CREATE OR REPLACE FUNCTION reject_description_experiment_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Description experiment audit records are append-only';
END;
$$;

DROP TRIGGER IF EXISTS description_experiment_evaluations_immutable ON description_experiment_evaluations;
CREATE TRIGGER description_experiment_evaluations_immutable
BEFORE UPDATE OR DELETE ON description_experiment_evaluations
FOR EACH ROW EXECUTE FUNCTION reject_description_experiment_audit_mutation();

DROP TRIGGER IF EXISTS description_experiment_snapshots_immutable ON description_experiment_metric_snapshots;
CREATE TRIGGER description_experiment_snapshots_immutable
BEFORE UPDATE OR DELETE ON description_experiment_metric_snapshots
FOR EACH ROW EXECUTE FUNCTION reject_description_experiment_audit_mutation();

COMMIT;
