# Automated ЖК Passport Intake

**Decision date:** 2026-12-21  
**Status:** URL-only intake is implemented in main (PR #348 merged); name-only discovery and automatic BUILDING/LOT subject creation remain incomplete.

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

## Current implementation status

The first URL-based one-input slice is already implemented in main:

- The primary UI has one intake field and one action. It accepts a public project URL; the legacy manual passport workflow remains collapsed as a fallback.
- `POST /api/property-passport/intake` validates the public URL and uses the existing SSRF-aware bounded fetcher. The seed response is reused by the collector rather than fetched twice.
- Project name and city are resolved only from unambiguous JSON-LD/Microdata complex entities or the conservative title + independent meta-description + explicit address fallback. Ambiguous identity returns `IDENTITY_NOT_RESOLVED` and creates no passport.
- A successful URL intake creates immutable version 1 as DRAFT. The run is durably checkpointed and can recover a committed passport version without duplicate persistence.
- A user-supplied URL is stored as SECONDARY / evidence class D until official developer authority is independently established. Extracted facts remain CANDIDATE.
- The seed page is assigned only to COMPLEX after identity resolution, and strict subject hints prevent BUILDING/LOT candidates from leaking into the complex. Discovered child pages are attached only when structured identity or the bounded project-path rules support complex scope. Narrower or ambiguous pages remain unassigned.
- The UI displays quarantined pages as read-only exceptions. It does not require the operator to assign every page manually.

**Important UI correction:** the input previously suggested that a ЖК name alone was supported, although the route returned `NEEDS_SOURCE_URL`. The current UI now says clearly that a public URL is required until a compliant name-search source is available.

### Remaining implementation gaps

- **Name-only discovery is NOT_IMPLEMENTED.** The route explicitly returns `NEEDS_SOURCE_URL` for a name. The official ЕИСЖС business API requires a commercial access process; no free, current source with confirmed commercial-use permission has been accepted. Do not scrape search-engine results or undocumented internal catalog endpoints.
  - Official-source check (2026-12-22): the published API СЖС integration page describes access for authorized banks meeting the government criteria, so it is not an available free agency discovery API ([official integration page](https://наш.дом.рф/интеграция)). The separate API «Модуль продаж» is a contracted commercial service: its 2025 specification requires a service agreement, advance payment under a tariff, a signed service application and issued `client_id`/`client_secret`; its documented GET method concerns consultation requests in a customer's apartment catalog, not public name-only discovery ([official API МП specification](https://наш.дом.рф/продажи/doc/Specification_API.pdf), pp. 5–10, 14–17). No suitable free, documented, commercially permitted name-search endpoint was identified. Keep `NEEDS_SOURCE_URL`; do not implement against either API without an owner-approved contract and scope.
- **Official-source verification is NOT_IMPLEMENTED.** A user-provided URL is not proof of domain ownership or developer authority.
- **Automatic BUILDING/LOT subject creation is NOT_IMPLEMENTED.** The current intake attaches safe complex-scoped facts only. It does not invent building or lot subjects from URL slugs or page titles; narrower pages stay quarantined until stable identity and parent relationships are supported by evidence.
- **Wider field extraction is PARTIAL.** JSON-LD, Microdata and bounded visible context are supported. Unstructured free-text facts still require source-specific extraction rules and must not be silently promoted to facts.
- **Document coverage is PARTIAL.** DOCX/RTF ingestion exists as a separate optional enrichment path; PDF is not part of this intake slice.
- **Incremental diff refresh, buyer-intelligence collection and walking-route enrichment remain separate future capabilities.**

## Implementation sequence

### A1 — URL-only intake (implemented in main)
Keep the current one-link URL workflow, safe fetch, identity resolution, immutable DRAFT creation and durable recovery. Do not rebuild it as a parallel intake subsystem.

### A1b — Name-only discovery (blocked on a compliant source)
Continue source research only if a free, current and commercially permitted discovery source can be verified. Do not use the paid ЕИСЖС business API, scrape search engines or undocumented internal catalog endpoints, guess developer domains, or bypass access controls. Until then, preserve the explicit `NEEDS_SOURCE_URL` response.

### A2 — Automatic BUILDING/LOT classification (not implemented)
Add this only when representative source pages expose stable entity IDs and explicit parent relationships. Create subjects only when identity and parentage are supported; otherwise preserve the current unassigned exception behavior. Do not infer identity from URL path alone.

### A3 — Improve document coverage only where it materially helps
Automatically fetch and parse supported public documents discovered on official pages only after the PDF/XLSX prior-art/security audit is applied. Reuse the existing evidence contract; do not create a parallel document subsystem.

### A4 — Keep the result as the primary UI
The URL intake remains the primary workflow. Manual fact entry, explicit mappings and source controls stay as optional recovery/override actions. Name-only search must not be presented as supported until its source adapter is implemented and tested.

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
