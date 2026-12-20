BEGIN;

-- Reusable cache for public research sources. This is operational state, not passport evidence:
-- a cached response becomes evidence only when a later run registers it in an immutable passport version.
CREATE TABLE IF NOT EXISTS property_research_source_cache (
  cache_key char(64) PRIMARY KEY CHECK (cache_key ~ '^[a-f0-9]{64}$'),
  canonical_url text NOT NULL CHECK (canonical_url ~ '^https?://'),
  origin text NOT NULL,
  fetched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  http_status integer NOT NULL CHECK (http_status BETWEEN 100 AND 599),
  content_type text,
  etag text,
  last_modified text,
  content_sha256 char(64) NOT NULL CHECK (content_sha256 ~ '^[a-fA-F0-9]{64}$'),
  content_bytes bytea NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size >= 0),
  CHECK (octet_length(content_bytes) = byte_size),
  CHECK (expires_at > fetched_at)
);
CREATE INDEX IF NOT EXISTS property_research_source_cache_expiry_idx
  ON property_research_source_cache(expires_at);
CREATE INDEX IF NOT EXISTS property_research_source_cache_origin_idx
  ON property_research_source_cache(origin, fetched_at DESC);

-- Durable resumable runs. Checkpoints contain only operational progress and references;
-- canonical facts/evidence remain in immutable property_passport_versions.
CREATE TABLE IF NOT EXISTS property_research_runs (
  run_id text PRIMARY KEY CHECK (length(run_id) BETWEEN 1 AND 160),
  passport_id text,
  status text NOT NULL CHECK (status IN ('QUEUED','RUNNING','PAUSED','COMPLETED','FAILED','CANCELLED')),
  input_kind text NOT NULL CHECK (input_kind IN ('PUBLIC_URL','COMPLEX_NAME')),
  input_value text NOT NULL CHECK (length(input_value) BETWEEN 1 AND 2048),
  resolved_complex_name text,
  resolved_city text,
  checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_count integer NOT NULL DEFAULT 0 CHECK (source_count >= 0),
  fetch_count integer NOT NULL DEFAULT 0 CHECK (fetch_count >= 0),
  cache_hit_count integer NOT NULL DEFAULT 0 CHECK (cache_hit_count >= 0),
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  last_error_code text,
  last_error_message text,
  CHECK ((status = 'COMPLETED' AND completed_at IS NOT NULL)
      OR (status <> 'COMPLETED' AND completed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS property_research_runs_status_updated_idx
  ON property_research_runs(status, updated_at);
CREATE INDEX IF NOT EXISTS property_research_runs_passport_idx
  ON property_research_runs(passport_id, updated_at DESC)
  WHERE passport_id IS NOT NULL;

COMMIT;
