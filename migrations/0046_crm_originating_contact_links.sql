BEGIN;

-- Preserve the original CONTACT identity on every later CRM pipeline event.
-- Legacy rows remain NULL and are not retroactively attributed by personKey.
ALTER TABLE lead_events
  ADD COLUMN IF NOT EXISTS originating_contact_source_record_id text;

CREATE INDEX IF NOT EXISTS lead_events_originating_contact_idx
  ON lead_events(source, originating_contact_source_record_id, occurred_at)
  WHERE originating_contact_source_record_id IS NOT NULL;

ALTER TABLE lead_events
  ADD CONSTRAINT lead_events_originating_contact_not_self_check
  CHECK (
    originating_contact_source_record_id IS NULL
    OR (source = 'crm' AND stage <> 'CONTACT'
      AND source_record_id IS NOT NULL
      AND originating_contact_source_record_id <> source_record_id)
  );

COMMIT;
