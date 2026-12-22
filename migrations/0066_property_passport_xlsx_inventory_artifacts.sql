BEGIN;

-- XLSX is another immutable operator-supplied inventory artifact.
-- Keep DOCX and CSV support intact while widening the media-type allowlist.
ALTER TABLE property_passport_upload_artifacts
  DROP CONSTRAINT IF EXISTS property_passport_upload_artifacts_media_type_check;

ALTER TABLE property_passport_upload_artifacts
  ADD CONSTRAINT property_passport_upload_artifacts_media_type_check
  CHECK (media_type IN (
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/csv',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ));

COMMIT;
