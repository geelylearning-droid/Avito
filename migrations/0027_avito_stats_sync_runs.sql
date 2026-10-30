BEGIN;
CREATE TABLE IF NOT EXISTS avito_stats_sync_runs (
  id uuid PRIMARY KEY,
  account_id bigint NOT NULL,
  requested_from timestamptz NOT NULL,
  requested_to timestamptz NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  status text NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED')),
  requested_count integer NOT NULL DEFAULT 0,
  received_count integer NOT NULL DEFAULT 0,
  saved_count integer NOT NULL DEFAULT 0,
  error_code text,
  error_message text
);
CREATE INDEX IF NOT EXISTS avito_stats_sync_runs_started_idx ON avito_stats_sync_runs(started_at DESC);
CREATE INDEX IF NOT EXISTS avito_stats_sync_runs_status_idx ON avito_stats_sync_runs(status,started_at DESC);
COMMIT;