BEGIN;

CREATE TABLE IF NOT EXISTS content_operator_reviews (
  id uuid PRIMARY KEY,
  content_version_id uuid NOT NULL REFERENCES content_versions(id) ON DELETE RESTRICT,
  decision text NOT NULL CHECK (decision IN ('APPROVED','REJECTED','NEEDS_CHANGES')),
  rationale text NOT NULL CHECK (length(btrim(rationale)) BETWEEN 8 AND 1500),
  reviewer_label text NOT NULL CHECK (length(btrim(reviewer_label)) BETWEEN 2 AND 120),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS content_operator_reviews_latest_idx
  ON content_operator_reviews(content_version_id, recorded_at DESC, id DESC);

CREATE OR REPLACE FUNCTION reject_content_operator_review_mutation()
RETURNS trigger LANGUAGE plpgsql AS $operator_review$
BEGIN
  RAISE EXCEPTION 'Content operator review records are append-only';
END;
$operator_review$;

DROP TRIGGER IF EXISTS content_operator_reviews_immutable ON content_operator_reviews;
CREATE TRIGGER content_operator_reviews_immutable
BEFORE UPDATE OR DELETE ON content_operator_reviews
FOR EACH ROW EXECUTE FUNCTION reject_content_operator_review_mutation();

COMMIT;
