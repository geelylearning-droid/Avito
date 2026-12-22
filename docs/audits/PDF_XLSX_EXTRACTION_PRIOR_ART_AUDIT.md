# Prior-art audit — PDF and XLSX passport ingestion

**Review date:** 2026-12-22  
**Decision:** PDF text extraction remains deferred. XLSX parser selection and the first bounded inventory-ingestion slice are implemented as a draft candidate in PR #371; they are CI/Security verified on code-bearing head `d04c1450b5f711b10f6813f1f0350f8c9500fba1`, but not merged or deployed. OCR remains a separate later slice.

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

**Decision:** not selected. Its Node dependency graph uses `unzipper-esm`; a custom bounded ZIP reader and the existing Node zlib implementation proved sufficient for the required workbook subset without adopting a second archive dependency.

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
4. Bound sheet count, rows, columns, total cells, shared-string count/length, XML depth (64 levels / 100,000 elements per XML part) and parsing time/memory. Reject external relationships and embedded objects.
5. Preserve workbook/sheet name, sheet order, row and cell coordinates, raw cell type, formula text, cached/displayed value, number format and source artifact hash. Never execute formulas or calculate values.
6. Keep formulas and cached/displayed values separate; flag stale/missing cached results for review rather than silently computing them.
7. Emit ordered sheet/row/cell blocks with stable locators such as `sheet[1]/row[14]/cell[C]`. Explicit operator mapping remains required before creating CANDIDATE passport facts.
8. Add positive fixtures for price lists, merged headers, shared strings, numeric/date cells, formulas with cached values and multiple sheets; negative fixtures for ZIP bombs, duplicate/path-traversal entries, malformed XML, external links, macros, unsupported encryption and oversized sparse sheets.

## Implemented XLSX slice — PR #371

- **Parser dependency:** exact pin `saxen@12.1.0`, MIT, zero runtime dependencies, Node >=20.12. Its strict SAX interface is used only inside an isolated worker. The package source and API were inspected; the npm metadata reports the zero-dependency package and current release. No `read-excel-file`, `unzipper-esm`, ExcelJS or SheetJS dependency was added.
- **ZIP handling:** application-owned central-directory preflight plus Node `zlib.inflateRawSync`; no archive entries are written to disk. The worker verifies local/central headers, CRC and size; rejects ZIP64, encryption, data-descriptor ZIP entries, unsupported flags/methods, duplicate/path-unsafe entries, overlapping entries, external relationships, macros, unsupported OOXML parts and decompression bombs.
- **Resource limits:** 5 MiB input, 400 ZIP entries, 8 MiB per entry, 25 MiB total decompressed bytes, 100:1 maximum compression ratio, 10 sheets, 1,000 physical rows, 40 columns, 20,000 cells per sheet, 20,000 shared strings (4,000 characters each), 8 MiB per XML part, 64 XML nesting levels / 100,000 elements per part, 10-second worker timeout and bounded worker memory.
- **OOXML projection:** reads workbook relationships, visible worksheet order/names, shared strings, styles and cell values. The first visible worksheet is imported; additional visible/hidden sheets are explicitly reported as not imported. Legacy `.xls`, `.xlsm`, external links, embedded objects, formulas without cached values and unsupported parts are rejected or skipped with an actionable warning.
- **Formula policy:** formulas are never executed. When a cached value exists, the formula is retained as the fact's `rawValue`, the cached value is normalized as the candidate value, and a freshness warning is emitted. A formula without a cached value creates no fact. Number format and exact worksheet/row/cell coordinate are retained in the evidence locator.
- **Passport integration:** XLSX and CSV use the same lot identity, validation, versioning and immutable raw-artifact persistence path. XLSX original bytes, SHA-256, uploader and media type are stored. All imported facts remain CANDIDATE. Migration `0066_property_passport_xlsx_inventory_artifacts.sql` widens the existing upload-artifact media-type constraint without replacing the prior migration.
- **Verification:** CI [51099727866](https://github.com/geelylearning-droid/Avito/actions/runs/51099727866) passed TypeScript, repository sanity and 1,367 tests (1 skipped, 0 failed); Security [51099727763](https://github.com/geelylearning-droid/Avito/actions/runs/51099727763) passed on exact verified PR head `18aa381da2e421bed0f8f7a7809c27ed4180e228`. Coverage includes data-descriptor rejection, encrypted and duplicate archive entries, path traversal, compression-ratio limits, malformed XML and excessive XML nesting. This is repository/fixture evidence, not live database or representative operator-workbook acceptance.

## Remaining implementation order

1. Validate against representative developer XLSX files when supplied; until then the parser's supported OOXML subset and first-visible-sheet rule remain explicit.
2. Keep PDF.js text extraction separate; do not introduce PDF or OCR as a prerequisite for the 300–500 apartment workflow.
3. Consider OCR only after measuring scanned-page prevalence and extraction failure rate on rights-cleared sample documents.

**Current status:** XLSX parser and CSV/XLSX inventory integration are implemented in draft PR #371 and CI/Security verified on the exact PR head above. PR #371 is not merged or deployed; no production migration was applied. PDF and OCR remain unimplemented.
