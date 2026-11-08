BEGIN;
CREATE TABLE IF NOT EXISTS promotion_vas_price_snapshots (
  id uuid PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  external_item_id text NOT NULL,
  avito_user_id bigint NOT NULL CHECK (avito_user_id > 0),
  fetched_at timestamptz NOT NULL,
  source text NOT NULL DEFAULT 'AVITO_VAS_PRICES_API' CHECK (source = 'AVITO_VAS_PRICES_API'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promotion_vas_price_snapshots_listing_idx
  ON promotion_vas_price_snapshots(listing_id,fetched_at DESC);
CREATE TABLE IF NOT EXISTS promotion_vas_price_items (
  snapshot_id uuid NOT NULL REFERENCES promotion_vas_price_snapshots(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (length(trim(slug)) BETWEEN 1 AND 100),
  price_kopecks bigint NOT NULL CHECK (price_kopecks >= 0),
  price_old_kopecks bigint CHECK (price_old_kopecks IS NULL OR price_old_kopecks >= 0),
  PRIMARY KEY(snapshot_id,slug)
);
COMMIT;
