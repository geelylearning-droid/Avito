# Prior-art audit — PDF and XLSX passport ingestion

**Review date:** 2026-12-18  
**Decision:** prior-art review completed; no parser dependency selected or installed. PDF text extraction and XLSX workbook extraction remain unimplemented. OCR is a separate later slice.

## Existing project boundary to reuse

- Keep the existing application-owned document-extraction boundary and passport candidate adapter. Parser-specific objects must not leak into the domain model.
- Reuse the current authenticated upload / safe-fetch boundaries and immutable artifact storage: original bytes, SHA-256, source, uploader, timestamp and media type.
- Reuse the existing ZIP central-directory preflight approach from `docx-zip-guard.ts`, but do not reuse its DOCX-specific package checks unchanged. XLSX needs its own OOXML allowlist and size/entry budgets.
- Extracted values remain CANDIDATE. Preserve exact source locators and distinguish formula text from cached/displayed cell values. No parser may infer or verify semantic property facts.

## PDF prior-art

### Candidate: Mozilla PDF.js / `pdfjs-dist`

- Official repository: https://github.com/mozilla/pdf.js
- Package: https://www.npmjs.com/package/pdfjs-dist
- License: Apache-2.0.
- npm package metadata reviewed on 2026-12-18 reports `6.5.438`, zero declared runtime dependencies and built-in TypeScript declarations.
- Mozilla's Node example uses `getDocument()`, iterates pages and extracts `getTextContent()`; this is sufficient for a text-first PDF adapter without building a PDF viewer: https://github.com/mozilla/pdf.js/blob/master/examples/node/getinfo.mjs
- Security: GHSA-hq66-cqwq-w95j / CVE-2026-16633 affected PDF.js versions from 5.6.83 until the fix in 6.2.108 when scripting was enabled. Pin a release at or above 6.2.108 and explicitly disable scripting; use a worker/process boundary, strict input/page/text limits and no browser rendering surface. Advisory: https://github.com/mozilla/pdf.js/security/advisories/GHSA-hq66-cqwq-w95j

**Decision:** preferred PDF text-extraction candidate, subject to a focused dependency/runtime compatibility check against the repository's Node version and a hostile-PDF fixture suite. Do not add a viewer or renderer. A page with no extractable text must return `OCR_REQUIRED` / `NO_TEXT_LAYER`, not a guessed transcript. OCR is not included in this selection.

## XLSX prior-art

### Candidate A: `read-excel-file`

- Source: https://github.com/catamphetamine/read-excel-file (GitHub backup; package documentation identifies GitLab as the primary project source).
- npm package: https://www.npmjs.com/package/read-excel-file
- License: MIT. Read-only focus and row/cell-oriented output make it a closer fit than a full workbook editor.
- Its documented Node path uses `unzipper-esm`; XML parsing is performed by a streaming parser. Package release lines and dependency declarations have changed, so the exact npm tarball, lockfile graph and parser versions must be pinned and reviewed before adoption.
- Do not assume the security status of `unzipper-esm` from the similarly named `unzipper` package, or vice versa. Inspect the exact fork source and resolved version. Do not use any archive extractor that writes untrusted entries to disk.
- If the resolved graph contains `@xmldom/xmldom`, require at least 0.9.12: the 0.9.0–0.9.11 line had multiple XML parser/serializer validation and denial-of-service advisories. Example: https://github.com/advisories/GHSA-6h8r-xr42-gp59

**Decision:** best functional candidate for a focused XLSX reader, but **not approved for installation yet**. First verify the exact published package graph, archive parser implementation and security advisories. Apply our own archive preflight and hard resource limits regardless of library safeguards.

### Candidate B: ExcelJS

- Repository: https://github.com/exceljs/exceljs
- License: MIT; current repository package metadata reports 4.4.0.
- It is a broad workbook reader/writer, not a narrow ingestion parser. Its package declares multiple runtime dependencies, including `unzipper ^0.10.11`.
- The `unzipper` 0.10.x line is within the affected range of GHSA-2756-j7rr-9464 / CVE-2026-59972. The advisory describes a high-severity ZIP path traversal issue; the first confirmed safe version is 0.12.5. ExcelJS's current semver range cannot resolve that patched release without an override/fork and compatibility testing.
- Advisory: https://github.com/advisories/GHSA-2756-j7rr-9464

**Decision:** do not select ExcelJS for this ingestion slice unless its dependency constraint is safely resolved and tested. Its wider feature set and dependency graph are not justified for read-only extraction.

