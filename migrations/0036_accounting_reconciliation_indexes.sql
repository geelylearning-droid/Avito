BEGIN;

-- The daily reconciliation filters by source, occurrence period and agency scope.
-- Separate partial indexes keep listing-scoped and property-scoped lookups selective.
CREATE INDEX IF NOT EXISTS accounting_outcomes_source_period_listing_idx
  ON accounting_deal_financial_outcomes(source_key, occurred_at, listing_id)
  WHERE listing_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS accounting_outcomes_source_period_property_idx
  ON accounting_deal_financial_outcomes(source_key, occurred_at, property_id)
  WHERE property_id IS NOT NULL;

COMMIT;
