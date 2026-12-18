BEGIN;

-- Keep a durable audit trail for corrections to imported deal amounts.
-- This records what changed; it does not independently certify the source
-- as accounting-authoritative.
CREATE TABLE IF NOT EXISTS deal_financial_outcome_revisions (
  id bigserial PRIMARY KEY,
  outcome_id uuid NOT NULL REFERENCES deal_financial_outcomes(id),
  deal_id text NOT NULL,
  source text NOT NULL CHECK (source IN ('crm','operator')),
  source_record_id text NOT NULL,
  previous_revenue_kopecks bigint,
  new_revenue_kopecks bigint,
  previous_margin_kopecks bigint NOT NULL,
  new_margin_kopecks bigint NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by text NOT NULL DEFAULT current_user
);

CREATE INDEX IF NOT EXISTS deal_financial_outcome_revisions_deal_time_idx
  ON deal_financial_outcome_revisions(deal_id, changed_at);

CREATE OR REPLACE FUNCTION prevent_financial_revision_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'financial outcome revision history is append-only';
END;
$$;

DROP TRIGGER IF EXISTS deal_financial_outcome_revisions_immutable
  ON deal_financial_outcome_revisions;

CREATE TRIGGER deal_financial_outcome_revisions_immutable
BEFORE UPDATE OR DELETE ON deal_financial_outcome_revisions
FOR EACH ROW
EXECUTE FUNCTION prevent_financial_revision_mutation();

CREATE OR REPLACE FUNCTION audit_deal_financial_outcome_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.deal_id IS DISTINCT FROM OLD.deal_id
     OR NEW.person_key IS DISTINCT FROM OLD.person_key
     OR NEW.occurred_at IS DISTINCT FROM OLD.occurred_at
     OR NEW.property_id IS DISTINCT FROM OLD.property_id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.lead_source_record_id IS DISTINCT FROM OLD.lead_source_record_id
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.source_record_id IS DISTINCT FROM OLD.source_record_id THEN
    RAISE EXCEPTION 'deal financial outcome identity is immutable; reconcile the source record explicitly';
  END IF;

  IF NEW.revenue_kopecks IS DISTINCT FROM OLD.revenue_kopecks
     OR NEW.margin_kopecks IS DISTINCT FROM OLD.margin_kopecks THEN
    INSERT INTO deal_financial_outcome_revisions (
      outcome_id, deal_id, source, source_record_id,
      previous_revenue_kopecks, new_revenue_kopecks,
      previous_margin_kopecks, new_margin_kopecks
    ) VALUES (
      OLD.id, OLD.deal_id, OLD.source, OLD.source_record_id,
      OLD.revenue_kopecks, NEW.revenue_kopecks,
      OLD.margin_kopecks, NEW.margin_kopecks
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS deal_financial_outcome_update_audit
  ON deal_financial_outcomes;

CREATE TRIGGER deal_financial_outcome_update_audit
BEFORE UPDATE ON deal_financial_outcomes
FOR EACH ROW
EXECUTE FUNCTION audit_deal_financial_outcome_update();

COMMIT;
