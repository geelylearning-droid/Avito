BEGIN;

ALTER TABLE content_generation_audit
  ADD COLUMN result_payload_sha256 char(64),
  ADD CONSTRAINT content_generation_audit_result_payload_sha256_check
    CHECK (result_payload_sha256 IS NULL OR
      (length(result_payload_sha256)=64 AND result_payload_sha256 !~ '[^0-9a-f]'));

COMMENT ON COLUMN content_generation_audit.result_payload_sha256 IS
  'Canonical SHA-256 of the exact JSON result payload. Used with actor, property, passport, input hash and ordered version IDs for full idempotency reconciliation.';

ALTER TABLE bulk_publication_batch_items
  ADD COLUMN preparation_property_id uuid REFERENCES properties(id) ON DELETE RESTRICT,
  ADD COLUMN preparation_passport_id uuid REFERENCES passport_documents(id) ON DELETE RESTRICT,
  ADD CONSTRAINT bulk_preparation_identity_binding_pair_check
    CHECK ((preparation_property_id IS NULL AND preparation_passport_id IS NULL)
        OR (preparation_property_id IS NOT NULL AND preparation_passport_id IS NOT NULL));

COMMENT ON COLUMN bulk_publication_batch_items.preparation_property_id IS
  'Exact canonical property resolved from the immutable source namespace + source ID under the active item lease.';
COMMENT ON COLUMN bulk_publication_batch_items.preparation_passport_id IS
  'Exact REVIEWED passport bound to the resolved property; rechecked in the final draft persistence transaction.';

COMMIT;
