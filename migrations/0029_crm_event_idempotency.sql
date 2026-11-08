BEGIN;

-- CRM event IDs are stable across exports/import retries. A partial unique
-- index keeps legacy/manual rows without source IDs valid while making
-- imported events idempotent.
ALTER TABLE lead_events
  ADD COLUMN IF NOT EXISTS source_record_id text;

CREATE UNIQUE INDEX IF NOT EXISTS lead_events_source_record_uidx
  ON lead_events(source, source_record_id)
  WHERE source_record_id IS NOT NULL;

COMMIT;
