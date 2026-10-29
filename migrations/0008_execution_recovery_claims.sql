BEGIN;

CREATE TABLE IF NOT EXISTS execution_recovery_claims (
  execution_record_id uuid PRIMARY KEY REFERENCES execution_records(id) ON DELETE CASCADE,
  claimed_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_execution_recovery_claims_claimed_at
  ON execution_recovery_claims(claimed_at);

COMMIT;
