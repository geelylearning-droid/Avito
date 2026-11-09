# Property Passport Document Extraction

## Implemented
- Safe format/size/name validation for document input.
- DOCX text extraction from `word/document.xml` using Node built-ins; no macros or external relationships are executed.
- UTF-8 TXT extraction.
- Paragraph-level source references are retained and passed to the explicit-label fact extractor.
- Extracted text is limited to 100,000 characters; uploaded bytes are limited to 10 MiB.
- `POST /api/property-passport/extract` accepts the raw document bytes and the URL-encoded original filename in `X-File-Name`.
- Content Studio browser panel accepts DOCX/TXT, displays extracted facts with their source paragraphs and conflicts, and requires the employee to manually select facts before transferring them into the listing form.
- Upload processing is stateless: document bytes and extracted passport data are not persisted.

## Not yet implemented
- PDF text extraction. PDF support is deliberately rejected until a maintained parser is added and tested.
- OCR for scanned documents and images.
- Persistent passport records, editable fact-review workflow, and direct mapping into a canonical verified property object.
- Automatic handoff from the confirmed form into `POST /api/draft` is still the existing employee-driven generate action.
- Page-level PDF citations. DOCX currently records paragraph number, not visual page.

## Trust boundary
Document text is untrusted input. Extracted facts remain `EXTRACTED_UNCONFIRMED`; none are preselected. The employee must explicitly select facts after checking them. Conflicting values are disabled and must be resolved manually in the source before using them. Never upload a person's identity passport, personal data, bank details or access credentials.

No Avito or CRM connection, publishing, or account mutation is included.
