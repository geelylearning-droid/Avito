# Property Passport Document Extraction

## Implemented

- Safe filename, format and size validation.
- DOCX extraction from `word/document.xml`; macros and external relationships are not executed. Basic two-column and label/value table rows are converted to labelled facts.
- PDF text-layer extraction with Mozilla PDF.js.
- Scanned and sparse-text PDF pages are rendered with `@napi-rs/canvas` and recognized locally with Tesseract.js using Russian and English language models.
- OCR page confidence, page number, extraction method and source quote are retained in fact provenance.
- Low-confidence OCR pages and pages that remain unreadable are explicitly reported; OCR facts remain unconfirmed.
- UTF-8 TXT extraction.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB; PDF files are limited to 200 pages.
- `POST /api/property-passport/extract` provides stateless preview.
- `POST /api/property-passports` stores original bytes, SHA-256, extraction snapshot and fact records when PostgreSQL is configured.
- The persistent upload response includes the extraction result, so the UI does not run expensive OCR twice.
- The Content Studio UI lets an employee edit extracted values, explicitly resolve detected conflicts, fill suggested missing fields and confirm selected facts under their name.
- `POST /api/draft` reloads a persistent passport object server-side and uses only `USER_CONFIRMED` facts as factual input.
- Confirmations and subsequent reviews are recorded in immutable event history.

## Not yet implemented

- OCR for images embedded inside DOCX documents and images that are not full-page PDF scans.
- Reliable reconstruction of complex multi-column PDF/DOCX tables; basic DOCX label/value rows and known PDF/OCR labels without punctuation are supported, but arbitrary merged cells and complex layouts still need review.
- UI supports explicit resolution of detected conflicts and entry of the suggested missing fields (rooms, area, price); arbitrary editing of every extracted characteristic and broader table-based field mapping remain future work.
- End-to-end OCR runtime verification against a representative collection of real scanned property passports.

## OCR runtime configuration

Tesseract.js runs inside the application process; the uploaded property document is not sent to an OCR provider. Tesseract.js language data is fetched from its configured source by default. For deterministic/offline deployment, set `TESSDATA_PATH` to a local directory containing `rus.traineddata.gz` and `eng.traineddata.gz`. The OCR worker is limited to one worker and PDF pages are rendered with a pixel budget to control memory use.

The OCR implementation uses Tesseract.js (Apache-2.0) and `@napi-rs/canvas` (MIT), not AGPL-licensed Scribe.js.

## Trust boundary

PDF, DOCX and TXT content is untrusted input. Extracted facts remain `EXTRACTED_UNCONFIRMED`; none are preselected. OCR values must be checked against the source page, especially prices, areas, room counts and addresses. Contradictory values remain `CONFLICTING` until an explicit reviewed value is submitted. Only `USER_CONFIRMED` facts are passed to the generator when a passport object is selected.

Never upload a person's identity passport, personal data, bank details or access credentials. No Avito/CRM connection, publishing or account mutation is included.


## Recommended workflow: DOCX for facts, separate photo upload

Use a text-only DOCX as the default property/complex passport. Keep only typed facts and simple label/value tables in that document. Do not embed photographs, scans of floorplans or image collages for the parser to extract. The DOCX parser intentionally reads text and basic tables only.

PDF remains a supported fallback; scanned pages may invoke OCR and cost more processing time. If the same facts can be supplied in DOCX, prefer DOCX for speed and predictable provenance. TXT is also supported by the extraction service.

Photographs enter through the separate Content Studio photo picker: select multiple files or choose a folder in a compatible desktop browser. Current photo review is temporary; images are sent to configured OpenAI Vision and are not yet stored in a persistent property media library. This is separate from passport fact extraction.

See `docs/PASSPORT_AND_MEDIA_WORKFLOW.md` for the product-level workflow and current limitations.
