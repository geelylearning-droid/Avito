BEGIN;
ALTER TABLE title_experiment_assignments
  ADD COLUMN IF NOT EXISTS activated_assignment_id uuid REFERENCES listing_content_assignments(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS activated_at timestamptz;
CREATE INDEX IF NOT EXISTS title_experiment_assignments_activation_idx
  ON title_experiment_assignments(experiment_id, activated_at);
COMMIT;
