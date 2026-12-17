BEGIN;

ALTER TABLE content_generation_audit
  ADD COLUMN result_payload_sha256 char(64),
  ADD CONSTRAINT content_generation_audit_result_payload_sha256_check
    CHECK (result_payload_sha256 IS NULL OR result_payload_sha256 ~ '^[0-9a-f]{64}$');

COMMENT ON COLUMN content_generation_audit.result_payload_sha256 IS
  'Canonical SHA-256 of the exact JSON result payload. Used with actor, property, passport, input hash and ordered version IDs for full idempotency reconciliation.';

COMMIT;
