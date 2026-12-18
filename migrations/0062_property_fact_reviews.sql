BEGIN;

CREATE TABLE property_fact_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fact_id uuid NOT NULL REFERENCES property_facts(id) ON DELETE RESTRICT,
  reviewer_id text NOT NULL CHECK (length(trim(reviewer_id)) BETWEEN 1 AND 160),
  decision text NOT NULL CHECK (decision IN ('confirm','reject')),
  resulting_status text NOT NULL
    CHECK (resulting_status IN ('confirmed','rejected','conflict')),
  review_note text NOT NULL CHECK (length(trim(review_note)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_fact_reviews_fact_idx
  ON property_fact_reviews(fact_id, created_at DESC);

CREATE FUNCTION prevent_property_fact_review_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'property_fact_reviews is append-only';
END;
$fn$;

CREATE TRIGGER property_fact_reviews_append_only
BEFORE UPDATE OR DELETE ON property_fact_reviews
FOR EACH ROW EXECUTE FUNCTION prevent_property_fact_review_mutation();

COMMENT ON TABLE property_fact_reviews IS
  'Immutable audit trail of human decisions for individual property facts.';

COMMIT;
