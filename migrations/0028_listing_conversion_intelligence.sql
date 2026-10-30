BEGIN;

CREATE TABLE IF NOT EXISTS listing_conversion_feature_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  content_version_id uuid REFERENCES content_versions(id),
  captured_at timestamptz NOT NULL,
  features jsonb NOT NULL,
  performance jsonb NOT NULL,
  evidence text NOT NULL CHECK (evidence IN ('OBSERVATIONAL','INSUFFICIENT_DATA')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (listing_id, content_version_id, captured_at)
);

CREATE INDEX IF NOT EXISTS listing_conversion_feature_snapshots_listing_idx
  ON listing_conversion_feature_snapshots(listing_id, captured_at DESC);

COMMIT;
