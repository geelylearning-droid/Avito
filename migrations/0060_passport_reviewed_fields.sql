ALTER TABLE passport_documents
  ADD COLUMN IF NOT EXISTS reviewed_fields jsonb;

COMMENT ON COLUMN passport_documents.reviewed_fields IS
  'Exact field values explicitly reviewed by an employee; generation must match this snapshot.';
