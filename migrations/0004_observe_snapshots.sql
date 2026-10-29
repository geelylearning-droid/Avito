BEGIN;

CREATE TABLE avito_observe_snapshots (
  id uuid PRIMARY KEY,
  account_id bigint NOT NULL,
  captured_at timestamptz NOT NULL,
  inventory_complete boolean NOT NULL,
  inventory_pages integer NOT NULL CHECK (inventory_pages >= 0),
  inventory_count integer NOT NULL CHECK (inventory_count >= 0),
  metrics_count integer NOT NULL CHECK (metrics_count >= 0),
  promotion_batches integer NOT NULL CHECK (promotion_batches >= 0),
  raw_summary jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX avito_observe_snapshots_account_time_idx
  ON avito_observe_snapshots(account_id, captured_at DESC);

COMMIT;
