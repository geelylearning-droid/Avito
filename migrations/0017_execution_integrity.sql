BEGIN;

ALTER TABLE action_plans
  ADD CONSTRAINT action_plans_expiry_after_creation CHECK (expires_at > created_at),
  ADD CONSTRAINT action_plans_commitment_safe CHECK (max_commitment_kopecks IS NULL OR max_commitment_kopecks <= 9007199254740991);

ALTER TABLE approvals
  ADD CONSTRAINT approvals_expiry_after_approval CHECK (expires_at > approved_at),
  ADD CONSTRAINT approvals_commitment_safe CHECK (max_commitment_kopecks IS NULL OR max_commitment_kopecks <= 9007199254740991);

ALTER TABLE execution_records
  ADD CONSTRAINT execution_records_commitment_safe CHECK (committed_kopecks IS NULL OR committed_kopecks <= 9007199254740991);

ALTER TABLE financial_ledger
  ADD CONSTRAINT financial_ledger_amount_positive CHECK (amount_kopecks > 0),
  ADD CONSTRAINT financial_ledger_amount_safe CHECK (amount_kopecks <= 9007199254740991);

CREATE UNIQUE INDEX financial_ledger_one_reservation_per_plan
  ON financial_ledger(action_plan_id) WHERE entry_type='RESERVED';

CREATE UNIQUE INDEX financial_ledger_one_commit_per_plan
  ON financial_ledger(action_plan_id) WHERE entry_type='COMMITTED';

CREATE UNIQUE INDEX financial_ledger_one_release_per_plan
  ON financial_ledger(action_plan_id) WHERE entry_type='RELEASED';

COMMIT;
