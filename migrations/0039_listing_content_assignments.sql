BEGIN;
CREATE TABLE IF NOT EXISTS listing_content_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  content_version_id uuid NOT NULL REFERENCES content_versions(id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  source text NOT NULL CHECK (source IN ('operator','avito_sync','system')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR ends_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS listing_content_assignments_one_active_idx
  ON listing_content_assignments(listing_id) WHERE ends_at IS NULL;
CREATE INDEX IF NOT EXISTS listing_content_assignments_history_idx
  ON listing_content_assignments(listing_id, starts_at DESC);
COMMIT;
