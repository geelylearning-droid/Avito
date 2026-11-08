BEGIN;

CREATE TABLE IF NOT EXISTS accounting_source_registry (
  source_key text PRIMARY KEY,
  display_name text NOT NULL,
  authority_status text NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (authority_status IN ('UNVERIFIED','VERIFIED')),
  verified_at timestamptz,
  verification_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (authority_status='UNVERIFIED' AND verified_at IS NULL AND verification_reference IS NULL)
    OR
    (authority_status='VERIFIED' AND verified_at IS NOT NULL AND verification_reference IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS accounting_deal_financial_outcomes (
  id uuid PRIMARY KEY,
  source_key text NOT NULL REFERENCES accounting_source_registry(source_key),
  source_record_id text NOT NULL,
  deal_id text NOT NULL,
  revenue_kopecks bigint CHECK (revenue_kopecks IS NULL OR revenue_kopecks >= 0),
  margin_kopecks bigint NOT NULL,
  occurred_at timestamptz NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_key, source_record_id),
  UNIQUE (source_key, deal_id)
);

CREATE INDEX IF NOT EXISTS accounting_deal_financial_outcomes_deal_idx
  ON accounting_deal_financial_outcomes(deal_id);

CREATE TABLE IF NOT EXISTS accounting_financial_sync_state (
  source_key text PRIMARY KEY REFERENCES accounting_source_registry(source_key),
  complete_through timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
