BEGIN;

CREATE TABLE action_plans (
  id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decisions(id),
  action_type text NOT NULL,
  target jsonb NOT NULL,
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  preconditions jsonb NOT NULL,
  max_commitment_kopecks bigint CHECK (max_commitment_kopecks IS NULL OR max_commitment_kopecks >= 0),
  idempotency_key text NOT NULL UNIQUE,
  requires_approval boolean NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE approvals (
  id uuid PRIMARY KEY,
  action_plan_id uuid NOT NULL REFERENCES action_plans(id),
  approved_by text NOT NULL,
  approved_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  payload_hash text NOT NULL,
  max_commitment_kopecks bigint CHECK (max_commitment_kopecks IS NULL OR max_commitment_kopecks >= 0)
);

CREATE INDEX approvals_plan_idx ON approvals(action_plan_id, approved_at DESC);

CREATE TABLE execution_records (
  id uuid PRIMARY KEY,
  action_plan_id uuid NOT NULL REFERENCES action_plans(id),
  result text NOT NULL CHECK (result IN ('SUCCEEDED','FAILED','UNCERTAIN','CANCELLED')),
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  external_correlation_id text,
  committed_kopecks bigint CHECK (committed_kopecks IS NULL OR committed_kopecks >= 0),
  sanitized_error text,
  reconciled_at timestamptz
);

CREATE INDEX execution_records_plan_idx ON execution_records(action_plan_id, started_at DESC);

CREATE TABLE financial_ledger (
  id uuid PRIMARY KEY,
  action_plan_id uuid NOT NULL REFERENCES action_plans(id),
  execution_record_id uuid REFERENCES execution_records(id),
  entry_type text NOT NULL CHECK (entry_type IN ('RESERVED','COMMITTED','RELEASED','REFUNDED')),
  amount_kopecks bigint NOT NULL CHECK (amount_kopecks >= 0),
  occurred_at timestamptz NOT NULL,
  note text
);

CREATE INDEX financial_ledger_time_idx ON financial_ledger(occurred_at);
CREATE INDEX financial_ledger_plan_idx ON financial_ledger(action_plan_id, occurred_at);

CREATE TABLE execution_audit_log (
  id uuid PRIMARY KEY,
  action_plan_id uuid REFERENCES action_plans(id),
  event_type text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('AI','HUMAN','SYSTEM')),
  occurred_at timestamptz NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX execution_audit_plan_idx ON execution_audit_log(action_plan_id, occurred_at);

COMMIT;
