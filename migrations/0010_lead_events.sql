BEGIN;
CREATE TABLE IF NOT EXISTS lead_events (
  id uuid PRIMARY KEY,
  property_id uuid,
  listing_id uuid,
  person_key text NOT NULL,
  stage text NOT NULL,
  occurred_at timestamptz NOT NULL,
  source text NOT NULL,
  first_response_seconds integer
);
CREATE INDEX IF NOT EXISTS lead_events_listing_time_idx ON lead_events(listing_id,occurred_at);
COMMIT;
