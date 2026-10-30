BEGIN;

CREATE OR REPLACE FUNCTION enforce_approval_action_plan_integrity()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  plan_hash text;
  plan_created timestamptz;
  plan_expires timestamptz;
  plan_commitment bigint;
BEGIN
  SELECT payload_hash,created_at,expires_at,max_commitment_kopecks
    INTO plan_hash,plan_created,plan_expires,plan_commitment
  FROM action_plans WHERE id=NEW.action_plan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'approval action plan does not exist';
  END IF;
  IF NEW.payload_hash <> plan_hash THEN
    RAISE EXCEPTION 'approval payload hash does not match action plan';
  END IF;
  IF NEW.approved_at < plan_created OR NEW.expires_at > plan_expires THEN
    RAISE EXCEPTION 'approval lifetime exceeds action plan lifetime';
  END IF;
  IF NEW.max_commitment_kopecks IS NOT NULL
     AND (plan_commitment IS NULL OR NEW.max_commitment_kopecks > plan_commitment) THEN
    RAISE EXCEPTION 'approval commitment exceeds action plan';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER approvals_action_plan_integrity
BEFORE INSERT OR UPDATE ON approvals
FOR EACH ROW EXECUTE FUNCTION enforce_approval_action_plan_integrity();

COMMIT;
