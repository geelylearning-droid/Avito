BEGIN;

-- New passport records must always reference a real property. NOT VALID keeps
-- historical unbound rows readable while enforcing the rule for new writes.
ALTER TABLE passport_documents
  ADD CONSTRAINT passport_documents_property_id_required
  CHECK (property_id IS NOT NULL) NOT VALID;

ALTER TABLE passport_documents
  ADD CONSTRAINT passport_documents_property_id_fk
  FOREIGN KEY (property_id) REFERENCES properties(id) ON DELETE RESTRICT NOT VALID;

COMMIT;
