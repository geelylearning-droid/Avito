BEGIN;
CREATE TABLE IF NOT EXISTS experiment_unit_contexts (
  experiment_id uuid NOT NULL REFERENCES experiments(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL,
  price_kopecks bigint,
  promoted boolean,
  listing_age_days integer,
  property_type text,
  captured_at timestamptz NOT NULL,
  PRIMARY KEY (experiment_id, unit_id)
);
COMMIT;
