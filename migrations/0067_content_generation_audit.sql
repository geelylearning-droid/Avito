BEGIN;

CREATE TABLE content_generation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  generated_by_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  passport_id uuid REFERENCES passport_documents(id) ON DELETE RESTRICT,
  model text NOT NULL CHECK (length(trim(model)) BETWEEN 1 AND 160),
  input_sha256 text NOT NULL CHECK (input_sha256 ~ '^[0-9a-f]{64}$'),
  generated_version_ids jsonb NOT NULL
    CHECK (jsonb_typeof(generated_version_ids) = 'array' AND jsonb_array_length(generated_version_ids) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX content_generation_audit_property_created_idx
  ON content_generation_audit(property_id, created_at DESC, id DESC);

CREATE INDEX content_generation_audit_actor_created_idx
  ON content_generation_audit(generated_by_user_id, created_at DESC);

CREATE FUNCTION reject_content_generation_audit_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'content generation audit is append-only';
END;
$fn$;

CREATE TRIGGER content_generation_audit_append_only
BEFORE UPDATE OR DELETE ON content_generation_audit
FOR EACH ROW EXECUTE FUNCTION reject_content_generation_audit_mutation();

COMMENT ON TABLE content_generation_audit IS
  'Append-only record of the authenticated employee, verified property input hash and generated content versions.';

COMMIT;
