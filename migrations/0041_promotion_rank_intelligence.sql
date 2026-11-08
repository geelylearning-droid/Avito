BEGIN;
ALTER TABLE metric_windows ADD COLUMN IF NOT EXISTS promo_spend_kopecks bigint CHECK (promo_spend_kopecks IS NULL OR promo_spend_kopecks >= 0);
CREATE TABLE IF NOT EXISTS promotion_rank_observations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
 external_item_id text NOT NULL,
 search_query text NOT NULL CHECK (length(trim(search_query)) BETWEEN 2 AND 300),
 city text NOT NULL CHECK (length(trim(city)) BETWEEN 2 AND 120),
 property_type text NOT NULL,
 rooms integer NOT NULL CHECK (rooms >= 0),
 area_sqm numeric(10,2) NOT NULL CHECK (area_sqm > 0),
 price_rub bigint NOT NULL CHECK (price_rub > 0),
 search_position integer NOT NULL CHECK (search_position > 0),
 spend_kopecks bigint NOT NULL CHECK (spend_kopecks >= 0),
 avito_quote_kopecks bigint CHECK (avito_quote_kopecks IS NULL OR avito_quote_kopecks >= 0),
 spend_source text NOT NULL CHECK (spend_source IN ('AVITO_STATS','MANUAL_ACCOUNT')),
 spend_window_from timestamptz NOT NULL,
 spend_window_to timestamptz NOT NULL,
 observed_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (spend_window_to > spend_window_from)
);
CREATE INDEX IF NOT EXISTS promotion_rank_observations_cohort_idx ON promotion_rank_observations(city,property_type,rooms,observed_at DESC);
CREATE INDEX IF NOT EXISTS promotion_rank_observations_query_idx ON promotion_rank_observations(search_query,observed_at DESC);
CREATE INDEX IF NOT EXISTS promotion_rank_observations_listing_idx ON promotion_rank_observations(listing_id,observed_at DESC);
COMMIT;
