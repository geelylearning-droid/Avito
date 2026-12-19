BEGIN;

CREATE TABLE IF NOT EXISTS content_studio_work_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operator_id text NOT NULL CHECK (length(operator_id) BETWEEN 1 AND 160),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  task_type text NOT NULL CHECK (task_type IN (
    'DATA_INTAKE','PASSPORT','COPY_REVIEW','PHOTO_SELECTION','PUBLICATION_PREP','REWORK'
  )),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at > started_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS content_studio_work_sessions_one_active_operator_idx
  ON content_studio_work_sessions(operator_id) WHERE ended_at IS NULL;

CREATE INDEX IF NOT EXISTS content_studio_work_sessions_property_started_idx
  ON content_studio_work_sessions(property_id, started_at DESC);

CREATE INDEX IF NOT EXISTS content_studio_work_sessions_operator_started_idx
  ON content_studio_work_sessions(operator_id, started_at DESC);

COMMIT;
