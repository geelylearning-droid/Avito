BEGIN;

-- Queryable, version-scoped projection of the canonical immutable JSON snapshot.
-- The snapshot remains the source of truth; these rows are an indexed relational read model.
CREATE TABLE IF NOT EXISTS property_passport_subjects (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  subject_scope text NOT NULL CHECK (subject_scope IN ('COMPLEX','BUILDING','LOT')),
  subject_id text NOT NULL CHECK (length(subject_id) BETWEEN 1 AND 160),
  parent_scope text CHECK (parent_scope IN ('COMPLEX','BUILDING')),
  parent_subject_id text,
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 500),
  city text,
  unit_reference text,
  PRIMARY KEY (passport_id, passport_version, subject_scope, subject_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  CHECK (
    (subject_scope='COMPLEX' AND parent_scope IS NULL AND parent_subject_id IS NULL)
    OR (subject_scope='BUILDING' AND parent_scope='COMPLEX' AND parent_subject_id IS NOT NULL)
    OR (subject_scope='LOT' AND parent_scope='BUILDING' AND parent_subject_id IS NOT NULL)
  )
);
CREATE INDEX IF NOT EXISTS property_passport_subjects_parent_idx
  ON property_passport_subjects(passport_id, passport_version, parent_scope, parent_subject_id);

CREATE TABLE IF NOT EXISTS property_passport_sources (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  source_id text NOT NULL CHECK (length(source_id) BETWEEN 1 AND 160),
  kind text NOT NULL,
  authority text NOT NULL,
  evidence_class text NOT NULL CHECK (evidence_class IN ('A','B','C','D','E')),
  title text NOT NULL,
  url text,
  access_status text NOT NULL CHECK (access_status IN ('ALLOWED','RESTRICTED','UNKNOWN')),
  registered_at timestamptz NOT NULL,
  PRIMARY KEY (passport_id, passport_version, source_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version)
);
CREATE INDEX IF NOT EXISTS property_passport_sources_authority_idx
  ON property_passport_sources(passport_id, passport_version, authority, evidence_class);

