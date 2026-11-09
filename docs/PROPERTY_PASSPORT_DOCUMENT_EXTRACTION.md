# Property Passport Document Extraction

## Implemented
- Safe filename, format and size validation.
- DOCX text extraction from `word/document.xml` using Node built-ins; macros and external relationships are not executed.
- UTF-8 TXT extraction.
- Paragraph-level source references are retained and passed to the explicit-label fact extractor.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB.
- `POST /api/property-passport/extract` provides stateless preview.
- `POST /api/property-passports` stores the original bytes, SHA-256, extraction snapshot and fact records when PostgreSQL is configured.
- The Content Studio UI requires a named employee to explicitly confirm selected facts before transferring them into the listing form.
- Confirmations and subsequent reviews are recorded in immutable event history.

## Not yet implemented
- PDF text extraction and OCR for scanned documents/images.
- Page-level PDF citations; DOCX provenance currently uses paragraph numbers.
- Direct generator handoff from a persistent passport object. The existing listing form and `POST /api/draft` remain the generation path.
- Full conflict-resolution interface; conflicts remain blocked in the current UI and must be resolved through the review API or source correction.

## Trust boundary
Document text is untrusted input. Extracted facts remain `EXTRACTED_UNCONFIRMED`; none are preselected. A named employee must explicitly confirm facts. Missing required fields are stored as `MISSING`. Contradictory values remain `CONFLICTING` until an explicit reviewed value is submitted. Only `USER_CONFIRMED` facts are exposed by the confirmed-facts store method.

Never upload a person's identity passport, personal data, bank details or access credentials. No Avito/CRM connection, publishing or account mutation is included.
