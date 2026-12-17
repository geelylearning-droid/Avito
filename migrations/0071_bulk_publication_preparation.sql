BEGIN;

ALTER TABLE content_generation_audit
  ADD COLUMN idempotency_key text,
  ADD COLUMN result_payload jsonb,
  ADD CONSTRAINT content_generation_audit_idempotency_key_check
    CHECK (idempotency_key IS NULL OR length(trim(idempotency_key)) BETWEEN 8 AND 200),
  ADD CONSTRAINT content_generation_audit_result_payload_check
    CHECK (result_payload IS NULL OR jsonb_typeof(result_payload) = 'object');

CREATE UNIQUE INDEX content_generation_audit_idempotency_key_uidx
  ON content_generation_audit(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

COMMENT ON COLUMN content_generation_audit.idempotency_key IS
  'Stable batch-item generation key. A unique key prevents duplicate generation effects after worker interruption.';
COMMENT ON COLUMN content_generation_audit.result_payload IS
  'Exact generated response snapshot returned on idempotent retry; immutable with the append-only audit row.';

ALTER TABLE bulk_publication_batches
  ADD COLUMN preparation_status text NOT NULL DEFAULT 'NOT_QUEUED'
    CHECK (preparation_status IN ('NOT_QUEUED','QUEUED','RUNNING','PAUSED','COMPLETED','FAILED')),
  ADD COLUMN preparation_next_sequence integer NOT NULL DEFAULT 1
    CHECK (preparation_next_sequence BETWEEN 1 AND 9001),
  ADD COLUMN preparation_lease_token uuid,
  ADD COLUMN preparation_lease_expires_at timestamptz,
  ADD COLUMN preparation_started_at timestamptz,
  ADD COLUMN preparation_completed_at timestamptz;

ALTER TABLE bulk_publication_batch_items
  ADD COLUMN preparation_status text NOT NULL DEFAULT 'PENDING'
    CHECK (preparation_status IN ('PENDING','PROCESSING','GENERATED_NEEDS_REVIEW','BLOCKED','FAILED','SKIPPED')),
  ADD COLUMN preparation_claim_token uuid,
  ADD COLUMN preparation_lease_expires_at timestamptz,
  ADD COLUMN preparation_attempts integer NOT NULL DEFAULT 0
    CHECK (preparation_attempts >= 0),
  ADD COLUMN preparation_result jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(preparation_result) = 'object'),
  ADD COLUMN preparation_issues jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(preparation_issues) = 'array'),
  ADD COLUMN preparation_processed_at timestamptz;

CREATE INDEX bulk_publication_preparation_batches_work_idx
  ON bulk_publication_batches(preparation_status, updated_at, id)
  WHERE status='COMPLETED' AND mapping_status='COMPLETED'
    AND preparation_status IN ('QUEUED','RUNNING');

CREATE INDEX bulk_publication_preparation_items_work_idx
  ON bulk_publication_batch_items(batch_id, sequence_no)
  WHERE preparation_status='PENDING';

COMMENT ON COLUMN bulk_publication_batches.preparation_status IS
  'Independent resumable preparation stage on the existing bulk batch ledger; this is not a second queue.';
COMMENT ON COLUMN bulk_publication_batch_items.preparation_result IS
  'Per-object reviewed draft response snapshot. Generated content remains unapproved and unpublished.';
COMMENT ON COLUMN bulk_publication_batch_items.preparation_issues IS
  'Per-object preparation blockers and diagnostics, separate from import and mapping issues.';

COMMIT;
