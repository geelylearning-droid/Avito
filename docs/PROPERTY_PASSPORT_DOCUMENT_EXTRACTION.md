# Property Passport Document Extraction

## Implemented
- Safe format/size/name validation for document input.
- DOCX text extraction from `word/document.xml` using Node built-ins; no macros or external relationships are executed.
- UTF-8 TXT extraction for deterministic tests and manual text workflows.
- Paragraph-level source references are retained and can be passed into the explicit-label fact extractor.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB.

## Not yet implemented
- PDF text extraction. PDF support is deliberately rejected until a maintained parser is added and tested.
- OCR for scanned documents and images.
- Upload endpoint, multipart handling, browser upload UI, persistence, fact confirmation and handoff into `POST /api/draft`.
- Page-level PDF citations. DOCX currently records paragraph number, not visual page.

## Trust boundary
Document text is untrusted input. Extracted facts remain `EXTRACTED_UNCONFIRMED`; the employee must confirm every material fact before generation. A conflicting value remains unresolved. Never upload a person's identity passport, personal data, bank details or access credentials.

No Avito or CRM connection, publishing, or account mutation is included.
