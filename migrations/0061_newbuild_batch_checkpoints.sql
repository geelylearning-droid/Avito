BEGIN;

-- Operational checkpoints only. Canonical apartment facts and generated copy remain
-- in the existing passport and content-version aggregates.
CREATE TABLE IF NOT EXISTS newbuild_batch_runs (
  batch_id text PRIMARY KEY CHECK (length(batch_id) BETWEEN 1 AND 160),
  idempotency_key char(64) NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  passport_id text NOT NULL CHECK (length(passport_id) BETWEEN 1 AND 160),
  passport_version integer NOT NULL CHECK (passport_version > 0),
  construction_stage text NOT NULL CHECK (construction_stage IN ('PLANNED','UNDER_CONSTRUCTION','COMMISSIONED','UNKNOWN')),
  generation_context_hash char(64) NOT NULL CHECK (generation_context_hash ~ '^[a-f0-9]{64} jsonb NOT NULL CHECK (jsonb_typeof(selected_lot_ids) = 'array'),
  status text NOT NULL CHECK (status IN ('QUEUED','RUNNING','PARTIAL','COMPLETED','FAILED')),
  requested_count integer NOT NULL CHECK (requested_count BETWEEN 1 AND 500),
  unique_count integer NOT NULL CHECK (unique_count BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'COMPLETED' AND completed_at IS NOT NULL)
      OR (status <> 'COMPLETED' AND completed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS newbuild_batch_runs_passport_idx
  ON newbuild_batch_runs(passport_id, passport_version, created_at DESC);
CREATE INDEX IF NOT EXISTS newbuild_batch_runs_status_idx
  ON newbuild_batch_runs(status, updated_at);

CREATE TABLE IF NOT EXISTS newbuild_batch_lot_checkpoints (
  batch_id text NOT NULL REFERENCES newbuild_batch_runs(batch_id) ON DELETE CASCADE,
  lot_id text NOT NULL CHECK (length(lot_id) BETWEEN 1 AND 160),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 1024),
  status text NOT NULL CHECK (status IN ('PENDING','RUNNING','GENERATED','BLOCKED','FAILED')),
  content_version_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(content_version_ids) = 'array'),
  error_message text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (batch_id, lot_id),
  UNIQUE (batch_id, idempotency_key),
  CHECK ((status IN ('GENERATED','BLOCKED') AND completed_at IS NOT NULL)
      OR status NOT IN ('GENERATED','BLOCKED'))
);
CREATE INDEX IF NOT EXISTS newbuild_batch_lot_status_idx
  ON newbuild_batch_lot_checkpoints(batch_id, status, updated_at);

-- A retry of the same lot/context must not create duplicate content versions
-- if the process stops after content persistence but before checkpoint commit.
CREATE UNIQUE INDEX IF NOT EXISTS content_versions_batch_lot_angle_uidx
  ON content_versions ((generator->>'batchLotIdempotencyKey'), (generator->>'angle'))
  WHERE generator ? 'batchLotIdempotencyKey' AND generator ? 'angle';

COMMIT;
),
  selected_lot_ids jsonb NOT NULL CHECK (jsonb_typeof(selected_lot_ids) = 'array'),
  status text NOT NULL CHECK (status IN ('QUEUED','RUNNING','PARTIAL','COMPLETED','FAILED')),
  requested_count integer NOT NULL CHECK (requested_count BETWEEN 1 AND 500),
  unique_count integer NOT NULL CHECK (unique_count BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK ((status = 'COMPLETED' AND completed_at IS NOT NULL)
      OR (status <> 'COMPLETED' AND completed_at IS NULL))
);
CREATE INDEX IF NOT EXISTS newbuild_batch_runs_passport_idx
  ON newbuild_batch_runs(passport_id, passport_version, created_at DESC);
CREATE INDEX IF NOT EXISTS newbuild_batch_runs_status_idx
  ON newbuild_batch_runs(status, updated_at);

CREATE TABLE IF NOT EXISTS newbuild_batch_lot_checkpoints (
  batch_id text NOT NULL REFERENCES newbuild_batch_runs(batch_id) ON DELETE CASCADE,
  lot_id text NOT NULL CHECK (length(lot_id) BETWEEN 1 AND 160),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 1024),
  status text NOT NULL CHECK (status IN ('PENDING','RUNNING','GENERATED','BLOCKED','FAILED')),
  content_version_ids jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(content_version_ids) = 'array'),
  error_message text,
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (batch_id, lot_id),
  UNIQUE (batch_id, idempotency_key),
  CHECK ((status IN ('GENERATED','BLOCKED') AND completed_at IS NOT NULL)
      OR status NOT IN ('GENERATED','BLOCKED'))
);
CREATE INDEX IF NOT EXISTS newbuild_batch_lot_status_idx
  ON newbuild_batch_lot_checkpoints(batch_id, status, updated_at);

COMMIT;
