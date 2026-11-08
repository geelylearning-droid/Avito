BEGIN;

-- The daily cohort loader deliberately scans unscoped CRM stage events so
-- missing listing/contact attribution cannot silently become a zero count.
CREATE INDEX IF NOT EXISTS lead_events_unscoped_crm_stage_idx
  ON lead_events (occurred_at)
  WHERE source = 'crm'
    AND stage <> 'CONTACT'
    AND listing_id IS NULL
    AND property_id IS NULL;

CREATE INDEX IF NOT EXISTS lead_events_unscoped_crm_contact_idx
  ON lead_events (occurred_at)
  WHERE source = 'crm'
    AND stage = 'CONTACT'
    AND listing_id IS NULL
    AND property_id IS NULL;

COMMIT;
