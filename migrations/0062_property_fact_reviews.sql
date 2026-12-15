BEGIN;

CREATE TABLE property_fact_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fact_id uuid NOT NULL REFERENCES property_facts(id) ON DELETE CASCADE,
  reviewer_id text NOT NULL CHECK (length(trim(reviewer_id)) BETWEEN 1 AND 160),
  decision text NOT NULL CHECK (decision IN ('confirm','reject')),
  resulting_status text NOT NULL
    CHECK (resulting_status IN ('confirmed','rejected','conflict')),
  review_note text NOT NULL CHECK (length(trim(review_note)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_fact_reviews_fact_idx
  ON property_fact_reviews(fact_id, created_at DESC);

COMMENT ON TABLE property_fact_reviews IS
  'Immutable audit trail of human decisions for individual property facts.';

COMMIT;
