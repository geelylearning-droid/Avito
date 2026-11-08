BEGIN;
CREATE TABLE IF NOT EXISTS promotion_cpx_snapshots (
  id uuid PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  external_item_id text NOT NULL,
  action_type_id integer NOT NULL CHECK (action_type_id > 0),
  selected_type text NOT NULL,
  fetched_at timestamptz NOT NULL,
  manual_recommended_bid_kopecks bigint CHECK (manual_recommended_bid_kopecks IS NULL OR manual_recommended_bid_kopecks >= 0),
  manual_min_bid_kopecks bigint CHECK (manual_min_bid_kopecks IS NULL OR manual_min_bid_kopecks >= 0),
  manual_max_bid_kopecks bigint CHECK (manual_max_bid_kopecks IS NULL OR manual_max_bid_kopecks >= 0),
  auto_min_budget_kopecks bigint CHECK (auto_min_budget_kopecks IS NULL OR auto_min_budget_kopecks >= 0),
  auto_max_budget_kopecks bigint CHECK (auto_max_budget_kopecks IS NULL OR auto_max_budget_kopecks >= 0),
  source text NOT NULL DEFAULT 'AVITO_CPX_READ_API' CHECK (source = 'AVITO_CPX_READ_API')
);
CREATE INDEX IF NOT EXISTS promotion_cpx_snapshots_listing_idx
  ON promotion_cpx_snapshots(listing_id,fetched_at DESC);
COMMIT;
