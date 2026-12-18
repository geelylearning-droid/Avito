# Prior-art audit — Property Passport & Developer Data Collector

**Date:** 2026-12-18  
**Status:** P1.4 audit complete for the selected candidates and current repository integration boundary; skill.sh catalogue coverage remains unverified.  
**Repository target:** `geelylearning-droid/Avito`

## Executive decision

Do not build the extraction engine from scratch, but do not transplant an entire scraper application either.

The best path is to reuse the *design patterns and potentially small MIT-licensed extraction modules* from PropertyWebScraper after a focused compatibility/security review, while building our own Complex → Building → Lot identity, provenance, conflict and approval model. The collector's key product value is not scraping HTML; it is turning mixed sources into a safe, scoped, reviewed passport that the current Content Studio can trust.

## Candidate findings

### 1. RealEstateWebTools/property_web_scraper

Repository: https://github.com/RealEstateWebTools/property_web_scraper  
License: MIT confirmed in `LICENSE`.  
Stack: TypeScript, Cheerio, Astro, Zod, JSON5, Vitest; current app is a private Astro application, not a small standalone library.

**Code reviewed**
- `astro-app/src/lib/extractor/html-extractor.ts`
- `astro-app/src/lib/extractor/mapping-loader.ts`
- `astro-app/src/lib/extractor/strategies.ts`
- `astro-app/src/lib/services/url-validator.ts`
- `astro-app/src/lib/services/portal-registry.ts`
- `astro-app/test/lib/url-validator.test.ts`
- `astro-app/test/lib/html-extractor.test.ts`
- `astro-app/package.json`

**Reusable patterns**
- Field mappings support CSS selectors, script JSON variables/paths, JSON-LD, URL fragments, attributes, regex and fallbacks.
- Extraction diagnostics retain per-field traces (strategy, raw text and extracted value), empty fields, extraction coverage and quality indicators.
- Portal metadata makes host, country, currency, locale, area unit and JS-rendering expectations explicit.
- Fixture-based tests cover malformed/empty HTML and URL validation.
- HTML is passed into the extractor as input; the extraction engine is separable from the fetch mechanism.

**Important limitations for our use**
- The README's 109 named portal mappings are primarily property-listing portals, not a ready-made catalogue of Russian developer project sites.
- The current TypeScript extractor's mapping resolution explicitly says automatic host detection is not implemented in the proof-of-concept path; a mapping must be supplied or named.
- URL validation rejects unknown hosts rather than discovering arbitrary developer-site page structures.
- The extractor produces property-shaped records; it does not implement our Complex → Building → Lot graph, field-specific source authority, evidence review workflow or manager approval.
- The README describes a generic fallback for browser-rendered HTML supplied by the caller; this is not equivalent to a universal crawler that can discover and render every site.
- The inspected URL validator checks URL syntax/protocol and known portal registration. It is not a complete SSRF defense for our service.
- Its app dependency set is materially larger/different from our current Node project; importing the whole app would add unnecessary framework and runtime coupling.

**Additional review:** `content-sanitizer.ts` strips markup and rejects unsafe URL schemes in extracted fields, but its URL sanitizer is not an SSRF-safe fetch boundary. `generic-extraction.test.ts` confirms a generic Schema.org RealEstateListing mapping, but this schema is listing-oriented and does not model a multi-building developer project. The mapping bundle is loaded through Vite's `import.meta.glob`, another reason not to import the whole extractor application into our Node service without isolation.

**Decision:** reuse the extraction approach and, after a separate compatibility test, potentially isolate selected MIT-licensed functions. Do not adopt the app wholesale. Keep our own SSRF-safe fetcher, source discovery, evidence model and passport domain.

### 2. accelaronix/REAL-ESTATE-SCRAPPER

Repository: https://github.com/accelaronix/REAL-ESTATE-SCRAPPER  
License: no `LICENSE` file found at the repository root during inspection.

