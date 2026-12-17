BEGIN;

CREATE TABLE bulk_publication_mapping_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL UNIQUE REFERENCES bulk_publication_batches(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  mapping_snapshot_id uuid NOT NULL UNIQUE REFERENCES bulk_publication_batch_mapping_snapshots(id) ON DELETE RESTRICT,
  snapshot_sha256 char(64) NOT NULL CHECK (snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
  next_sequence integer NOT NULL DEFAULT 1 CHECK (next_sequence BETWEEN 1 AND 9001),
  chunk_size integer NOT NULL DEFAULT 250 CHECK (chunk_size BETWEEN 1 AND 250),
  lease_token uuid,
  lease_expires_at timestamptz,
  claimed_item_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  processed_items integer NOT NULL DEFAULT 0 CHECK (processed_items BETWEEN 0 AND 9000),
  blocked_items integer NOT NULL DEFAULT 0 CHECK (blocked_items BETWEEN 0 AND 9000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((lease_token IS NULL) = (lease_expires_at IS NULL))
);

CREATE INDEX bulk_publication_mapping_runs_runnable_idx
  ON bulk_publication_mapping_runs(status, updated_at)
  WHERE status IN ('PENDING','RUNNING');

CREATE TABLE bulk_publication_batch_item_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mapping_run_id uuid NOT NULL REFERENCES bulk_publication_mapping_runs(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES bulk_publication_batches(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES bulk_publication_batch_items(id) ON DELETE RESTRICT,
  sequence_no integer NOT NULL CHECK (sequence_no BETWEEN 1 AND 9000),
  row_number integer NOT NULL CHECK (row_number >= 2),
  source_id text,
  mapped_fields jsonb NOT NULL CHECK (jsonb_typeof(mapped_fields) = 'object'),
  provenance jsonb NOT NULL CHECK (jsonb_typeof(provenance) = 'object'),
  issues jsonb NOT NULL CHECK (jsonb_typeof(issues) = 'array'),
  readiness text NOT NULL CHECK (readiness IN ('NEEDS_REVIEW','BLOCKED')),
  snapshot_sha256 char(64) NOT NULL CHECK (snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (mapping_run_id, item_id),
  UNIQUE (mapping_run_id, sequence_no)
);

CREATE INDEX bulk_publication_batch_item_mappings_source_idx
  ON bulk_publication_batch_item_mappings(mapping_run_id, source_id)
  WHERE source_id IS NOT NULL;

CREATE FUNCTION reject_bulk_publication_mapping_result_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication mapping results are immutable';
END;
$fn$;

CREATE TRIGGER bulk_publication_mapping_results_immutable
BEFORE UPDATE OR DELETE ON bulk_publication_batch_item_mappings
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_mapping_result_mutation();

COMMENT ON TABLE bulk_publication_mapping_runs IS
  'Durable, resumable offline field-mapping jobs pinned to one immutable batch mapping snapshot.';
COMMENT ON TABLE bulk_publication_batch_item_mappings IS
  'Immutable mapped row output with source provenance. Values remain unverified and require review; no listing records are mutated.';

COMMIT;
