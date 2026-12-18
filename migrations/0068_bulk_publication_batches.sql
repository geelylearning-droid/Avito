BEGIN;

CREATE TABLE bulk_publication_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by_user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL
    CHECK (length(trim(idempotency_key)) BETWEEN 8 AND 160),
  source_file_name text NOT NULL
    CHECK (length(trim(source_file_name)) BETWEEN 1 AND 180),
  source_format text NOT NULL CHECK (source_format IN ('CSV','XLSX')),
  source_sha256 char(64) NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  batch_fingerprint char(64) NOT NULL CHECK (batch_fingerprint ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'IMPORTED'
    CHECK (status IN ('IMPORTED','QUEUED','RUNNING','PAUSED','COMPLETED','FAILED','CANCELLED')),
  total_items integer NOT NULL CHECK (total_items BETWEEN 1 AND 9000),
  action_counts jsonb NOT NULL
    CHECK (jsonb_typeof(action_counts) = 'object'),
  chunk_size integer NOT NULL DEFAULT 250 CHECK (chunk_size BETWEEN 1 AND 250),
  next_sequence integer NOT NULL DEFAULT 1 CHECK (next_sequence BETWEEN 1 AND 9001),
  lease_token uuid,
  lease_expires_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR length(last_error_code) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  completed_at timestamptz,
  UNIQUE (created_by_user_id, idempotency_key),
  CHECK ((lease_token IS NULL) = (lease_expires_at IS NULL))
);

CREATE INDEX bulk_publication_batches_owner_created_idx
  ON bulk_publication_batches(created_by_user_id, created_at DESC, id DESC);

CREATE INDEX bulk_publication_batches_status_updated_idx
  ON bulk_publication_batches(status, updated_at)
  WHERE status IN ('QUEUED','RUNNING');

CREATE TABLE bulk_publication_batch_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES bulk_publication_batches(id) ON DELETE RESTRICT,
  sequence_no integer NOT NULL CHECK (sequence_no BETWEEN 1 AND 9000),
  row_number integer NOT NULL CHECK (row_number >= 2),
  source_id text CHECK (source_id IS NULL OR length(source_id) <= 240),
  content_hash char(64) NOT NULL CHECK (content_hash ~ '^[0-9a-f]{64}$'),
  action text NOT NULL CHECK (action IN ('CREATE','UPDATE_CANDIDATE','NOOP','CONFLICT')),
  status text NOT NULL CHECK (status IN ('PENDING','PROCESSING','READY','NEEDS_REVIEW','BLOCKED','NOOP','FAILED')),
  value_payload jsonb NOT NULL CHECK (jsonb_typeof(value_payload) = 'object'),
  issues jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(issues) = 'array'),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  claim_token uuid,
  lease_expires_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR length(last_error_code) <= 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (batch_id, sequence_no),
  UNIQUE (batch_id, row_number),
  CHECK (
    (status = 'PROCESSING' AND claim_token IS NOT NULL AND lease_expires_at IS NOT NULL)
    OR (status <> 'PROCESSING' AND claim_token IS NULL AND lease_expires_at IS NULL)
  )
);

CREATE INDEX bulk_publication_batch_items_work_idx
  ON bulk_publication_batch_items(batch_id, sequence_no)
  WHERE status = 'PENDING';

CREATE INDEX bulk_publication_batch_items_status_idx
  ON bulk_publication_batch_items(batch_id, status, sequence_no);

CREATE TABLE bulk_publication_batch_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id uuid NOT NULL REFERENCES bulk_publication_batches(id) ON DELETE RESTRICT,
  item_id uuid REFERENCES bulk_publication_batch_items(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (length(trim(event_type)) BETWEEN 1 AND 80),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX bulk_publication_batch_events_history_idx
  ON bulk_publication_batch_events(batch_id, created_at, id);

CREATE FUNCTION reject_bulk_publication_batch_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  RAISE EXCEPTION 'bulk publication batch events are append-only';
END;
$fn$;

CREATE TRIGGER bulk_publication_batch_events_append_only
BEFORE UPDATE OR DELETE ON bulk_publication_batch_events
FOR EACH ROW EXECUTE FUNCTION reject_bulk_publication_batch_event_mutation();

COMMENT ON TABLE bulk_publication_batches IS
  'Owner-scoped offline import jobs. Idempotency, lease and cursor state allow safe resumable processing; no Avito publication is implied.';
COMMENT ON TABLE bulk_publication_batch_items IS
  'Per-row import preview and processing state. Raw values remain JSON text and extracted facts are not automatically approved.';
COMMENT ON TABLE bulk_publication_batch_events IS
  'Append-only audit history for batch creation, queueing, worker claims, completion and pause/resume transitions.';

COMMIT;
