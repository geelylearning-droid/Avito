BEGIN;
CREATE TABLE IF NOT EXISTS content_versions (
  id uuid PRIMARY KEY,
  property_id uuid NOT NULL,
  listing_id uuid,
  title text NOT NULL,
  description text NOT NULL,
  audience text,
  selling_points jsonb NOT NULL DEFAULT '[]',
  claims jsonb NOT NULL DEFAULT '[]',
  generator jsonb,
  compliance_status text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS content_versions_listing_created_idx ON content_versions(listing_id,created_at DESC);
COMMIT;
