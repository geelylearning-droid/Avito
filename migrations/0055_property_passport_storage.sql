BEGIN;

CREATE TABLE IF NOT EXISTS property_passport_versions (
  version_id text NOT NULL UNIQUE CHECK (length(version_id) BETWEEN 1 AND 160),
  passport_id text NOT NULL CHECK (length(passport_id) BETWEEN 1 AND 160),
  version integer NOT NULL CHECK (version >= 1),
  status text NOT NULL CHECK (status IN ('DRAFT','APPROVED','SUPERSEDED')),
  snapshot jsonb NOT NULL,
  created_at timestamptz NOT NULL,
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 160),
  approved_by text,
  approved_at timestamptz,
  PRIMARY KEY (passport_id, version),
  CHECK (
    (status = 'DRAFT' AND approved_by IS NULL AND approved_at IS NULL)
    OR
    (status IN ('APPROVED','SUPERSEDED') AND approved_by IS NOT NULL AND approved_at IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS property_passport_versions_created_idx
  ON property_passport_versions(passport_id, version DESC);

CREATE TABLE IF NOT EXISTS property_source_artifacts (
  artifact_id text NOT NULL CHECK (length(artifact_id) BETWEEN 1 AND 160),
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  source_id text NOT NULL,
  url text NOT NULL CHECK (url ~ '^https?://'),
  media_type text NOT NULL CHECK (media_type IN ('text/html','application/xhtml+xml')),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 2097152),
  content bytea NOT NULL,
  captured_at timestamptz NOT NULL,
  PRIMARY KEY (artifact_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  CHECK (octet_length(content) = byte_size)
);
CREATE INDEX IF NOT EXISTS property_source_artifacts_passport_idx
  ON property_source_artifacts(passport_id, passport_version);

CREATE OR REPLACE FUNCTION reject_property_passport_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Property passport versions and source artifacts are append-only';
END;
$$;

DROP TRIGGER IF EXISTS property_passport_versions_immutable ON property_passport_versions;
CREATE TRIGGER property_passport_versions_immutable
BEFORE UPDATE OR DELETE ON property_passport_versions
FOR EACH ROW EXECUTE FUNCTION reject_property_passport_mutation();

DROP TRIGGER IF EXISTS property_source_artifacts_immutable ON property_source_artifacts;
CREATE TRIGGER property_source_artifacts_immutable
BEFORE UPDATE OR DELETE ON property_source_artifacts
FOR EACH ROW EXECUTE FUNCTION reject_property_passport_mutation();

COMMIT;
