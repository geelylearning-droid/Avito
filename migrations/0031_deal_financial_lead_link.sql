BEGIN;
ALTER TABLE deal_financial_outcomes
  ADD COLUMN IF NOT EXISTS lead_source_record_id text;
CREATE INDEX IF NOT EXISTS deal_financial_outcomes_lead_source_idx
  ON deal_financial_outcomes(lead_source_record_id)
  WHERE lead_source_record_id IS NOT NULL;
COMMIT;
