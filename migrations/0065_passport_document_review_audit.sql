BEGIN;

CREATE TABLE passport_document_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  passport_id uuid NOT NULL REFERENCES passport_documents(id) ON DELETE RESTRICT,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  reviewer_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('CONFIRM_EXTRACTED_FIELDS')),
  reviewed_fields jsonb NOT NULL CHECK (jsonb_typeof(reviewed_fields) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX passport_document_reviews_passport_created_idx
  ON passport_document_reviews(passport_id, created_at DESC, id DESC);

CREATE INDEX passport_document_reviews_reviewer_created_idx
  ON passport_document_reviews(reviewer_user_id, created_at DESC);

CREATE FUNCTION reject_passport_document_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'passport document review audit is append-only';
END;
$fn$;

CREATE TRIGGER passport_document_reviews_append_only
BEFORE UPDATE OR DELETE ON passport_document_reviews
FOR EACH ROW EXECUTE FUNCTION reject_passport_document_review_mutation();

COMMENT ON TABLE passport_document_reviews IS
  'Append-only record of the authenticated employee and exact field snapshot accepted during passport extraction review.';

COMMIT;
