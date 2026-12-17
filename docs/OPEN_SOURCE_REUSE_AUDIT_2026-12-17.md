# Open-source reuse audit and controlled evaluation plan — 2026-12-17

**Status:** RESEARCH RECORDED / NO NEW RUNTIME DEPENDENCIES / PASSPORT BENCHMARK NOT YET RUN / BULK REUSE AUDIT RECORDED  
**Scope:** Bulk Publication Studio, passport extraction, XML feed architecture, Photo Intelligence.  
**Working branch:** `docs/delivery-plan-progress-2026-12-17` (PR #202).  
**Authority:** architecture and evaluation plan only. No merge, live integration, Avito/CRM access or publication is authorized.

## 1. Executive decision

Do not adopt a third-party end-to-end product or copy code from the audited repositories. Keep the existing Content Studio domain model, bulk batch manager, property-scoped authorization, fact provenance and employee review flow.

Use external projects as follows:

| Candidate | Observed capability | License evidence | Decision |
|---|---|---|---|
| `ispras/dedoc` | Python document extraction for DOC/DOCX, PDF, XLS/XLSX, HTML, archives and images; logical structure, text and tables; OCR support | Apache-2.0 is declared in project metadata and LICENSE.txt | Benchmark as an optional document-extraction adapter; do not add dependency before measured comparison |
| `samsgates/doc-parse` | Multi-format document pipeline, OCR providers, API/worker/CLI and quality-oriented processing | Apache-2.0 declared in project metadata | Defer; early version and materially larger operational footprint than current text-only passport workflow |
| `y471n/zero-shot-listing-photo-ranking` | CLIP/SigLIP zero-shot room classification and visual attribute scoring | README claims MIT; no separate LICENSE file was found in the inspected repository tree | Research reference only until licensing is clarified; no production dependency |
| `Web-A1/avito` | Excel-to-feed processing, XML generation and run planning for construction-material listings | No license file found | Architecture reference only; do not copy code |
| `nick4man/victory` | Real-estate property model and Avito XML mapper/builder; other marketplace adapters | No license file found | Architecture reference only; do not copy code |
| `JeBance/realtor-api` | Real-estate domain/schema exploration and planned feed capabilities | MIT stated in README; separate license file not found during inspection | Reference for vocabulary only; not a mature exporter |
| `elchin92/avito-mcp` | Avito API tooling, including Autoload-oriented operations | MIT declared in repository | Potential future API integration research only; not a feed builder and not to connect now |
| `openarsenalspecs/CommonsHome` | Broad real-estate application | AGPL-3.0-or-later | Reject for current architecture unless a separate copyleft review explicitly approves it |

A public repository is not automatically reusable. No code from repositories with missing/unverified licenses is to be copied. For every adopted dependency, record exact package version, license text, transitive notices, security posture and update policy.

## 2. Existing implementation baseline

### Passport extraction

The current application already uses:
- Mammoth for DOCX text extraction.
- PDF.js legacy Node build for text-layer PDF extraction.

The current documented workflow supports DOCX and text-based PDF up to 10 MiB, 100 PDF pages and 1 MiB extracted text. Scanned PDFs without a text layer are rejected. Embedded images are ignored. OCR is deliberately out of scope.

Extracted field suggestions are not verified facts. The employee must explicitly review and confirm every recognized field. The parser version is stored with the imported document. The generator is blocked until the reviewed field snapshot matches the submitted values.

See `docs/PASSPORT_IMPORT.md`.

### Bulk publication

B1a–B1f are implemented in stacked Draft PRs and exact-head CI verified according to the delivery ledger. This includes CSV/XLSX/ZIP intake, persisted owner-scoped batch state, resumable bounded processing, authenticated upload/monitoring, a one-shot intake worker and PostgreSQL acceptance for 9,000 rows. The batch pipeline still does not imply field mapping, inventory reconciliation, XML generation or Avito submission are complete.

### Photo intelligence

The existing product has its own photo metadata and evidence-gated cover recommendation work. A CLIP/SigLIP research project may inform future visual features, but its model scores are not evidence of Avito CTR, conversion, rank or sales lift.

## 3. Controlled Dedoc vs current-parser benchmark

**Benchmark status: NOT RUN.** No representative property-passport files were available in the repository review context. Do not invent benchmark scores or infer a winner from README claims.

### 3.1 Dataset

When sanitized sample passports are supplied, assemble a fixed evaluation set of 12–20 documents, or all available documents if fewer:
- DOCX with ordinary paragraphs and headings;
- DOCX with tables and merged cells, if present in real samples;
- text-layer PDF with ordinary paragraphs;
- text-layer PDF with tables, page breaks and multi-column layout, if present;
- malformed/edge-case files as a separate robustness subset.

Scanned/image-only PDFs are a separate exploratory subset. They must not be mixed into the primary comparison because the current production contract rejects them and OCR is not approved.

Remove names, phone numbers, exact personal addresses, signatures, cadastral identifiers and other personal data unless they are essential to a field-level test. Keep property facts needed for evaluation. Store samples only in the approved test fixture area with restricted access; do not upload them to public repositories.

### 3.2 Ground truth

Two reviewers should independently record the expected extracted text and a small set of business-critical passport fields, resolving disagreements before scoring. The expected values must be taken from the source document, not generated by either parser.

Critical fields include (only when present): city, district, address/locality, property type, rooms, total area, kitchen area, floor, floors total, price, building/complex, condition/renovation, key amenities and availability. Keep “not present”, “ambiguous” and “conflicting” distinct from empty or zero.

### 3.3 Fair comparison

Run the exact same immutable files through:
1. Current production path: Mammoth for DOCX and PDF.js for PDF.
2. Dedoc with a pinned version and recorded configuration.

Use the same downstream label-to-field mapper for both extracted-text outputs. Do not tune the mapper separately per parser during the first pass. Record parser versions, options, environment, CPU/memory, file hashes and errors.

Compare:
- file-level extraction success and failure classification;
- text completeness and reading order;
- critical-field exact match and normalized match;
- table cell/value retention and row/column association;
- page coverage and duplicate/missing text;
- ambiguous/conflicting value detection;
- latency and peak memory;
- deterministic output across repeated runs;
- safe handling of malformed files and resource limits.

Report results per format and per field, not just one aggregate score. Averages must not hide a regression in price, area, room count or address extraction.

### 3.4 Decision gate

Keep the existing Mammoth/PDF.js path unless Dedoc demonstrates a material, repeatable improvement on the representative passport set without regression on critical fields or unacceptable operational cost.

A candidate must also:
- preserve source-to-extracted-value traceability;
- expose parser/version metadata;
- respect upload, page, decompression, memory and execution-time limits;
- fail closed on malformed or oversized inputs;
- run without sending passport content to an unapproved external service;
- support the existing employee review gate without auto-confirming facts.

If the benchmark is too small or ground truth is disputed, record “данных недостаточно” and retain the current parser. Do not make OCR a prerequisite for B2.

## 4. Bulk Publication comparative reuse audit

A separate, deeper comparison was completed in [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md). It found a residential-real-estate Avito mapper/XML feed in nick4man/victory, generic PostgreSQL queue candidates (pg-boss and graphile-worker), reusable XML serializer/validation packages, and API contract/MCP tooling. Key decisions: keep B1; treat nick4man/victory and Web-A1/avito as pattern-only because licensing/test/domain gaps prevent direct reuse; run a pg-boss-vs-current-worker spike before building worker orchestration; prefer fast-xml-builder for a later B3 proof, with official Avito schema still mandatory; defer API/MCP integration.

## 5. XML/feed architecture findings

The audited repositories support one reusable architectural pattern: maintain one canonical internal property model and implement marketplace-specific feed adapters around it. This is a design reference, not a reason to adopt their schemas or code.

For Avito:
- do not infer XML tags, category slugs, enums, media limits or feed limits from third-party implementations;
- use only a verified official category contract for a category-specific serializer;
- preserve immutable feed snapshots and source-record → internal-property → feed-item identity;
- keep feed generation and any future upload trigger separate;
- keep Autoload submission disabled until a separate owner authorization and official/account-level contract verification.

The mirrored Autoload documentation is discovery evidence only. It is not official account-level confirmation. See `docs/BULK_PUBLICATION_STUDIO.md`.

## 6. Photo Intelligence findings

The CLIP/SigLIP listing-photo project demonstrates a useful experimental decomposition: scene/room classification, visual quality and interpretable image attributes. Its published example set is small and its “demand proxy” is not a measured Avito outcome.

If a later experiment is authorized:
- use real property photos with permission and remove identifying/personal details where possible;
- compare model output with blinded human review;
- measure rank stability under prompt/model changes;
- keep room classification, technical quality and aesthetic heuristics as separate signals;
- do not call any score “CTR prediction” or “demand” without representative outcome data;
- connect cover-image changes to real impressions/views only after official data access is separately authorized and a controlled experiment is possible.

## 7. Implementation consequences

1. Keep the current parser in production; do not add Dedoc or doc-parse to runtime dependencies yet.
2. Keep only the optional passport-parser comparison paused until representative sanitized documents are available. This parser benchmark is not a blanket blocker for Bulk Publication B2. B2 field mapping/reconciliation may proceed once the authoritative internal inventory source contract is explicit. For B2 worker orchestration, run the pg-boss comparison before building a scheduler/continuous worker; preserve our batch tables as the canonical business ledger.
3. Do not create a second batch manager, property model, feed builder or photo-analysis pipeline.
4. Add a parser adapter boundary only if the benchmark justifies multiple engines; keep the canonical output format and provenance independent of any parser vendor.
5. Resume B2 with versioned field mappings, source-level provenance, ambiguity/conflict handling and employee review. Parser output remains a suggestion, never a verified fact.
6. Treat XML generation as blocked on verified official real-estate category schemas. fast-xml-builder is the preferred serializer candidate for a bounded proof; fast-xml-validator is only a possible internal business-rule layer, not XSD or Avito acceptance.
7. Keep all Avito/CRM integrations and live publication out of scope.

## 8. Next actions and evidence status

| Action | Status | Exit evidence |
|---|---|---|
| Repository/license/code audit | IMPLEMENTED (bounded research) | Findings and license caveats recorded in this document and the dedicated Bulk Publication audit |
| Confirm current parser baseline | IMPLEMENTED (documentation/source contract) | Mammoth + PDF.js recorded in `docs/PASSPORT_IMPORT.md` |
| Build sanitized benchmark corpus | BLOCKED — sample files unavailable | Fixed file hashes, format inventory and privacy review |
| Create ground-truth field annotations | NOT STARTED | Reviewer-agreed expected values |
| Run current parser and Dedoc on identical corpus | NOT STARTED | Reproducible per-file/per-field results |
| Decide whether to adopt Dedoc | NOT STARTED | Evidence-backed decision against the gate in §3.4 |
| Compare pg-boss with current bulk worker | IMPLEMENTED — source-level architecture decision | Defer pg-boss for current B1; runtime spike only if measured B2/B3 orchestration needs justify it |
| Verify official real-estate XML schema | BLOCKED | Official category contract and field matrix |
| Prove fast-xml-builder against official XML fixtures | BLOCKED | Deterministic generated feed and local contract validation |
| Resume B2 mapping implementation | READY AFTER INTERNAL INVENTORY SOURCE CONTRACT | Versioned mapping contract, source provenance and review rules approved; parser benchmark is not a prerequisite unless changing parser |

**No CI claim is made for this research document until automatic CI completes on the exact PR head. No employee acceptance is claimed.**
