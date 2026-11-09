# Property Passport Document Extraction

## Implemented
- Safe filename, format and size validation.
- DOCX text extraction from `word/document.xml` using Node built-ins; macros and external relationships are not executed.
- UTF-8 TXT extraction.
- Paragraph-level source references are retained and passed to the explicit-label fact extractor.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB.
- `POST /api/property-passport/extract` provides stateless preview.
- `POST /api/property-passports` stores the original bytes, SHA-256, extraction snapshot and fact records when PostgreSQL is configured.
- The Content Studio UI requires a named employee to explicitly confirm selected facts before they can be used.
- `POST /api/draft` can load a persistent passport object by ID and uses only its `USER_CONFIRMED` facts as factual input; unconfirmed, conflicting, missing and unverified facts are excluded.
- Confirmations and subsequent reviews are recorded in immutable event history.

## Not yet implemented
- PDF text extraction and OCR for scanned documents/images.
- Page-level PDF citations; DOCX provenance currently uses paragraph numbers.
- Full editing and conflict-resolution interface for missing/conflicting facts; the review API exists, but the UI is still partial.

## Trust boundary
PDF, DOCX and TXT content is untrusted input. PDF files are limited to 10 MiB and 200 pages. PDF pages with a text layer are extracted directly; pages without one are sent to local Tesseract.js OCR using Russian and English models. The document itself is processed in the application process and is not uploaded to an OCR provider. By default, language data is downloaded from Tesseract.js configured language-data source; set `TESSDATA_PATH` to a local directory containing `rus.traineddata.gz` and `eng.traineddata.gz` for offline/self-hosted language data. Extracted facts remain `EXTRACTED_UNCONFIRMED`; none are preselected. A named employee must explicitly confirm facts. Missing required fields are stored as `MISSING`. Contradictory values remain `CONFLICTING` until an explicit reviewed value is submitted. Only `USER_CONFIRMED` facts are passed to the generator when a passport object is selected.

Never upload a person's identity passport, personal data, bank details or access credentials. No Avito/CRM connection, publishing or account mutation is included.
