BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_type text NOT NULL,
  status text NOT NULL CHECK (status IN ('AVAILABLE','RESERVED','SOLD','UNAVAILABLE','UNKNOWN')),
  complex_name text,
  address text,
  latitude double precision,
  longitude double precision,
  rooms integer CHECK (rooms IS NULL OR rooms >= 0),
  area_m2 numeric(12,3) CHECK (area_m2 IS NULL OR area_m2 > 0),
  floor integer,
  floors_total integer,
  price_kopecks bigint CHECK (price_kopecks IS NULL OR price_kopecks >= 0),
  available boolean,
  source_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  platform text NOT NULL CHECK (platform = 'avito'),
  external_item_id text,
  state text NOT NULL,
  autonomy_level text NOT NULL CHECK (autonomy_level IN ('L0','L1','L2','L3')),
  moderation_reason text,
  published_at timestamptz,
  activated_at timestamptz,
  expires_at timestamptz,
  archived_at timestamptz,
  last_platform_sync_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (platform, external_item_id)
);

CREATE INDEX listings_property_idx ON listings(property_id);
CREATE INDEX listings_state_idx ON listings(state);

CREATE TABLE sync_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  capability text NOT NULL,
  started_at timestamptz NOT NULL,
  completed_at timestamptz,
  status text NOT NULL CHECK (status IN ('STARTED','SUCCEEDED','FAILED','INCOMPLETE')),
  pages_read integer NOT NULL DEFAULT 0 CHECK (pages_read >= 0),
  records_seen integer NOT NULL DEFAULT 0 CHECK (records_seen >= 0),
  snapshot_complete boolean NOT NULL DEFAULT false,
  error_code text,
  sanitized_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE inventory_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sync_run_id uuid NOT NULL REFERENCES sync_runs(id) ON DELETE CASCADE,
  external_item_id text NOT NULL,
  platform_status text,
  observed_at timestamptz NOT NULL,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  UNIQUE (sync_run_id, external_item_id)
);

CREATE INDEX inventory_observations_item_idx
  ON inventory_observations(external_item_id, observed_at DESC);

CREATE TABLE listing_missing_evidence (
  listing_id uuid PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
  external_item_id text NOT NULL,
  consecutive_complete_misses integer NOT NULL CHECK (consecutive_complete_misses >= 1),
  first_missed_at timestamptz NOT NULL,
  last_missed_at timestamptz NOT NULL,
  last_sync_run_id uuid NOT NULL REFERENCES sync_runs(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE metric_windows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  external_item_id text,
  window_from timestamptz NOT NULL,
  window_to timestamptz NOT NULL,
  impressions bigint CHECK (impressions IS NULL OR impressions >= 0),
  views bigint CHECK (views IS NULL OR views >= 0),
  contacts bigint CHECK (contacts IS NULL OR contacts >= 0),
  qualified_leads bigint CHECK (qualified_leads IS NULL OR qualified_leads >= 0),
  spend_kopecks bigint CHECK (spend_kopecks IS NULL OR spend_kopecks >= 0),
  revenue_kopecks bigint CHECK (revenue_kopecks IS NULL OR revenue_kopecks >= 0),
  source text NOT NULL CHECK (source IN ('avito','crm','derived')),
  captured_at timestamptz NOT NULL,
  CHECK (window_to > window_from),
  UNIQUE (listing_id, source, window_from, window_to, captured_at)
);

CREATE INDEX metric_windows_listing_time_idx
  ON metric_windows(listing_id, window_from, window_to);

CREATE TABLE source_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL,
  source_record_id text,
  entity_type text NOT NULL,
  entity_id uuid,
  observed_at timestamptz NOT NULL,
  verified_at timestamptz,
  confidence numeric(5,4) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  payload jsonb NOT NULL,
  payload_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX source_records_entity_idx
  ON source_records(entity_type, entity_id, observed_at DESC);

COMMIT;