README describes:
- website + relevant-page discovery or current-page mode;
- relevance scoring for project pages;
- 16 project/property/developer fields;
- Schema.org/OpenGraph/pattern/AI extraction;
- normalization, deduplication and source traceability.

**Decision:** useful architecture reference for page discovery and relevance scoring. No code or skill text may be copied into our repository unless the owner supplies a compatible license or written permission. README feature claims are not independently validated by running the app.

### 3. hoangtng/real-estate-agents

Repository: https://github.com/hoangtng/real-estate-agents  
License: MIT confirmed.

Repository structure includes specialized real-estate agents and skills for listing descriptions, listing presentations, property marketing plans, CMA and compliance.

**Code/skill review:** the listing-description skill is story-first and asks for property/location/lifestyle details, but its examples assume a US-style MLS market and do not enforce our field-level evidence and new-build publication blockers. The presentation skill is designed for seller listing appointments, not buyer-facing ЖК presentations. The compliance skill is US/state-specific.

**Decision:** no direct skill import is justified. Retain only general workflow ideas (one hook, grounded details, structured presentation, objections); our current Russian-market copywriting, Buyer Brief, evidence requirements and publication acceptance gate remain canonical. No runtime dependency is needed.

### 4. immoJUMP/immo-agent-skills

Repository: https://github.com/immoJUMP/immo-agent-skills  
License: current `immoJUMP Source Available License 1.0` reviewed.

The license allows use/adaptation within the licensee's own business, but restricts redistribution and incorporation into a product/software/service made available to third parties without written permission.

**Decision:** do not copy, bundle or redistribute its skills/code in this product. Use only independently developed high-level concepts; request written permission if direct reuse becomes important. Re-check the exact license for the selected commit before any future decision.

### 5. evgenygurin/avito-mcp-plugin

Repository: https://github.com/evgenygurin/avito-mcp-plugin  
License: MIT confirmed.

The project focuses on Avito listing search, monitoring, price history, export and notifications through MCP servers and skills.

**Decision:** keep as a separate future Avito integration candidate. It does not solve developer-site discovery or ЖК passport generation. Any Avito scraping/access behavior requires a separate legal and access-policy review.

## Fit with our current codebase

Our repository already contains useful foundations:
- `src/application/content/newbuild-intake.ts` separates complex facts, lot facts and media and rejects several ambiguous/invalid inputs.
- `docs/SOURCE_POLICY.md` defines evidence classes, provenance and unknown semantics.
- `docs/PROPERTY_INVENTORY_SOURCE_CONTRACT.md` defines source identity, snapshots, lifecycle and conflict principles for agency inventory.
- `docs/NEWBUILD_CONTENT_AND_GALLERY.md` defines the current listing/gallery workflow and human-review boundary.
- `skills/avito-realty-listing/SKILL.md` already expects source-backed lot/complex passports and forbids unsupported claims.

**Gap:** current `NewBuildFact` contains only a compact `sourceReference` and `verified` boolean. That is adequate as a current intake boundary but not a sufficient canonical evidence ledger for multi-source crawling, conflict history, freshness and review audit. Do not overload it silently; introduce a versioned evidence contract and an explicit adapter.

## Reuse matrix

| Capability | Decision | Rationale |
|---|---|---|
| CSS/JSON-LD/script JSON extraction patterns | Adapt/reuse after module review | MIT candidate, TypeScript/Cheerio and fixture-tested |
| Per-field extraction traces and diagnostics | Reuse pattern | Directly supports evidence locators and missing-field visibility |
| 109 international portal mappings | Do not import wholesale | Primarily listing portals; Russian developer coverage unproven |
| Universal site discovery | Build a narrow version ourselves | Existing scraper mapping flow does not provide our required discovery/identity model |
| Complex/Building/Lot passport model | Build ourselves | Core product-specific domain absent from candidates |
| Provenance/conflict/freshness/review model | Build on existing project policies | Must integrate with our current evidence and content acceptance contracts |
| Realtor listing/presentation skill patterns | Selective review | MIT, but adapt to Russian market and current acceptance gate |
| immoJUMP skill files | Reject direct reuse | Current license blocks bundling into third-party product without permission |
| Avito MCP listing monitor | Separate future adapter review | Not part of developer collector |

