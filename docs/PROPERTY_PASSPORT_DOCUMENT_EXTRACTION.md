# Property Passport Document Extraction

## Agreed format

DOCX is the primary format for a property passport. The passport contains text describing the property; photos and other media are selected separately from the computer or a local folder in Photo Intelligence.

## Supported input

- DOCX extracted from `word/document.xml`. Macros and external relationships are not executed. Basic two-column and label/value table rows are converted to labelled source rows.
- Searchable PDF through Mozilla PDF.js. Every page must contain a selectable text layer.
- UTF-8 TXT for simple imports.
- Scanned/image-only PDFs are intentionally rejected with an instruction to convert the source to DOCX. There is no OCR engine, OCR language download or `TESSDATA_PATH` configuration in this workflow.
- Images embedded inside DOCX are ignored and do not need to be extracted.

## Extraction and review

- Safe filename, format and size validation.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB; PDF files are limited to 200 pages.
- Paragraphs and simple table rows retain a source paragraph number; PDF lines retain page provenance.
- `POST /api/property-passport/extract` provides a stateless preview.
- `POST /api/property-passports` stores original bytes, SHA-256, extraction snapshot and fact records when PostgreSQL is configured.
- The persistent upload response includes the extraction result, so the UI does not parse the same document twice.
- The Content Studio UI lets an employee edit extracted values, explicitly resolve detected conflicts, fill suggested missing fields and confirm selected facts under their name.
- `POST /api/draft` reloads a persistent passport object server-side and uses only `USER_CONFIRMED` facts as factual input.
- Confirmations and subsequent reviews are recorded in immutable event history.

## Known limitations

- Complex merged or multi-column DOCX tables are not reconstructed reliably; check their values in the review screen.
- Arbitrary editing of every possible characteristic and broader table-based field mapping remain future work.
- No OCR is run on scans or pictures placed inside a DOCX.

## Trust boundary

DOCX, PDF and TXT content is untrusted input. Extracted facts remain `EXTRACTED_UNCONFIRMED`; none are preselected. Contradictory values remain `CONFLICTING` until an explicit reviewed value is submitted. Only `USER_CONFIRMED` facts are passed to the generator when a passport object is selected.

Never upload a person's identity passport, personal data, bank details or access credentials. No Avito/CRM connection, publishing or account mutation is included.
