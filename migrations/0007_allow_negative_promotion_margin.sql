BEGIN;

ALTER TABLE promotion_experiment_observations
  DROP CONSTRAINT IF EXISTS promotion_experiment_observations_margin_kopecks_check;

COMMIT;
