BEGIN;
CREATE INDEX IF NOT EXISTS content_versions_property_created_idx ON content_versions(property_id, created_at DESC);
COMMIT;
