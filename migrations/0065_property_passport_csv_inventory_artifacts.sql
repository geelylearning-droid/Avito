BEGIN;

-- Inventory files are operator-uploaded evidence, not public URLs.
-- Preserve the existing immutable artifact table and widen only its media-type contract.
ALTER TABLE property_passport_upload_artifacts
  DROP CONSTRAINT IF EXISTS property_passport_upload_artifacts_media_type_check;

ALTER TABLE property_passport_upload_artifacts
  ADD CONSTRAINT property_passport_upload_artifacts_media_type_check
  CHECK (media_type IN (
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'text/csv'
  ));

COMMIT;
