BEGIN;

ALTER TABLE daily_listing_trend_observations
  ADD COLUMN IF NOT EXISTS crm_contacts bigint CHECK (crm_contacts IS NULL OR crm_contacts >= 0),
  ADD COLUMN IF NOT EXISTS viewings bigint CHECK (viewings IS NULL OR viewings >= 0),
  ADD COLUMN IF NOT EXISTS reservations bigint CHECK (reservations IS NULL OR reservations >= 0),
  ADD COLUMN IF NOT EXISTS deals bigint CHECK (deals IS NULL OR deals >= 0),
  ADD COLUMN IF NOT EXISTS lost bigint CHECK (lost IS NULL OR lost >= 0);

COMMIT;