## P1.4 remaining work

1. Inspect PropertyWebScraper's content sanitization, generic extraction, extraction runner and representative mapping fixtures for security and data-model compatibility.
2. Review one complete listing-description/presentation skill from the MIT realtor pack and compare it with our existing copywriting workflow; likely outcome is pattern reuse only.
3. Review the current repo's migration conventions and persistence layer before choosing whether the first passport/evidence slice should be in-memory/schema-only or persisted.
4. Record the final component-level reuse decision and then begin P1.5 schema contract.

No user credentials or external database access are needed for this audit. A real developer URL is needed only for a later source-specific fixture and should be public or explicitly authorized.


## P1.4 completion decision

P1.4 is complete. The reuse matrix is locked for the first implementation slice:
- build our own source discovery, SSRF-safe fetch boundary, Complex/Building/Lot identity graph, field-level evidence, conflict/freshness handling and manager review;
- reuse extraction *patterns* from PropertyWebScraper first; isolate code only after dependency/security tests;
- do not import immoJUMP assets without written permission;
- do not copy REAL-ESTATE-SCRAPPER code without a compatible license;
- do not import the US-oriented listing/presentation/compliance skills as-is;
- keep Avito MCP outside this collector workstream.

P1.5 can now begin with a versioned TypeScript domain contract and deterministic validator. No database migration is needed for that first slice.


## Follow-through: selected patterns now integrated

The first implementation slice has been committed to the project rather than left as recommendations.

### Property extraction patterns adapted from PropertyWebScraper
- `src/integrations/property-collector/structured-page-extractor.ts` implements deterministic JSON-LD, Open Graph, meta-description and HTML-title extraction from already-fetched HTML.
- Each result carries a field key, strategy, source locator, subject hint and confidence diagnostic.
- Malformed JSON-LD is reported without stopping extraction of other page evidence.
- `src/integrations/property-collector/passport-candidate-adapter.ts` maps extracted values into the existing passport observation contract.
- Scope and subject ID are explicitly supplied by the caller; markup cannot decide whether a value belongs to the ЖК, корпус or apartment.
- All extracted values remain `CANDIDATE`; extraction never silently verifies a fact.
- `src/integrations/property-collector/passport-newbuild-intake-adapter.ts` now maps the canonical passport into the existing NewBuild Intake without creating a second fact store. Listing scope and lot selection are explicit; LOT and COMPLEX facts stay separate; candidate facts stay unverified; BUILDING facts/media are not silently reassigned to another scope and are surfaced for review.
- Five compatibility-adapter regression tests are included in GitHub Actions run `50315880895`, which passed TypeScript and all 898 tests.

This is an intentionally narrow first adapter. It does not crawl links, fetch pages, execute JavaScript, bypass access controls or assert that an arbitrary developer website is fully parsed.

### MIT realtor skill patterns adapted
The MIT license in `tderoussel/agent-skills` was confirmed. Relevant patterns from `copywriting` and `lead-magnet-builder` were rewritten for Avito and added to:
- `skills/avito-real-estate-copywriting/references/research-and-claim-ledger.md`
- `skills/avito-real-estate-copywriting/references/lead-magnet-workflow.md`

The Avito copywriting skill and new-build listing skill now explicitly invoke these references. Adapted patterns include a reader/decision message brief, traceable claim ledger, research of original examples without copying their content, real asset readiness and fulfillment checks, and one honest CTA.

### What is not claimed
- Skill.sh catalogue search did not return verifiable matching skill records in this pass; catalogue-wide coverage is not claimed.
- immoJUMP skill files have not been copied due to their current license restriction.
- REAL-ESTATE-SCRAPPER code has not been copied because no compatible license was found.
- No live developer URL has been collected yet; no live-site extraction success is claimed.
