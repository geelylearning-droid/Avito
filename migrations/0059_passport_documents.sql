CREATE TABLE IF NOT EXISTS passport_documents (
  id uuid PRIMARY KEY,
  property_id uuid,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  byte_size integer NOT NULL CHECK (byte_size > 0 AND byte_size <= 10485760),
  sha256 char(64) NOT NULL,
  storage_key text NOT NULL UNIQUE,
  extracted_text text NOT NULL,
  extracted_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  parser_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('EXTRACTED','REVIEWED','REJECTED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS passport_documents_property_created_idx
  ON passport_documents(property_id, created_at DESC);
