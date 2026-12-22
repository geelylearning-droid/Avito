BEGIN;

-- Keep the original attempt start timestamp stable for audit/UI purposes.
-- Lease expiry is refreshed independently by worker heartbeats.
ALTER TABLE newbuild_batch_lot_checkpoints
  ADD COLUMN IF NOT EXISTS lease_expires_at timestamptz;

-- Preserve existing in-flight leases when upgrading from the started_at-based
-- lease implementation. The last heartbeat was stored in started_at.
UPDATE newbuild_batch_lot_checkpoints
SET lease_expires_at = started_at + interval '30 minutes'
WHERE status = 'RUNNING'
  AND lease_expires_at IS NULL
  AND started_at IS NOT NULL;

COMMIT;
