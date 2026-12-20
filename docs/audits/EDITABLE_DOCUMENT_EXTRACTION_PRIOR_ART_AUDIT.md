# Prior-art audit — editable document ingestion (DOCX / RTF)

**Date:** 2026-12-20  
**Decision:** DOCX remains the implemented primary format. RTF is the next owner-approved editable format and must reuse the DOCX passport workflow. PDF is excluded from MVP by owner decision; no PDF parser is installed. XLSX remains deferred. Do not implement a custom Office/RTF parser.

## Requirements
Preserve document order, heading hierarchy, paragraphs, lists, tables, hyperlinks and stable paragraph/table-cell locators. Extracted values remain CANDIDATE until reviewed. Importing creates observations linked to the uploaded artifact hash and never overwrites approved facts.

## DOCX — first priority
Selected: [mammoth.js](https://github.com/mwilliamson/mammoth.js) **1.13.1**, BSD-2-Clause. The pinned release converts DOCX into semantic HTML and preserves common headings, paragraphs, lists, links and tables. The project declares eight runtime dependencies; exact direct pin is recorded in `package.json`. Mammoth is not a sanitizer and documents possible pathological CPU/memory behavior, so the parser now runs in a bounded worker and its HTML is parsed as inert data, never rendered.

Guardrails: DOCX is a ZIP container, so bound compressed/uncompressed size, entry count and per-entry size; reject path traversal, encrypted/ZIP64 archives and excessive compression ratios before parsing. Mammoth runs in a worker with memory and wall-clock limits, `externalFileAccess: false`, embedded style maps disabled and image embedding suppressed. Its generated HTML is parsed with [parse5](https://github.com/inikulin/parse5) **8.1.1** (MIT); only text, table structure and HTTP(S) links are projected into application blocks. Raw HTML is never rendered. Table cells receive stable `table/row/cell` locators. Mammoth versions before 1.12.2 had a prototype-pollution advisory and versions before 1.12.3 had a style-map ReDoS advisory; 1.13.1 is beyond both fixed versions. parse5 versions before 8.1.1 had an uncaught-exception denial-of-service advisory; 8.1.1 is the patched release. Current-version scanners report no direct known vulnerabilities, but this is not a substitute for transitive dependency review.

## RTF — second priority
Evaluation (2026-12-20): npm `rtf-parser@1.3.3` is ISC but inactive and lacks table support; rejected. `rtf.js@3.0.9` is MIT but is rendering-oriented and was not selected. Rust `rtf-parser-tt@0.7.0` is MIT, supports declared code pages including Windows-1251, Unicode fallback, malformed-input errors, binary `\\binN` skipping, and emits table-cell separators as tabs and row/paragraph breaks as newlines. Its public `RtfDocument::from_bytes` API handles non-UTF-8 source bytes, while the crate's optional `jsbindings` only exports the String parser; therefore the selected integration is a small project-owned wasm-bindgen adapter exposing `parse_rtf_bytes(Uint8Array)` and returning serialized document blocks. This avoids lossy byte-to-string conversion. Table rows are reconstructed from lines containing cell separators; paragraphs remain separate blocks. Preserve warnings for ambiguous tabbed paragraphs. Parser output is data only: no HTML rendering, external resources or embedded images.

## Integration decision
1. DOCX first behind an application-owned `EditableDocumentExtractor` interface; parser-specific types stay outside the passport domain.
2. RTF second against the same interface and fixtures.
3. Accept bytes only from authenticated manager upload or the existing safe-fetch boundary. Parsers never receive URLs.
4. Preserve original bytes, SHA-256, filename, media type, upload time and operator identity.
5. Emit ordered `HEADING`, `PARAGRAPH`, `LIST_ITEM`, `TABLE`, `HYPERLINK` blocks with stable block/table/row/cell locators.
6. Each candidate fact references artifact ID and block/cell locator; all remain CANDIDATE.
7. Existing VERIFIED / OPERATOR_CONFIRMED facts are never silently replaced.
8. Add fixtures for DOCX headings, multi-row/merged tables, price/area/availability cells, nested tables, lists, hyperlinks, malformed ZIP, ZIP-bomb limits, RTF tables and unsupported controls.
9. PDF and XLSX are evaluated separately in `PDF_XLSX_EXTRACTION_PRIOR_ART_AUDIT.md`; no parser is installed by that audit. OCR remains deferred until scanned-page prevalence and text-extraction failures are measured. Do not add a new document database.

## Status
**DOCX and RTF runtime extraction are implemented in the shared passport workflow.** RTF uses `rtf-parser-tt@0.7.0` behind a project-owned byte-oriented WASM adapter and bounded worker. The authenticated upload and official-site collection paths persist original bytes and provenance; stored re-extraction dispatches by media type; explicit paragraph/table-cell mappings persist evidence-linked CANDIDATE facts in a new DRAFT version. Rust fixtures and the WASM smoke test cover Windows-1251, Unicode, table boundaries, binary runs and malformed input. Application tests cover upload, stored mapping and DOCX regression. The latest application CI passed typecheck but exposed two strict byte-array assertion mismatches in collector tests; those assertions have been corrected to compare byte values, and the corrected full CI result is pending. Real developer-file/browser acceptance and live database restart persistence remain unverified.


## Cross-reference — PDF and XLSX

The separate audit dated 2026-12-18 evaluates PDF.js, read-excel-file, ExcelJS and SheetJS CE, including current security advisories and ingestion-specific guardrails. It does not authorize installing a dependency. See [PDF/XLSX extraction prior-art audit](PDF_XLSX_EXTRACTION_PRIOR_ART_AUDIT.md).
