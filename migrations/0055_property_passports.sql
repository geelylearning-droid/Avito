BEGIN;

CREATE TABLE IF NOT EXISTS property_passport_objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label text NOT NULL DEFAULT 'Новый объект' CHECK (length(label) BETWEEN 1 AND 240),
  status text NOT NULL DEFAULT 'NEEDS_REVIEW' CHECK (status IN ('NEEDS_REVIEW','READY','BLOCKED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS property_passport_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL REFERENCES property_passport_objects(id) ON DELETE RESTRICT,
  file_name text NOT NULL CHECK (length(file_name) BETWEEN 1 AND 180),
  format text NOT NULL CHECK (format IN ('DOCX','PDF','TXT')),
  byte_size integer NOT NULL CHECK (byte_size BETWEEN 1 AND 10485760),
  sha256 char(64) NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  content bytea NOT NULL,
  extraction jsonb NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (octet_length(content) = byte_size)
);
CREATE INDEX IF NOT EXISTS property_passport_documents_object_idx
  ON property_passport_documents(object_id, uploaded_at DESC);

CREATE TABLE IF NOT EXISTS property_passport_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL REFERENCES property_passport_objects(id) ON DELETE RESTRICT,
  document_id uuid REFERENCES property_passport_documents(id) ON DELETE RESTRICT,
  fact_key text NOT NULL,
  fact_value jsonb,
  status text NOT NULL CHECK (status IN ('EXTRACTED_UNCONFIRMED','USER_CONFIRMED','CONFLICTING','MISSING','UNVERIFIED')),
  sources jsonb NOT NULL DEFAULT '[]'::jsonb,
  confirmed_by text,
  confirmed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(object_id, fact_key),
  CHECK ((status = 'USER_CONFIRMED' AND confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL) OR status <> 'USER_CONFIRMED')
);
CREATE INDEX IF NOT EXISTS property_passport_facts_object_idx
  ON property_passport_facts(object_id, fact_key);

CREATE TABLE IF NOT EXISTS property_passport_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_id uuid NOT NULL REFERENCES property_passport_objects(id) ON DELETE RESTRICT,
  fact_id uuid REFERENCES property_passport_facts(id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN ('OBJECT_CREATED','DOCUMENT_UPLOADED','FACT_EXTRACTED','FACT_CONFIRMED','FACT_REJECTED','FACT_EDITED','CONFLICT_RESOLVED')),
  actor text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS property_passport_events_history_idx
  ON property_passport_events(object_id, occurred_at, id);

CREATE OR REPLACE FUNCTION reject_property_passport_immutable_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Property passport source documents and events are immutable';
END;
$$;
DROP TRIGGER IF EXISTS property_passport_documents_immutable ON property_passport_documents;
CREATE TRIGGER property_passport_documents_immutable
BEFORE UPDATE OR DELETE ON property_passport_documents
FOR EACH ROW EXECUTE FUNCTION reject_property_passport_immutable_mutation();
DROP TRIGGER IF EXISTS property_passport_events_immutable ON property_passport_events;
CREATE TRIGGER property_passport_events_immutable
BEFORE UPDATE OR DELETE ON property_passport_events
FOR EACH ROW EXECUTE FUNCTION reject_property_passport_immutable_mutation();

COMMIT;
