BEGIN;

ALTER TABLE accounting_deal_financial_outcomes
  ADD COLUMN IF NOT EXISTS listing_id uuid REFERENCES listings(id),
  ADD COLUMN IF NOT EXISTS property_id uuid REFERENCES properties(id);

ALTER TABLE accounting_deal_financial_outcomes
  ADD CONSTRAINT accounting_deal_financial_outcomes_scope_check
  CHECK (listing_id IS NOT NULL OR property_id IS NOT NULL) NOT VALID;

ALTER TABLE accounting_deal_financial_outcomes
  VALIDATE CONSTRAINT accounting_deal_financial_outcomes_scope_check;

COMMIT;
