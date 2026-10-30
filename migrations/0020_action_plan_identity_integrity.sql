BEGIN;

ALTER TABLE action_plans
  ADD CONSTRAINT action_plans_id_nonblank CHECK (btrim(id::text) <> ''),
  ADD CONSTRAINT action_plans_decision_id_nonblank CHECK (btrim(decision_id::text) <> ''),
  ADD CONSTRAINT action_plans_action_type_nonblank CHECK (btrim(action_type) <> ''),
  ADD CONSTRAINT action_plans_payload_hash_nonblank CHECK (btrim(payload_hash) <> ''),
  ADD CONSTRAINT action_plans_idempotency_key_nonblank CHECK (idempotency_key IS NOT NULL AND btrim(idempotency_key) <> '');

COMMIT;
