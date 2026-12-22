BEGIN;

-- A fresh fencing token is issued for every claim/reclaim attempt. Workers
-- must present that token for heartbeat, success, or failure checkpoint writes.
ALTER TABLE newbuild_batch_lot_checkpoints
  ADD COLUMN IF NOT EXISTS lease_token text;

COMMIT;
