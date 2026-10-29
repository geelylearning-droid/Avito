BEGIN;
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS design text CHECK (design IN ('BEFORE_AFTER','CONTROLLED'));
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS primary_metric text;
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS minimum_denominator integer CHECK (minimum_denominator IS NULL OR minimum_denominator > 0);
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS material_change double precision CHECK (material_change IS NULL OR material_change > 0);
ALTER TABLE experiments ADD COLUMN IF NOT EXISTS controls jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMIT;
