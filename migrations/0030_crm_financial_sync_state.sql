BEGIN;

CREATE TABLE IF NOT EXISTS crm_financial_sync_state (
  source_key text PRIMARY KEY,
  complete_through timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(source_key)) > 0)
);

COMMIT;
