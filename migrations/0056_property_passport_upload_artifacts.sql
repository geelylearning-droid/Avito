BEGIN;

CREATE TABLE IF NOT EXISTS property_passport_upload_artifacts (
  artifact_id text PRIMARY KEY CHECK (length(artifact_id) BETWEEN 1 AND 160),
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  source_id text NOT NULL,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 255),
  media_type text NOT NULL CHECK (
    media_type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 5242880),
  content bytea NOT NULL,
  uploaded_by text NOT NULL CHECK (length(uploaded_by) BETWEEN 1 AND 160),
  uploaded_at timestamptz NOT NULL,
  PRIMARY KEY (artifact_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  CHECK (octet_length(content) = byte_size)
);

CREATE INDEX IF NOT EXISTS property_passport_upload_artifacts_passport_idx
  ON property_passport_upload_artifacts(passport_id, passport_version);

DROP TRIGGER IF EXISTS property_passport_upload_artifacts_immutable ON property_passport_upload_artifacts;
CREATE TRIGGER property_passport_upload_artifacts_immutable
BEFORE UPDATE OR DELETE ON property_passport_upload_artifacts
FOR EACH ROW EXECUTE FUNCTION reject_property_passport_mutation();

COMMIT;
