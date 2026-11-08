BEGIN;
ALTER TABLE content_versions ADD COLUMN IF NOT EXISTS is_selected boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS content_versions_one_selected_per_property_idx
  ON content_versions(property_id) WHERE is_selected = true;
COMMIT;
