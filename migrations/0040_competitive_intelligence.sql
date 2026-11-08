BEGIN;

CREATE TABLE IF NOT EXISTS competitor_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_kind text NOT NULL CHECK (source_kind IN ('public_search', 'public_listing', 'manual_url', 'approved_provider')),
  source_url text NOT NULL,
  canonical_url_hash text NOT NULL,
  external_item_id text,
  first_observed_at timestamptz NOT NULL DEFAULT now(),
  last_observed_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'OBSERVED' CHECK (status IN ('OBSERVED', 'ACTIVE', 'UNAVAILABLE', 'REMOVED', 'REVIEW')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_kind, canonical_url_hash)
);

CREATE INDEX IF NOT EXISTS competitor_listings_external_item_idx
  ON competitor_listings(external_item_id) WHERE external_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS competitor_listings_last_observed_idx
  ON competitor_listings(last_observed_at DESC);

CREATE TABLE IF NOT EXISTS competitor_listing_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competitor_listing_id uuid NOT NULL REFERENCES competitor_listings(id) ON DELETE CASCADE,
  observed_at timestamptz NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('public_search', 'public_listing', 'manual_url', 'approved_provider')),
  source_reference text NOT NULL,
  city text,
  district text,
  residential_complex text,
  property_type text,
  rooms integer CHECK (rooms IS NULL OR rooms >= 0),
  area_sqm numeric(10,2) CHECK (area_sqm IS NULL OR area_sqm > 0),
  floor integer,
  floors_total integer,
  price_rub bigint CHECK (price_rub IS NULL OR price_rub >= 0),
  title text,
  description text,
  photo_count integer CHECK (photo_count IS NULL OR photo_count >= 0),
  cover_photo_fingerprint text,
  search_query text,
  search_position integer CHECK (search_position IS NULL OR search_position > 0),
  impressions bigint CHECK (impressions IS NULL OR impressions >= 0),
  views bigint CHECK (views IS NULL OR views >= 0),
  contacts bigint CHECK (contacts IS NULL OR contacts >= 0),
  favorites bigint CHECK (favorites IS NULL OR favorites >= 0),
  metrics_observed boolean NOT NULL DEFAULT false,
  availability_state text CHECK (availability_state IS NULL OR availability_state IN ('AVAILABLE', 'UNAVAILABLE', 'UNKNOWN')),
  capture_quality text NOT NULL DEFAULT 'PARTIAL' CHECK (capture_quality IN ('COMPLETE', 'PARTIAL', 'UNVERIFIED')),
  payload_fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (competitor_listing_id, observed_at, payload_fingerprint),
  CHECK (NOT metrics_observed OR impressions IS NOT NULL OR views IS NOT NULL OR contacts IS NOT NULL OR favorites IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS competitor_listing_snapshots_listing_time_idx
  ON competitor_listing_snapshots(competitor_listing_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS competitor_listing_snapshots_market_segment_idx
  ON competitor_listing_snapshots(city, property_type, rooms, observed_at DESC);
CREATE INDEX IF NOT EXISTS competitor_listing_snapshots_search_idx
  ON competitor_listing_snapshots(search_query, observed_at DESC)
  WHERE search_query IS NOT NULL;

COMMIT;