### Candidate C: SheetJS Community Edition

- Current source repository: https://git.sheetjs.com/SheetJS/sheetjs
- The project states SheetJS CE is Apache-2.0; repository migration and distribution path differ from the historical GitHub/npm setup.
- The historical npm `xlsx` package has a known maintenance/distribution problem. The GitHub advisory for CVE-2024-22363 states versions before 0.20.2 are affected by ReDoS and that the fixed 0.20.2 package is distributed through the official SheetJS CDN rather than npm: https://github.com/advisories/GHSA-5pgg-2g8v-p4x9
- Official installation documentation references the 0.20.3 tarball: https://docs.sheetjs.com/docs/getting-started/installation/frameworks/

**Decision:** technically viable alternative, but do not install the historical npm `xlsx` package blindly. If reconsidered, pin the official tarball by immutable version and integrity hash, verify its license and dependency contents, and test the exact distribution artifact.

## Required XLSX safety and provenance contract

1. Accept only `.xlsx` initially; reject legacy `.xls`, macro-enabled `.xlsm`, encrypted and unsupported containers.
2. Preflight ZIP central directory before decompression: input bytes, entry count, per-entry and total uncompressed bytes, compression ratio, duplicate names, path safety, encryption, ZIP64 policy, local-header bounds and required OOXML parts.
3. Never extract archive entries to a filesystem path. Read only the allowlisted workbook parts required for shared strings, workbook/sheet relationships, styles and selected worksheets.
4. Bound sheet count, rows, columns, total cells, shared-string count/length, XML depth and parsing time/memory. Reject external relationships and embedded objects.
5. Preserve workbook/sheet name, sheet order, row and cell coordinates, raw cell type, formula text, cached/displayed value, number format and source artifact hash. Never execute formulas or calculate values.
6. Keep formulas and cached/displayed values separate; flag stale/missing cached results for review rather than silently computing them.
7. Emit ordered sheet/row/cell blocks with stable locators such as `sheet[1]/row[14]/cell[C]`. Explicit operator mapping remains required before creating CANDIDATE passport facts.
8. Add positive fixtures for price lists, merged headers, shared strings, numeric/date cells, formulas with cached values and multiple sheets; negative fixtures for ZIP bombs, duplicate/path-traversal entries, malformed XML, external links, macros, unsupported encryption and oversized sparse sheets.

## Implementation order and gate

1. Complete dependency-source and lockfile review for the chosen XLSX candidate.
2. Add PDF.js text-only adapter and fixtures as a separate commit; no OCR in that commit.
3. Add XLSX adapter behind the same document extractor interface, only after the dependency decision above.
4. Validate locators and candidate mappings against representative manager-supplied PDF price lists and XLSX inventory files.
5. Consider OCR only after measuring the proportion of scanned pages and the extraction failure rate on rights-cleared sample documents.

**Current status:** audit only. No package was installed, no parser code was added, no PDF/XLSX file was ingested, and no production acceptance is claimed.


## PDF implementation update — 2026-12-20

The selected PDF.js approach has moved from design into the passport ingestion implementation. The current slice includes a dedicated Worker, bounded text extraction, page-addressable locators, original PDF artifact persistence, explicit field/scope/subject mapping, stored-artifact re-extraction and candidate-fact versioning. The operator UI/API accepts PDF alongside DOCX; scanned pages are identified but not OCR-processed. PDF bytes retain SHA-256 and original storage metadata. Every mapped value remains CANDIDATE.

The first parser-only CI run passed TypeScript but exposed worker out-of-memory failures in two PDF extraction tests at the initial 160 MiB old-generation cap. The worker cap has been raised to 512 MiB (young generation 64 MiB), while page/item/text/time bounds remain in place. The follow-up CI run is the verification gate. This is not yet a browser/live-database acceptance claim. XLSX remains deferred pending its separate dependency and format-safety decision.


**Verification result — 2026-12-20:** commit `8901a0f7ffabac3326fa4aeba26a20a7cbce6ea3` passed CI: TypeScript, repository sanity, 1,264 tests passed, 1 skipped, 0 failed. Security scan passed. PDF parser, PDF-to-passport ingestion, stored-PDF mapping and PDF field suggestions are covered by automated tests. Browser/operator acceptance with real developer PDFs and live PostgreSQL persistence remains outstanding. The 512 MiB worker old-generation cap resolved the earlier parser-worker OOM failures.
