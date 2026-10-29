BEGIN;

CREATE TABLE execution_claims (
  action_plan_id uuid PRIMARY KEY REFERENCES action_plans(id) ON DELETE CASCADE,
  claimed_at timestamptz NOT NULL
);

COMMIT;
