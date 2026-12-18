BEGIN;

ALTER TABLE bulk_publication_batches
  ADD COLUMN mapping_status text NOT NULL DEFAULT 'NOT_QUEUED'
    CHECK (mapping_status IN ('NOT_QUEUED','QUEUED','RUNNING','COMPLETED','FAILED')),
  ADD COLUMN mapping_next_sequence integer NOT NULL DEFAULT 1
    CHECK (mapping_next_sequence BETWEEN 1 AND 9001),
  ADD COLUMN mapping_started_at timestamptz,
  ADD COLUMN mapping_completed_at timestamptz;

ALTER TABLE bulk_publication_batch_items
  ADD COLUMN mapping_status text NOT NULL DEFAULT 'PENDING'
    CHECK (mapping_status IN ('PENDING','APPLIED','BLOCKED','SKIPPED')),
  ADD COLUMN mapped_payload jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(mapped_payload) = 'object'),
  ADD COLUMN field_provenance jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(field_provenance) = 'object'),
  ADD COLUMN mapping_issues jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(mapping_issues) = 'array'),
  ADD COLUMN mapping_snapshot_sha256 char(64)
    CHECK (mapping_snapshot_sha256 IS NULL OR mapping_snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  ADD COLUMN mapping_processed_at timestamptz;

-- Batches that already had an immutable mapping snapshot before this migration
-- must enter the new mapping stage too. Imported batches wait until intake completes.
UPDATE bulk_publication_batches batch
SET mapping_status='QUEUED', mapping_next_sequence=1
WHERE batch.mapping_status='NOT_QUEUED'
  AND EXISTS (
    SELECT 1 FROM bulk_publication_batch_mapping_snapshots snapshot
    WHERE snapshot.batch_id=batch.id AND snapshot.owner_user_id=batch.created_by_user_id
  );

CREATE INDEX bulk_publication_mapping_batches_work_idx
  ON bulk_publication_batches(mapping_status, updated_at, id)
  WHERE status = 'COMPLETED' AND mapping_status IN ('QUEUED','RUNNING');

CREATE INDEX bulk_publication_mapping_items_work_idx
  ON bulk_publication_batch_items(batch_id, sequence_no)
  WHERE mapping_status = 'PENDING';

COMMENT ON COLUMN bulk_publication_batches.mapping_status IS
  'Independent, resumable offline mapping stage. It never authorizes listing publication.';
COMMENT ON COLUMN bulk_publication_batch_items.mapped_payload IS
  'Canonical mapped values derived from the immutable batch mapping snapshot; source values remain in value_payload.';
COMMENT ON COLUMN bulk_publication_batch_items.field_provenance IS
  'Per-field raw source, transformation, source row/file and immutable mapping snapshot provenance.';
COMMENT ON COLUMN bulk_publication_batch_items.mapping_issues IS
  'Row-level mapping diagnostics, separate from import and passport/reconciliation review gates.';

COMMIT;
