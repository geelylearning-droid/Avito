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
