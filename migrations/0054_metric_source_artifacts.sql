BEGIN;

CREATE TABLE IF NOT EXISTS description_metric_source_artifacts (
  id uuid PRIMARY KEY,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  media_type text NOT NULL CHECK (media_type = 'text/csv'),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  content bytea NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (octet_length(content) = byte_size)
);
CREATE INDEX IF NOT EXISTS description_metric_source_artifacts_uploaded_idx
  ON description_metric_source_artifacts(uploaded_at DESC);

CREATE OR REPLACE FUNCTION reject_metric_source_artifact_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Metric source artifacts are append-only';
END;
$$;

DROP TRIGGER IF EXISTS description_metric_source_artifacts_immutable ON description_metric_source_artifacts;
CREATE TRIGGER description_metric_source_artifacts_immutable
BEFORE UPDATE OR DELETE ON description_metric_source_artifacts
FOR EACH ROW EXECUTE FUNCTION reject_metric_source_artifact_mutation();

COMMIT;
