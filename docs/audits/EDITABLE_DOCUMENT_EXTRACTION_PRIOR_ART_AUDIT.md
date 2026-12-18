# Prior-art audit — editable document ingestion (DOCX / RTF)

**Date:** 2026-12-18  
**Decision:** DOCX first, RTF second. PDF parsing is deferred. Do not implement a custom Office/RTF parser.

## Requirements
Preserve document order, heading hierarchy, paragraphs, lists, tables, hyperlinks and stable paragraph/table-cell locators. Extracted values remain CANDIDATE until reviewed. Importing creates observations linked to the uploaded artifact hash and never overwrites approved facts.

## DOCX — first priority
Candidate: [mammoth.js](https://github.com/mwilliamson/mammoth.js), BSD-2-Clause. It converts DOCX into semantic HTML and preserves common headings, paragraphs, lists, links and tables. Evaluate the exact release, license and transitive dependencies before pinning.

Guardrails: DOCX is a ZIP container, so bound compressed/uncompressed size, entry count and per-entry size; reject path traversal and ZIP bombs. Sanitize generated HTML. Attach stable traversal locators (document order, table index, row and cell index). Never fetch external linked resources. Test merged/nested tables, lists, malformed archives and unsupported Word constructs.

## RTF — second priority
Candidate: [rtf-parser](https://github.com/iarna/rtf-parser); exact release license and maintenance must be rechecked before adoption. Evaluate [rtf.js](https://github.com/tbluemel/rtf.js) only if the first candidate fails fixtures. Preserve paragraph/table boundaries where possible and surface unsupported controls or lossy structure as warnings. Bound input size and parsing time.

## Integration decision
1. DOCX first behind an application-owned `EditableDocumentExtractor` interface; parser-specific types stay outside the passport domain.
2. RTF second against the same interface and fixtures.
3. Accept bytes only from authenticated manager upload or the existing safe-fetch boundary. Parsers never receive URLs.
4. Preserve original bytes, SHA-256, filename, media type, upload time and operator identity.
5. Emit ordered `HEADING`, `PARAGRAPH`, `LIST_ITEM`, `TABLE`, `HYPERLINK` blocks with stable block/table/row/cell locators.
6. Each candidate fact references artifact ID and block/cell locator; all remain CANDIDATE.
7. Existing VERIFIED / OPERATOR_CONFIRMED facts are never silently replaced.
8. Add fixtures for DOCX headings, multi-row/merged tables, price/area/availability cells, nested tables, lists, hyperlinks, malformed ZIP, ZIP-bomb limits, RTF tables and unsupported controls.
9. PDF parsing is deferred. Do not install `pdf-parse`, `unpdf`, OCR, or a new document database in this stage.

## Status
Prior-art and architecture decision only. No package is installed and no DOCX/RTF runtime extraction is claimed yet.
