BEGIN;
ALTER TABLE promotion_rank_observations
  ADD COLUMN IF NOT EXISTS placement_type text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (placement_type IN ('ORGANIC','PROMOTED','UNKNOWN')),
  ADD COLUMN IF NOT EXISTS device_type text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (device_type IN ('MOBILE','DESKTOP','UNKNOWN')),
  ADD COLUMN IF NOT EXISTS sort_order text NOT NULL DEFAULT 'OTHER'
    CHECK (sort_order IN ('RELEVANCE','PRICE_ASC','PRICE_DESC','DATE_DESC','OTHER')),
  ADD COLUMN IF NOT EXISTS search_filters text NOT NULL DEFAULT ''
    CHECK (length(search_filters) <= 500);
CREATE INDEX IF NOT EXISTS promotion_rank_context_idx
  ON promotion_rank_observations(city,search_query,placement_type,device_type,sort_order,observed_at DESC);
COMMIT;
