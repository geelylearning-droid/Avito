BEGIN;

-- Add the append-only guarantee as a forward migration. The original 0033
-- migration remains byte-for-byte compatible with installations that already
-- recorded its checksum.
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

COMMIT;
