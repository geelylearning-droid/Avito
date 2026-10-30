BEGIN;
CREATE TABLE IF NOT EXISTS shadow_recommendation_tracking (
  run_id uuid NOT NULL REFERENCES agent_run_history(id) ON DELETE CASCADE,
  decision_id uuid NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id),
  priority_score double precision NOT NULL,
  economic_status text NOT NULL CHECK (economic_status IN ('FULL_ROMI','DOWNSTREAM_PROXY','PLATFORM_ONLY','INSUFFICIENT_DATA')),
  budget_scaling_eligible boolean NOT NULL,
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (run_id,decision_id)
);
CREATE INDEX IF NOT EXISTS shadow_recommendation_listing_idx ON shadow_recommendation_tracking(listing_id,recorded_at DESC);
COMMIT;
