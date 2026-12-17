BEGIN;

CREATE TABLE bulk_publication_mapping_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  template_key text NOT NULL CHECK (length(trim(template_key)) BETWEEN 8 AND 120),
  template_version integer NOT NULL CHECK (template_version BETWEEN 1 AND 10000),
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  source_namespace text NOT NULL CHECK (length(trim(source_namespace)) BETWEEN 1 AND 160),
  header_fingerprint char(64) NOT NULL CHECK (header_fingerprint ~ '^[0-9a-f]{64}$'),
  source_headers jsonb NOT NULL CHECK (jsonb_typeof(source_headers) = 'array'),
  mapping_definition jsonb NOT NULL CHECK (jsonb_typeof(mapping_definition) = 'object'),
  definition_sha256 char(64) NOT NULL CHECK (definition_sha256 ~ '^[0-9a-f]{64}$'),
  created_by_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, template_key, template_version)
);

CREATE INDEX bulk_publication_mapping_templates_owner_idx
  ON bulk_publication_mapping_templates(owner_user_id, template_key, template_version DESC);

ALTER TABLE bulk_publication_batches
  ADD COLUMN source_headers jsonb
    CHECK (source_headers IS NULL OR jsonb_typeof(source_headers) = 'array'),
  ADD COLUMN source_header_fingerprint char(64)
    CHECK (source_header_fingerprint IS NULL OR source_header_fingerprint ~ '^[0-9a-f]{64}CREATE FUNCTION reject_bulk_publication_mapping_template_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping templates are immutable; create a new version';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_templates_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_mapping_templates
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_template_mutation();

COMMENT ON TABLE bulk_publication_mapping_templates IS
  'Owner-scoped immutable mapping template versions. Changes append a new version; batch application stores its own immutable snapshot separately.';

COMMIT;
),
  ADD CONSTRAINT bulk_publication_batch_source_headers_pair_check
    CHECK ((source_headers IS NULL) = (source_header_fingerprint IS NULL));

CREATE TABLE bulk_publication_batch_mapping_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL UNIQUE REFERENCES bulk_publication_batches(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  template_id uuid NOT NULL REFERENCES bulk_publication_mapping_templates(id) ON DELETE RESTRICT,
  template_version integer NOT NULL CHECK (template_version BETWEEN 1 AND 10000),
  source_header_fingerprint char(64) NOT NULL CHECK (source_header_fingerprint ~ '^[0-9a-f]{64}CREATE FUNCTION reject_bulk_publication_mapping_template_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping templates are immutable; create a new version';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_templates_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_mapping_templates
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_template_mutation();

COMMENT ON TABLE bulk_publication_mapping_templates IS
  'Owner-scoped immutable mapping template versions. Changes append a new version; batch application stores its own immutable snapshot separately.';

COMMIT;
),
  source_headers jsonb NOT NULL CHECK (jsonb_typeof(source_headers) = 'array'),
  mapping_definition jsonb NOT NULL CHECK (jsonb_typeof(mapping_definition) = 'object'),
  template_definition_sha256 char(64) NOT NULL CHECK (template_definition_sha256 ~ '^[0-9a-f]{64}CREATE FUNCTION reject_bulk_publication_mapping_template_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping templates are immutable; create a new version';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_templates_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_mapping_templates
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_template_mutation();

COMMENT ON TABLE bulk_publication_mapping_templates IS
  'Owner-scoped immutable mapping template versions. Changes append a new version; batch application stores its own immutable snapshot separately.';

COMMIT;
),
  snapshot_sha256 char(64) NOT NULL CHECK (snapshot_sha256 ~ '^[0-9a-f]{64}CREATE FUNCTION reject_bulk_publication_mapping_template_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping templates are immutable; create a new version';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_templates_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_mapping_templates
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_template_mutation();

COMMENT ON TABLE bulk_publication_mapping_templates IS
  'Owner-scoped immutable mapping template versions. Changes append a new version; batch application stores its own immutable snapshot separately.';

COMMIT;
),
  created_by_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX bulk_publication_batch_mapping_snapshots_owner_idx
  ON bulk_publication_batch_mapping_snapshots(owner_user_id, created_at DESC);

CREATE FUNCTION reject_bulk_publication_mapping_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication batch mapping snapshots are immutable';
END;
$fn$;

CREATE TRIGGER bulk_publication_batch_mapping_snapshots_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_batch_mapping_snapshots
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_snapshot_mutation();

CREATE FUNCTION reject_bulk_publication_mapping_template_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping templates are immutable; create a new version';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_templates_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_mapping_templates
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_template_mutation();

COMMENT ON TABLE bulk_publication_mapping_templates IS
  'Owner-scoped immutable mapping template versions. Changes append a new version; batch application stores its own immutable snapshot separately.';

COMMIT;
