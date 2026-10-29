CREATE TABLE IF NOT EXISTS agent_run_history (
  id uuid PRIMARY KEY,
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED')),
  summary jsonb,
  error text
);
CREATE INDEX IF NOT EXISTS agent_run_history_started_at_idx ON agent_run_history (started_at DESC);
