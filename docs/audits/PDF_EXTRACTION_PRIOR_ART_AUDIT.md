# SUPERSEDED — PDF extraction audit (2026-12-18)

Product decision changed: prioritize editable DOCX and RTF; PDF parsing is deferred. Do not use this audit as implementation authorization. See `EDITABLE_DOCUMENT_EXTRACTION_PRIOR_ART_AUDIT.md`.

---

# Prior-art audit — PDF/document extraction for Property Passport

**Date:** 2026-12-18  
**Scope:** P1.7, text-based project declarations, price lists and developer presentations.  
**Decision:** reuse a maintained parser behind a narrow, bounded adapter; do not build a PDF parser or OCR engine from scratch.

## Candidates reviewed

### 1. mehmet-kozan/pdf-parse

Repository: https://github.com/mehmet-kozan/pdf-parse  
License: Apache-2.0 (confirmed by the repository's license link).  
Runtime: documented support for Node.js 20 (>=20.16), 22, 23 and 24. Our project declares Node >=22.

The README documents:
- text extraction with page selection;
- table extraction through `getTable()`;
- metadata and page information;
- image extraction and screenshots;
- explicit parser destruction in a `finally` block;
- support for in-memory binary input.

Fit:
- table extraction is directly relevant to price lists, unit inventories and project declarations;
- Node 22 compatibility matches the repository runtime;
- Apache-2.0 is compatible with commercial use subject to preserving required notices;
- a narrow wrapper can keep parser-specific types out of the passport domain.

Limitations / guardrails:
- parser output is untrusted candidate evidence, not verified property data;
- package support for scanned-page OCR is not claimed;
- do not use its URL-loading API for user-supplied URLs: bytes must first pass through our existing SSRF-safe fetch boundary or come from operator upload;
- enforce byte size, page count, parser deadline and memory limits outside the library;
- always destroy parser resources;
- table extraction is a heuristic candidate structure and requires fixture evaluation against Russian developer documents;
- pin an exact package version and inspect transitive dependencies/security advisories before adding it.

Sources: https://github.com/mehmet-kozan/pdf-parse and its Apache-2.0 license.

### 2. unjs/unpdf

Repository: https://github.com/unjs/unpdf  
License: MIT (confirmed in the repository README).  
Current README: Node.js 24+, Bun, browsers and serverless runtimes. It exposes text and positioned text items, which can support coordinate-aware layout analysis.

Fit:
- useful alternative if positioned text or cross-runtime extraction becomes important;
- MIT license and a PDF.js-based implementation.

Limitations:
- current documented Node requirement is 24+, while our project only requires Node >=22;
- the documented API does not provide a ready table extraction method;
- therefore it is not the first choice for this P1.7 slice.

Source: https://github.com/unjs/unpdf.

### 3. stevendecock/pdftables-ts

Repository: https://github.com/stevendecock/pdftables-ts  
The project describes coordinate-based table reconstruction and uses pdfjs-dist. It is a useful specialized reference, but it introduces another table reconstruction layer and a separate compatibility/license/dependency review. Do not add it in the first slice unless fixtures show pdf-parse table output is insufficient.

Source: https://github.com/stevendecock/pdftables-ts.

### 4. adrienjoly/npm-pdfreader

Repository: https://github.com/adrienjoly/npm-pdfreader  
It extracts positioned text and tables, but is based on pdf2json and explicitly does not support photographed/scanned text. Its dependency lineage and parser robustness need a separate review; no reason to add it alongside pdf-parse at the start.

Source: https://github.com/adrienjoly/npm-pdfreader.

## Integration decision

1. Use `pdf-parse` as the first candidate library, behind an application-owned interface.
2. Feed it only already-downloaded bytes; no URL fetching, redirects, cookies or authentication inside the parser.
3. Enforce maximum file bytes, maximum pages, execution deadline and memory boundary before exposing extraction to the rest of the system.
4. Emit page-scoped text evidence and table-cell candidates with source artifact hash, page number and parser locator.
5. Keep all extracted facts in `CANDIDATE` status. Never promote prices, apartment availability, handover dates, mortgage terms or area values automatically.
6. If the PDF is image-only or text extraction is empty/low-confidence, return `OCR_REQUIRED` / review status. Do not silently invent OCR output.
7. Preserve the original uploaded/fetched PDF artifact and hash; extraction output is derived data, not a replacement for the source.
8. Add fixture PDFs for text paragraphs, Russian tables, multi-page tables, malformed files, encrypted files, empty/scanned pages and oversized/page-limit cases before enabling live sources.

No package dependency or runtime integration is added by this audit alone.