CREATE TABLE IF NOT EXISTS property_passport_artifacts (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  artifact_id text NOT NULL CHECK (length(artifact_id) BETWEEN 1 AND 160),
  source_id text NOT NULL,
  url text,
  storage_ref text,
  media_type text NOT NULL,
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-fA-F0-9]{64}$'),
  byte_size integer NOT NULL CHECK (byte_size >= 0),
  captured_at timestamptz NOT NULL,
  PRIMARY KEY (passport_id, passport_version, artifact_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  FOREIGN KEY (passport_id, passport_version, source_id)
    REFERENCES property_passport_sources(passport_id, passport_version, source_id),
  CHECK ((url IS NOT NULL AND storage_ref IS NULL) OR (url IS NULL AND storage_ref IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS property_passport_artifacts_source_idx
  ON property_passport_artifacts(passport_id, passport_version, source_id);

CREATE TABLE IF NOT EXISTS property_passport_evidence (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  evidence_id text NOT NULL CHECK (length(evidence_id) BETWEEN 1 AND 160),
  source_id text NOT NULL,
  artifact_id text,
  locator_kind text NOT NULL,
  locator text NOT NULL,
  excerpt text,
  PRIMARY KEY (passport_id, passport_version, evidence_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  FOREIGN KEY (passport_id, passport_version, source_id)
    REFERENCES property_passport_sources(passport_id, passport_version, source_id),
  FOREIGN KEY (passport_id, passport_version, artifact_id)
    REFERENCES property_passport_artifacts(passport_id, passport_version, artifact_id)
);
CREATE INDEX IF NOT EXISTS property_passport_evidence_locator_idx
  ON property_passport_evidence(passport_id, passport_version, locator_kind, locator);

CREATE TABLE IF NOT EXISTS property_passport_facts (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  fact_id text NOT NULL CHECK (length(fact_id) BETWEEN 1 AND 160),
  fact_key text NOT NULL CHECK (length(fact_key) BETWEEN 1 AND 240),
  subject_scope text NOT NULL CHECK (subject_scope IN ('COMPLEX','BUILDING','LOT')),
  subject_id text NOT NULL,
  raw_value jsonb,
  normalized_value jsonb,
  unit text,
  source_id text NOT NULL,
  evidence_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('CANDIDATE','VERIFIED','OPERATOR_CONFIRMED','CONFLICTED','STALE','REJECTED','UNKNOWN')),
  extraction_method text NOT NULL,
  confidence double precision NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  observed_at timestamptz NOT NULL,
  effective_at timestamptz,
  reviewed_by text,
  reviewed_at timestamptz,
  checked_at timestamptz,
  checked_by text,
  check_evidence_id text,
  PRIMARY KEY (passport_id, passport_version, fact_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  FOREIGN KEY (passport_id, passport_version, subject_scope, subject_id)
    REFERENCES property_passport_subjects(passport_id, passport_version, subject_scope, subject_id),
  FOREIGN KEY (passport_id, passport_version, source_id)
    REFERENCES property_passport_sources(passport_id, passport_version, source_id),
  FOREIGN KEY (passport_id, passport_version, evidence_id)
    REFERENCES property_passport_evidence(passport_id, passport_version, evidence_id),
  FOREIGN KEY (passport_id, passport_version, check_evidence_id)
    REFERENCES property_passport_evidence(passport_id, passport_version, evidence_id),
  CHECK ((checked_at IS NULL AND checked_by IS NULL AND check_evidence_id IS NULL)
      OR (checked_at IS NOT NULL AND checked_by IS NOT NULL AND check_evidence_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS property_passport_facts_lookup_idx
  ON property_passport_facts(passport_id, fact_key, subject_scope, subject_id, passport_version DESC);
CREATE INDEX IF NOT EXISTS property_passport_facts_status_idx
  ON property_passport_facts(passport_id, passport_version, status);

CREATE TABLE IF NOT EXISTS property_passport_applicability (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  applicability_id text NOT NULL CHECK (length(applicability_id) BETWEEN 1 AND 160),
  fact_id text NOT NULL,
  target_scope text NOT NULL CHECK (target_scope IN ('BUILDING','LOT')),
  evidence_id text NOT NULL,
  rationale text NOT NULL,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz NOT NULL,
  effective_at timestamptz,
  expires_at timestamptz,
  PRIMARY KEY (passport_id, passport_version, applicability_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  FOREIGN KEY (passport_id, passport_version, fact_id)
    REFERENCES property_passport_facts(passport_id, passport_version, fact_id),
  FOREIGN KEY (passport_id, passport_version, evidence_id)
    REFERENCES property_passport_evidence(passport_id, passport_version, evidence_id),
  CHECK (expires_at IS NULL OR effective_at IS NULL OR expires_at > effective_at)
);

CREATE TABLE IF NOT EXISTS property_passport_applicability_targets (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  applicability_id text NOT NULL,
  target_scope text NOT NULL CHECK (target_scope IN ('BUILDING','LOT')),
  target_subject_id text NOT NULL,
  PRIMARY KEY (passport_id, passport_version, applicability_id, target_scope, target_subject_id),
  FOREIGN KEY (passport_id, passport_version, applicability_id)
    REFERENCES property_passport_applicability(passport_id, passport_version, applicability_id),
  FOREIGN KEY (passport_id, passport_version, target_scope, target_subject_id)
    REFERENCES property_passport_subjects(passport_id, passport_version, subject_scope, subject_id)
);

CREATE TABLE IF NOT EXISTS property_passport_media (
  passport_id text NOT NULL,
  passport_version integer NOT NULL,
  media_id text NOT NULL CHECK (length(media_id) BETWEEN 1 AND 160),
  subject_scope text NOT NULL CHECK (subject_scope IN ('COMPLEX','BUILDING','LOT')),
  subject_id text NOT NULL,
  kind text NOT NULL,
  source_id text NOT NULL,
  artifact_id text,
  rights_status text NOT NULL CHECK (rights_status IN ('CONFIRMED','PENDING','DENIED','UNKNOWN')),
  captured_at timestamptz,
  display_label text,
  PRIMARY KEY (passport_id, passport_version, media_id),
  FOREIGN KEY (passport_id, passport_version)
    REFERENCES property_passport_versions(passport_id, version),
  FOREIGN KEY (passport_id, passport_version, subject_scope, subject_id)
    REFERENCES property_passport_subjects(passport_id, passport_version, subject_scope, subject_id),
  FOREIGN KEY (passport_id, passport_version, source_id)
    REFERENCES property_passport_sources(passport_id, passport_version, source_id),
  FOREIGN KEY (passport_id, passport_version, artifact_id)
    REFERENCES property_passport_artifacts(passport_id, passport_version, artifact_id)
);

-- Every projection row belongs to an immutable passport version.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'property_passport_subjects',
    'property_passport_sources',
    'property_passport_artifacts',
    'property_passport_evidence',
    'property_passport_facts',
    'property_passport_applicability',
    'property_passport_applicability_targets',
    'property_passport_media'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', table_name || '_immutable', table_name);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION reject_property_passport_mutation()',
      table_name || '_immutable', table_name
    );
  END LOOP;
END $$;

CREATE OR REPLACE VIEW property_passport_latest_facts AS
SELECT facts.*
FROM property_passport_facts AS facts
JOIN (
  SELECT passport_id, MAX(version) AS latest_version
  FROM property_passport_versions
  GROUP BY passport_id
) AS latest
  ON latest.passport_id = facts.passport_id
 AND latest.latest_version = facts.passport_version;

COMMIT;
