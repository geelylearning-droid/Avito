# Automated ЖК Passport Intake

**Decision date:** 2026-12-21  
**Status:** product direction accepted; implementation not yet complete.

## Product rule

The resulting passport is not a raw data dump. It must support the targeted buyer-led research and marketing profile defined in [Targeted ЖК Research Protocol](../skills/avito-property-passport/references/TARGETED_JK_RESEARCH_PROTOCOL.md) and [Complex Marketing Profile contract](COMPLEX_MARKETING_PROFILE.md). The goal is the full product path: ЖК query → useful passport + marketing profile → ready listing → authorized publication. The current intake slice does not itself implement listing publication.

The default path to a ЖК passport must not require the operator to create a detailed draft, register a source, create building/lot subjects, assign pages, map document fragments, or type facts.

The operator supplies one starting point:
- ЖК name; or
- a public URL for the ЖК / developer project page.

The system then discovers permitted sources, collects available material, extracts and normalizes facts, resolves project/building/lot identity where evidence supports it, creates the passport structure, and saves a useful draft. It asks the operator only about material ambiguity that cannot be resolved safely.

Optional files and notes enrich the result; they are not prerequisites.

## Required operator experience

1. **Start:** one field accepts a ЖК name or URL; one action starts collection.
2. **Discover:** the system finds the official developer project site and permitted public project documents/registries. Source access rules, SSRF protections, rate limits and source provenance remain mandatory. No login/CAPTCHA/anti-bot bypass.
3. **Collect:** crawl relevant pages and supported documents automatically within bounded limits.
4. **Understand:** classify each observation as complex-, building- or lot-scoped. Create building/lot subjects only when identity is supported by evidence. Keep ambiguous observations in an unresolved evidence queue; never attach them to the complex merely to avoid asking a question.
5. **Build:** normalize facts, preserve raw values and exact evidence, deduplicate, identify conflicts/staleness, and generate the complex/building/lot passport plus a separate evidence-based marketing profile.
6. **Save:** persist an immutable DRAFT version automatically, including useful partial results.
7. **Review exceptions:** show only high-impact conflicts, uncertain identity/scope, missing critical data, and unsupported sources. The operator does not approve every extracted fragment one by one.

## Trust and quality rules

- Extracted data remains CANDIDATE until it satisfies the existing field-specific evidence/review policy. Do not silently promote candidates to VERIFIED.
- Keep source claims distinct from independently verified facts and editorial hypotheses.
- Never invent current price, availability, mortgage approval, delivery dates, legal status, walking times or media rights.
- Preserve conflicting observations and their sources; do not use last-write-wins.
- Do not let a building- or lot-specific fact leak into the complex scope.
- A partial passport is still useful: save what is supported and label gaps honestly.
- Existing publication/readiness gates remain unchanged.

## Current implementation gap

The existing collector is a useful foundation but is not yet an automatic passport creator:
- `POST /api/property-passport/collect` requires a prebuilt passport, a registered official source, a source ID, a version number and explicit page assignments.
- The collector's `assignPage` callback is caller-supplied. Unassigned pages do not produce facts.
- The current UI makes manual creation, DOCX/RTF upload and page mapping prominent; automatic collection is optional and happens after a passport exists.
- DOCX/RTF ingestion still requires manual mapping/review. PDF is not currently parsed.
- Discovery is bounded to same-origin links from the supplied seed page; broad multi-source discovery and official-register integration are not implemented.

## Implementation sequence

### A1 — Make the one-input path real
- Add an intake command that accepts a ЖК name or URL without requiring an existing passport.
- For a URL, validate and resolve the public origin safely. For a name, discover candidate official project sources through an approved search/source adapter; do not guess a URL.
- Create the initial complex identity, source record and passport draft internally.
- Reuse the current safe fetcher, page discovery, extractors, merge logic and PostgreSQL immutable version store.

### A2 — Remove mandatory page mapping
- Add evidence-based automatic page classification for Complex / Building / Lot.
- Extract stable identity keys from structured metadata, page content, URL patterns and official documents.
- Create subjects automatically only when confidence and identity constraints pass.
- Put ambiguous pages/facts into an unresolved queue, not into a blocking manual mapping form.
- Preserve all current scope and applicability validation.

### A3 — Improve document coverage only where it materially helps
- Automatically fetch and parse supported public documents discovered on official pages.
- Prioritize PDF only after the PDF/XLSX prior-art/security audit already in the repository is applied.
- Reuse one extraction/evidence contract; no parallel document subsystem.

### A4 — Make the result the primary UI
- Replace the current passport-first manual workflow with a single name/URL intake.
- Show collection progress and then a completed/partial passport with evidence, conflicts and only necessary questions.
- Move manual fact entry, explicit mappings and advanced source controls behind optional recovery/override actions.
- Do not make the user perform a sequence of setup operations to get a first useful passport.

## Acceptance criteria

A test using only a ЖК name or public project URL must:
1. create a passport without a prebuilt passport payload or manual page assignments;
2. discover and fetch multiple relevant permitted pages within configured limits;
3. extract sourced candidate facts and retain exact provenance;
4. classify facts into the correct scope or quarantine uncertain scope;
5. create any building/lot subjects only from supported identity evidence;
6. persist an immutable DRAFT version even when collection is partial;
7. return a concise exception list rather than a field-by-field data-entry task;
8. pass SSRF, cross-origin redirect, rate-limit, malformed-source, duplicate and scope-leakage regression tests.

A synthetic fixture proves the application behavior only. Real-source/browser acceptance must be recorded separately and must not be claimed from unit tests alone.

## Non-goals for this slice

- Do not build a second CRM, property database, crawler platform, OCR service or LLM platform.
- Do not add paid APIs/services or make live model calls without separate owner approval.
- Do not automate Avito publication.
- Do not redesign listing generation, analytics or experiments while implementing the passport intake.
