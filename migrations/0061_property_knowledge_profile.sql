BEGIN;

CREATE TABLE property_knowledge_profiles (
  property_id uuid PRIMARY KEY REFERENCES properties(id) ON DELETE CASCADE,
  schema_version integer NOT NULL DEFAULT 1 CHECK (schema_version > 0),
  profile_status text NOT NULL DEFAULT 'INCOMPLETE'
    CHECK (profile_status IN ('INCOMPLETE','REVIEW_REQUIRED','READY')),
  last_reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE knowledge_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL UNIQUE,
  display_name text NOT NULL,
  source_type text NOT NULL
    CHECK (source_type IN ('official','developer','government','marketplace','operator','other')),
  access_mode text NOT NULL
    CHECK (access_mode IN ('public','authorized','manual','derived')),
  access_review_status text NOT NULL DEFAULT 'pending'
    CHECK (access_review_status IN ('pending','approved','blocked','revoked')),
  trust_level smallint CHECK (trust_level IS NULL OR trust_level BETWEEN 1 AND 5),
  base_url text,
  terms_url text,
  reviewed_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE property_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  scope text NOT NULL
    CHECK (scope IN ('unit','building','complex','location','transaction')),
  field_key text NOT NULL CHECK (length(trim(field_key)) BETWEEN 1 AND 120),
  origin_key text UNIQUE,
  value jsonb NOT NULL,
  normalized_value text NOT NULL CHECK (length(trim(normalized_value)) > 0),
  status text NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('confirmed','pending_review','conflict','rejected','stale','unknown')),
  confidence numeric(5,4) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  valid_until timestamptz,
  verified_at timestamptz,
  review_note text,
  supersedes_fact_id uuid REFERENCES property_facts(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_facts_lookup_idx
  ON property_facts(property_id, scope, field_key, status, created_at DESC);

CREATE INDEX property_facts_freshness_idx
  ON property_facts(property_id, valid_until)
  WHERE status = 'confirmed' AND valid_until IS NOT NULL;

CREATE TABLE property_fact_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fact_id uuid NOT NULL REFERENCES property_facts(id) ON DELETE CASCADE,
  source_id uuid REFERENCES knowledge_sources(id) ON DELETE SET NULL,
  source_record_id uuid REFERENCES source_records(id) ON DELETE SET NULL,
  source_url text,
  excerpt text,
  observed_at timestamptz NOT NULL,
  evidence_role text NOT NULL DEFAULT 'supports'
    CHECK (evidence_role IN ('supports','contradicts','context')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_id IS NOT NULL OR source_record_id IS NOT NULL OR source_url IS NOT NULL)
);

CREATE UNIQUE INDEX property_fact_evidence_passport_origin_idx
  ON property_fact_evidence(source_url)
  WHERE source_url LIKE 'passport-document:%';

CREATE INDEX property_fact_evidence_fact_idx
  ON property_fact_evidence(fact_id, observed_at DESC);

CREATE INDEX property_fact_evidence_source_idx
  ON property_fact_evidence(source_id, observed_at DESC)
  WHERE source_id IS NOT NULL;

COMMENT ON TABLE property_knowledge_profiles IS
  'Canonical property knowledge profile; individual facts retain scope, provenance, verification status and freshness.';
COMMENT ON TABLE knowledge_sources IS
  'Registry of public or explicitly authorized sources; access approval is required before automated collection.';
COMMENT ON TABLE property_facts IS
  'Atomic property facts. AI confidence alone never changes a fact to confirmed.';
COMMENT ON TABLE property_fact_evidence IS
  'Evidence and provenance supporting, contradicting or contextualizing an individual fact.';

COMMIT;
