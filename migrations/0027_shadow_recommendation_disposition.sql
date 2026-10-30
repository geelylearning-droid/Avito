BEGIN;
ALTER TABLE shadow_recommendation_tracking
  ADD COLUMN IF NOT EXISTS disposition text NOT NULL DEFAULT 'PROPOSED'
    CHECK (disposition IN ('PROPOSED','ACCEPTED','REJECTED','EXPIRED','MEASURING','EVALUATED')),
  ADD COLUMN IF NOT EXISTS actor text,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS decided_at timestamptz,
  ADD COLUMN IF NOT EXISTS measurement_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS evaluated_at timestamptz;
CREATE INDEX IF NOT EXISTS shadow_recommendation_disposition_idx
  ON shadow_recommendation_tracking(disposition,recorded_at DESC);
COMMIT;
