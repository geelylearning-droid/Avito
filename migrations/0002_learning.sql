BEGIN;

CREATE TABLE decisions (
  id uuid PRIMARY KEY,
  property_id uuid REFERENCES properties(id),
  listing_id uuid REFERENCES listings(id),
  problem text NOT NULL,
  evidence jsonb NOT NULL,
  hypothesis text NOT NULL,
  recommended_action jsonb NOT NULL,
  expected_effect jsonb NOT NULL,
  confidence numeric(5,4) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  cost_kopecks bigint CHECK (cost_kopecks IS NULL OR cost_kopecks >= 0),
  risk text NOT NULL CHECK (risk IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  autonomy_level text NOT NULL CHECK (autonomy_level IN ('L0','L1','L2','L3')),
  measurement_plan jsonb NOT NULL,
  rollback_condition jsonb NOT NULL,
  policy_version text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE INDEX decisions_listing_created_idx ON decisions(listing_id, created_at DESC);

CREATE TABLE decision_journal (
  id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  disposition text NOT NULL CHECK (disposition IN ('PROPOSED','ACCEPTED','REJECTED','EXPIRED','MEASURING','EVALUATED')),
  actor text,
  reason text,
  decided_at timestamptz,
  measurement_started_at timestamptz,
  evaluated_at timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX decision_journal_decision_idx ON decision_journal(decision_id, recorded_at DESC);

CREATE TABLE outcomes (
  id uuid PRIMARY KEY,
  decision_id uuid NOT NULL REFERENCES decisions(id) ON DELETE CASCADE,
  metric text NOT NULL,
  baseline jsonb NOT NULL,
  observed jsonb NOT NULL,
  absolute_change double precision,
  relative_change double precision,
  verdict text NOT NULL CHECK (verdict IN ('IMPROVED','WORSENED','NO_CLEAR_CHANGE','INSUFFICIENT_DATA')),
  causal_claim_allowed boolean NOT NULL DEFAULT false CHECK (causal_claim_allowed = false),
  evaluated_at timestamptz NOT NULL
);

CREATE INDEX outcomes_decision_idx ON outcomes(decision_id, evaluated_at DESC);

CREATE TABLE learning_evidence (
  hypothesis_key text PRIMARY KEY,
  observations integer NOT NULL CHECK (observations >= 0),
  improved integer NOT NULL CHECK (improved >= 0),
  worsened integer NOT NULL CHECK (worsened >= 0),
  unclear integer NOT NULL CHECK (unclear >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (improved + worsened + unclear = observations)
);

CREATE TABLE experiments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  decision_id uuid NOT NULL REFERENCES decisions(id),
  listing_id uuid NOT NULL REFERENCES listings(id),
  hypothesis_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('PLANNED','RUNNING','COMPLETED','CANCELLED')),
  changed_factor text NOT NULL,
  baseline_from timestamptz,
  baseline_to timestamptz,
  experiment_from timestamptz,
  experiment_to timestamptz,
  control_notes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (baseline_to IS NULL OR baseline_from IS NOT NULL),
  CHECK (experiment_to IS NULL OR experiment_from IS NOT NULL)
);

COMMIT;
