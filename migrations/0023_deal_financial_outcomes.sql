BEGIN;

CREATE TABLE IF NOT EXISTS deal_financial_outcomes (
  id uuid PRIMARY KEY,
  deal_id text NOT NULL UNIQUE,
  property_id uuid,
  listing_id uuid,
  person_key text NOT NULL,
  revenue_kopecks bigint CHECK (revenue_kopecks IS NULL OR revenue_kopecks >= 0),
  margin_kopecks bigint NOT NULL,
  occurred_at timestamptz NOT NULL,
  source text NOT NULL CHECK (source IN ('crm','operator')),
  source_record_id text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_record_id)
);

CREATE INDEX IF NOT EXISTS deal_financial_outcomes_listing_time_idx
  ON deal_financial_outcomes(listing_id, occurred_at);

COMMIT;
