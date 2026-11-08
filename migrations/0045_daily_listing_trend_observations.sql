BEGIN;

CREATE TABLE IF NOT EXISTS daily_listing_trend_observations (
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  observation_day date NOT NULL,
  metric_window_id uuid NOT NULL,
  stats_captured_at timestamptz NOT NULL,
  views bigint CHECK (views IS NULL OR views >= 0),
  contacts bigint CHECK (contacts IS NULL OR contacts >= 0),
  spend_kopecks bigint CHECK (spend_kopecks IS NULL OR spend_kopecks >= 0),
  qualified_leads bigint CHECK (qualified_leads IS NULL OR qualified_leads >= 0),
  qualified_lead_coverage text NOT NULL CHECK (qualified_lead_coverage IN ('COMPLETE','INCOMPLETE')),
  crm_leads_complete_through timestamptz,
  margin_kopecks bigint,
  financial_evidence text NOT NULL CHECK (financial_evidence IN ('MATURED','IMMATURE','INCOMPLETE')),
  cohort_matures_at timestamptz NOT NULL,
  crm_financials_complete_through timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, observation_day)
);

CREATE INDEX IF NOT EXISTS daily_listing_trend_observations_day_idx
  ON daily_listing_trend_observations (observation_day DESC, listing_id);

COMMIT;
