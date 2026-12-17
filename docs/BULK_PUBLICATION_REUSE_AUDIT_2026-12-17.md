# Bulk Publication reuse audit — 2026-12-17

**Status:** FIRST-PASS COMPARATIVE AUDIT RECORDED / NO THIRD-PARTY CODE OR DEPENDENCIES ADOPTED  
**Scope:** B1 batch lifecycle, B2 worker orchestration, B3 residential-real-estate XML/feed generation, Avito API/MCP adapters.  
**Inspected:** public GitHub source, repository READMEs, package manifests, license files and available project test documentation.  
**Authority:** design and build-vs-reuse decision only. No account connection, live API calls, publication, upload or listing mutation is authorized.

## 1. Executive decisions

The audit found a genuinely relevant residential-real-estate Avito XML implementation in nick4man/victory. This is a material discovery and corrects the earlier, shallower audit. It demonstrates that the problem is not entirely unexplored. However, the inspected repository has no verified license and its own testing notes say the Avito feed controller has no specs. It is not safe to copy or adopt.

The audit also found reusable generic components for PostgreSQL job orchestration and XML serialization/validation. These are stronger reuse candidates than the marketplace-specific sample projects.

| Capability | Candidate | Decision | What we do |
|---|---|---|---|
| B1 batch import/state/recovery | Web-A1/avito | PATTERN ONLY | Keep our B1; no direct replacement |
| B2 CSV mapping UI | manticorp/csv-mapper | PATTERN ONLY / BUILD NATIVE | MIT is verified, but the inspected renderer uses unsafe HTML insertion patterns and the browser-side whole-file model does not fit our server-authoritative bounded import flow. Reuse the column-mapping UX concept only; build with the existing inline UI and safe DOM text rendering. No dependency added |
| B2 CSV mapping UI | beamworks/react-csv-importer | REJECT FOR DIRECT REUSE | Archived; package metadata declares MIT but no root LICENSE file found in inspected tree; React-only and older stack |
| Real-estate Avito feed mapping | nick4man/victory | PATTERN ONLY | Study adapter boundaries and category-specific mapping; do not copy code |
| Construction-material Avito XML pipeline | Web-A1/avito | PATTERN ONLY | Not a real-estate implementation; no license |
| Generic Postgres worker orchestration | timgit/pg-boss | DEFER FOR CURRENT B1 | Current batch tables already provide durable queue state, batch leases and recovery; pg-boss would add a second job ledger and does not by itself enable parallel chunks inside one batch |
| Generic Postgres worker orchestration | graphile/worker | DEFER | Node engine requires >=22.18, while this project currently declares >=22.13 |
| XML serialization | NaturalIntelligence/fast-xml-builder | PREFERRED B3 CANDIDATE | Use only after official category schema is verified and a small contract fixture proves behavior |
| XML syntax/business-rule validation | NaturalIntelligence/fast-xml-validator | EVALUATE AS LOCAL VALIDATION LAYER | Its rules are custom business rules, not W3C XSD or proof of Avito acceptance |
| Avito API adapter | elchin92/avito-mcp | POTENTIAL LATER INTEGRATION | Useful API client reference; not a feed builder; no connection now |
| Avito API adapter | ilyautov/avito-mcp-ru | POTENTIAL LATER INTEGRATION | Similar alternative with shared core; live account behavior not verified |
| Avito API contract reference | MissiaL/avito-api | REFERENCE ONLY | Useful API index and lookup tooling; bundled official Avito documentation is not MIT-licensed project code |
| Legacy Autoload XML examples | Aleksey-Voko/Avito_autoload | PATTERN ONLY / DEFER | Old non-real-estate category and no verified license |
| Apparel Autoload MVP | souljaion/Avito-Autoload | REJECT FOR DIRECT REUSE | Apparel/footwear schema, no verified license |

**Bottom line:** Do not rewrite B1 and do not add pg-boss to the current B1 scope. The source-level comparison found no current need for a second queue; revisit only if measured B2/B3 orchestration needs exceed the existing durable batch ledger. For B3, prefer a maintained serializer over hand-written XML string concatenation, but do not implement category tags or field rules until the official current Avito real-estate contract is obtained.

## 2. Most relevant discovery: residential real-estate Avito feed

### Repository

- Repository: https://github.com/nick4man/victory
- Inspected branch revision: 12c3c0f41c24bcf49fe1a04ad94c0f983ed4760e
- Relevant source:
  - app/services/avito_feed_mapper.rb
  - app/views/feeds/avito.xml.builder
  - app/controllers/feeds_controller.rb
  - config/routes.rb
  - .claude/docs/feeds-submission-playbook.md
  - .claude/docs/reglament/TESTING.md

### What it actually implements

The code contains a dedicated Avito mapper for residential property. It maps internal property types to Avito category labels for apartments, rooms, houses, land, commercial property and garages; maps sale/rent/daily deal types; prepares address, coordinates, title, description, price, area, rooms, floor, building type, year, balcony/loggia and image URLs; and emits an Avito Autoload XML document with root Ads formatVersion=3 and target=Avito.ru.

The implementation separates marketplace adapters: AvitoFeedMapper is distinct from Yandex Realty and CIAN mappers. This is a useful architectural pattern for our own category-specific Feed Builder.

The feed controller exposes a public XML endpoint, applies caching/conditional GET and limits the property query to 5,000 records. The mapper and view are tied to the repository's Rails Property model, Active Storage image URLs, agency contact details and category constants.

The repository's internal playbook claims a public feed URL and 70 ads. This is a repository-authored operational note, not independent proof of current Avito account acceptance. Other internal notes discuss whether the feed is actually connected in the Avito cabinet. We therefore do not mark live Avito acceptance as verified.

### Gaps and risks

- No root LICENSE file was found in the inspected repository. Do not copy, port or adapt its source code unless the owner supplies a valid compatible license.
- The repository's own testing notes explicitly report zero specs for FeedsController's YRL/CIAN/Avito endpoints. No dedicated AvitoFeedMapper spec was found in the inspected paths.
- The controller query is capped at 5,000 properties, below our 9,000-item managed-batch acceptance target.
- The implementation is an online Rails feed endpoint, not a resumable batch-import/job lifecycle.
- Category coverage is a static six-category map. It is not a complete versioned official Avito real-estate schema registry.
- Several output choices are hard-coded (listing fee, ad status, contact details, title/description truncation, category mappings). They require official verification and must not be copied as truth.
- The serializer conditionally emits only a subset of real-estate attributes. Land, house and commercial category-specific requirements are not demonstrated comprehensively.
- The implementation does not provide our required source-ID reconciliation, immutable batch snapshot, row-level readiness/errors, durable resume, or per-item export manifest.

### Decision

**PATTERN ONLY.** This repository proves that a residential Avito feed mapper is a real existing implementation, so our earlier assumption that no such public example had been found was too pessimistic. It is not a reusable codebase under current licensing/testing evidence.

We should reuse the architectural lesson: canonical property model → category-specific marketplace mapper → XML serializer → independently validated feed endpoint/export. We should not copy tags, limits, enum values, or field requirements from this repository. Official Avito documentation and category contract remain authoritative.

## 3. B1 bulk lifecycle comparison

### Web-A1/avito

- Repository: https://github.com/Web-A1/avito
- Inspected default-branch revision: b6cf231b3df569b790d35e93f17cf7e4c0ca7fe3
- Inspected source includes Rust workspace with feed-core and feed-cli, plan structs, Excel reader, publication plan validation, photo processing, XML generator and run output/archive handling.
- README says the main workflow is local Rust processing, XML is uploaded manually, and Avito API integration is not working.
- The XML/category rules are for construction materials (e.g. category Repair and construction, goods/material subtype fields), not residential real estate.
- No root LICENSE file was found. Do not copy or adapt source code.

Useful patterns:
- Separate a publication plan from the execution CLI.
- Keep generated artifacts for each run and archive previous outputs.
- Separate current listing import, update rules, photo processing and XML generation.
- Validate plan counts/windows before generation.
- Use a deterministic run folder and manifest-style artifacts.

Not demonstrated:
- Durable server-side batch records with per-item status.
- Owner-scoped access control and audit events.
- Lease fencing and crash-safe persisted resume.
- A 9,000-row PostgreSQL import/recovery acceptance test.
- Residential property field mapping or official real-estate schema validation.

**Comparison with our B1:** our B1 is materially stronger in durable multi-user batch state, owner-scoped access, row-level issues, idempotent imports, DB-backed leases, worker fencing and PostgreSQL crash/recovery acceptance. Web-A1 is stronger as an end-to-end local operator pipeline for its own construction-materials domain, especially plan-driven photo/XML artifacts. The systems solve overlapping but different problems.

**Decision: KEEP B1.** Do not replace our batch store or state machine with Web-A1. Reuse its run-artifact and operator-plan ideas where useful, without copying code. B1 employee acceptance is still open; passing PostgreSQL tests is not employee acceptance.

## 4. Queue and worker orchestration

### pg-boss

- Repository: https://github.com/timgit/pg-boss
- Inspected package version: 12.42.2; package declares Node >=22.12; MIT license file present.
- Uses PostgreSQL and SKIP LOCKED for concurrent job claims.
- README documents backpressure-compatible polling, LISTEN/NOTIFY, concurrency controls, retries with exponential backoff, dead-letter queues/redrive, priorities, scheduling, transactional job creation and telemetry.
- The current project's package engine is Node >=22.13, so the declared engine floor is compatible.

Potential role in our system:
- Trigger a batch-level processing job and supervise a continuous worker process.
- Provide safe scheduling, bounded concurrency, retry policy and operational queue lifecycle.
- Avoid writing our own generic scheduler/queue runner if it fits our deployment.

What it does not replace:
- Our canonical batch/item tables and their business statuses.
- Source ID and row hash semantics.
- Employee ownership and property-scoped authorization.
- Append-only business audit events.
- READY / NEEDS_REVIEW / BLOCKED decisions and passport/fact provenance.
- Our exact per-item resume/reconciliation contract.

**Decision: EVALUATE VIA SPIKE, NOT ADOPT YET.** Before implementing a scheduler or expanding the worker into a long-running orchestration service, compare pg-boss against the current one-shot worker and DB lease mechanism. Do not introduce two competing sources of truth. If adopted, pg-boss should schedule batch-level work while our batch tables remain the authoritative business ledger; row-level claim semantics must be deliberately reconciled.

### graphile/worker

- Repository: https://github.com/graphile/worker
- Inspected package version: 0.18.1; MIT license file present.
- PostgreSQL-backed Node worker queue.
- Package engine requires Node >=22.18, which is above the current project engine floor >=22.13.

**Decision: DEFER.** It is a credible alternative, but pg-boss currently fits our declared runtime floor more closely. Revisit only if the project runtime baseline is intentionally raised and a concrete feature advantage appears.

## 5. XML serialization and validation components

### fast-xml-builder

- Repository: https://github.com/NaturalIntelligence/fast-xml-builder
- Inspected package version: 1.3.2; MIT LICENSE file present.
- Builds XML from structured JavaScript objects and supports attributes, CDATA, escaping, ordered/repeated nodes, formatting and bounded nesting.
- Has its own test command and package metadata.

**Decision: PREFERRED B3 SERIALIZER CANDIDATE.** It can remove the need to hand-write XML escaping and low-level serialization. It does not know Avito categories or property rules; our serializer adapter and versioned schema registry still own the official field contract.

### fast-xml-validator

- Repository: https://github.com/NaturalIntelligence/fast-xml-validator
- Inspected package version: 1.4.4; MIT LICENSE file present.
- Provides XML syntax validation and custom business-rule/schema validation, with required/optional fields, occurrence counts, types, ranges, patterns, uniqueness and ordering.

Important limitation: its business-rule schema is a custom rules format, not a W3C XSD validator and not Avito's own validator. It cannot prove that Avito will accept a feed.

**Decision: EVALUATE AS A LOCAL VALIDATION LAYER.** Potentially useful for our own category-contract rules and readable diagnostics, but only alongside the verified official Avito category contract. Do not label its pass as “Avito accepted”.

### fast-xml-parser

- Repository: https://github.com/NaturalIntelligence/fast-xml-parser
- Inspected package version: 5.12.1; MIT LICENSE file present; changelog includes release 2026-11-13.
- Can parse, build and syntax-check XML. Its README recommends separate validator/builder packages for dedicated use cases.

**Decision: OPTIONAL TOOLING, NOT A SEPARATE REQUIRED DEPENDENCY** if fast-xml-builder and fast-xml-validator are selected after a focused proof. Avoid adding overlapping XML libraries without need.

### xmlbuilder2

- Repository: https://github.com/oozcitak/xmlbuilder2
- Package metadata declares MIT and Node >=22, but a root LICENSE file was not found in the inspected paths.

**Decision: DEFER under the current license-evidence policy.** fast-xml-builder has a directly inspected MIT LICENSE file and covers the serializer need.

## 6. Avito API and MCP tooling

### elchin92/avito-mcp

- Repository: https://github.com/elchin92/avito-mcp
- Inspected source revision: 047b21e6b787c88313255b86e44279f6eb5d1de0.
- MIT LICENSE present.
- README describes 148 tools across 18 APIs, including listings, stats, promotion and Autoload.
- Inspected Autoload domain contains profile/category docs, upload trigger, reports and ID mapping. The inspected upload operation calls POST /autoload/v1/upload to start processing a feed URL configured in the Avito profile; it does not generate or upload our XML body.
- The inspected Autoload implementation covers legacy v1/v2 profile/report operations; current v4 upload/item reconciliation was not confirmed in that source.

**Decision: POTENTIAL LATER API ADAPTER.** Useful candidate for read-only API plumbing after explicit authorization and account-scope verification. Not a replacement for XML generation, B1 batch processing or passport-to-listing preparation. No live call now.

### ilyautov/avito-mcp-ru

- Repository: https://github.com/ilyautov/avito-mcp-ru
- Inspected default-branch revision: edf2d010d80034601bf36bd99d705659bc6040e1.
- MIT LICENSE present.
- README describes 64 methods: 40 read, 22 write and 2 irreversible; the shared implementation is in marketplaces-mcp-ru.
- README explicitly notes API permissions vary by account and live calls against real accounts have not yet been performed.

**Decision: POTENTIAL LATER API ADAPTER / COMPARE WITH elchin92.** Do not connect now. Before selection, audit actual method schemas, write safeguards, confirmation behavior, current v4 support, rate limits, test coverage and shared-core dependency.

### MissiaL/avito-api

- Repository: https://github.com/MissiaL/avito-api
- Inspected default-branch revision: 9dac805f6887c2a21fba7a7c71e4ca6ece8d0bbc.
- The README describes a 248-path / 256-operation / 27-section OpenAPI snapshot fetched from the official Avito catalog on 2026-10-03.
- Its sources document says the attempted refresh on 2026-10-18 returned HTTP 429; current endpoint freshness was therefore not confirmed. No authorized API calls were performed.
- MIT applies to the author's original scripts and skill. The bundled Avito OpenAPI snapshot and official section documentation are identified by the author as Avito-owned materials, not covered by the repository's MIT grant.

**Decision: REFERENCE ONLY.** It is a valuable navigation and discovery aid for API contract research. Do not treat the snapshot as current without checking official docs; do not redistribute or copy Avito-owned docs/spec under the MIT label. No credentials or account connection.

## 7. Additional Autoload candidates

### Aleksey-Voko/Avito_autoload

- Inspected source revision: c94851f2f5d0f0903321c6a2ad4c8a3d94421791.
- README describes a Python XML generator for the Avito “Для дома и дачи” category; code uses lxml and category-specific constants.
- No root LICENSE file found.
- The inspected example is dated 2020 and is not residential real estate.

**Decision: PATTERN ONLY / DEFER.** Not suitable for our category and no code reuse.

### souljaion/Avito-Autoload

- Earlier inspection of feed_generator.py, avito_client.py and tests found a clothing/footwear schema, no verified root license, and whole-catalog in-memory loading.

**Decision: REJECT FOR DIRECT CODE REUSE.** Its separation of product data, feed generation, feed hosting and reports is a pattern only.

## 8. Consequences for our roadmap

1. **B1:** preserve the existing implementation. It solves a different and stronger durability/access-control problem than the local construction-materials pipeline. Do not rebuild it.
2. **B2:** continue only after the property inventory source contract and versioned field-mapping requirements are explicit. For worker orchestration, run the pg-boss comparison before building a scheduler/continuous worker. Keep current batch/item tables as the canonical business ledger regardless of queue choice.
3. **B3:** acquire/verify the current official Avito real-estate category tree, fields, enums, conditional requirements, media rules and feed constraints. Then run a small serializer proof using fast-xml-builder against approved fixtures. Consider fast-xml-validator for internal business-rule diagnostics, not XSD/Avito acceptance.
4. **API adapter:** defer until separately authorized. Compare elchin92 and ilyautov implementations and current official v4 contract at that time. The MCP upload trigger must never be confused with XML feed generation.
5. **No third-party code or dependencies have been added.** This audit changes documentation only.

## 9. B2 field-mapping UI candidates

### manticorp/csv-mapper

- Repository: https://github.com/manticorp/csv-mapper
- Inspected release: v1.1.6, release commit `a432e49c62faa4d7cae47abf90e63e654f1b6465`, dated 2026-06-19.
- Inspected package: `@manticorp/csv-mapper@1.1.6`; MIT declared in package metadata and verified in the root LICENSE file.
- Inspected source:
  - `src/csvMapper.ts` (blob `a34f47bbc87e37ec9cec968bcce0f32dcb2ad21e`)
  - `src/types.ts` (blob `a8cb7a4f0fac97ad285283996f9f66e6c25c43b3`)
  - `src/ui/renderer/default.ts` (blob `fbe873c18f3dc791a102718761a16d80548a8a7d`)
  - `tests/integration.test.ts`
  - `tests/autoMapper.test.ts`
- Provides an HTML/vanilla-JS mapping interface (not React-only), manual mapping, fuzzy auto-map suggestions, one-to-one/many-to-many mapping options, required-field status, custom transformations/validation, a custom parser interface, and mapping export/import methods (`getMapping` / `setMapping`). The API can load a small CSV sample via `setCsv` and render the mapping UI without requiring the library to own the complete file upload.
- Package tests include Jest integration/unit suites and a Playwright e2e script. The package does not declare a Node engine floor. Its own package uses PapaParse and the source `setFile` reads the whole browser File with `file.text()`; do not rely on it for our server-side large-file/streaming guarantees.
- It is CSV-only: no XLSX or ZIP/passport handling. It does not persist versioned mappings, reconcile internal property identity, enforce our property schema/provenance, or determine readiness.
- The default renderer constructs HTML with `innerHTML`; CSV headers are escaped in the mapping table, but some configuration-derived status/mapping strings are inserted without escaping. Before using it with dynamically configured schemas, require a security review and either a patched renderer or our own safe renderer. This is not a blanket claim that uploaded CSV headers are directly exploitable.
- The component's fuzzy matching must only propose mappings. Employee confirmation is required; no fuzzy result can silently set a production mapping or convert unknown data into a fact.

**Decision: ADAPT CANDIDATE / PROOF REQUIRED.** This is the best inspected candidate for the employee-facing CSV column-mapping UI. A bounded proof should pass only a small, server-provided preview sample to the UI, capture the user's mapping JSON, persist a versioned mapping template in our backend, and then re-parse/re-validate the original file server-side using our existing parser and canonical property contract. Do not let the browser mapper replace the existing RFC-style parser, idempotent batch import, or authoritative validation. No dependency has been added.

### Other mapping candidates

- `beamworks/react-csv-importer`: archived repository; package metadata says MIT but no root LICENSE file was found. React-based, older dependencies and not a fit for our current server-rendered UI. **Reject for direct reuse**.
- `MusabShakeel576/react-csv-importer`: fork of the older React CSV importer; no root LICENSE file found in inspected tree. **Reject for direct reuse**.
- `yandex/yandex-tracker-importer`: Apache-2.0, but its YAML/Yandex Tracker import model is unrelated to real-estate CSV mapping and would introduce unnecessary vendor-specific behavior. **Pattern only**.

## 10. Remaining evidence gaps and next actions

| Action | Status | Exit evidence |
|---|---|---|
| Search public GitHub for real-estate Avito feed examples | IMPLEMENTED — bounded search | Relevant repositories and exact inspected source recorded |
| Inspect nick4man residential Avito mapper/feed | IMPLEMENTED — bounded source review | Mapper, XML builder, controller, routes, test notes and license gap recorded |
| Compare Web-A1 batch/feed pipeline with our B1 | IMPLEMENTED — bounded source review | Plan/Excel/photo/XML pipeline contrasted with our durable DB batch |
| Compare PostgreSQL job queue candidates | IMPLEMENTED — initial source/package review | pg-boss and graphile-worker fit/gaps recorded |
| Select XML serializer candidate | PREFERRED CANDIDATE — not adopted | fast-xml-builder chosen for a later bounded proof |
| pg-boss vs current worker source-level comparison | IMPLEMENTED — architecture decision | Current batch ledger already provides durable queue/lease/recovery; pg-boss deferred unless measured orchestration needs justify a second layer |
| Runtime pg-boss spike/benchmark | DEFERRED | Only required if B2/B3 demonstrates needs for scheduled orchestration, DLQ, multi-queue priority or worker-fleet management |
| Obtain official current Avito residential category contract | BLOCKED | Official docs/template/schema with retrieval date and account-independent provenance |
| Build category XML fixture proof | BLOCKED on official contract | Deterministic output and local validation against verified contract |
| Avito API/MCP integration | DEFERRED / NOT AUTHORIZED | Separate owner authorization and account-scope verification |

**Audit boundary:** This is a first-pass comparative audit, not a full security audit, production benchmark, account test or legal opinion. No candidate has been adopted solely on README claims. All unverified limits, feed acceptance claims and account permissions remain unverified.


## 11. Follow-up source inspection — mapper and API reference (17:49 UTC+3)

This section records a deeper source-level follow-up; it does not change the decisions above.

### 11.1 nick4man/victory — exact mapper behavior

- Rechecked repository HEAD at `12c3c0f41c24bcf49fe1a04ad94c0f983ed4760e` (2026-11-30). Repository metadata reports `license: null`; no root LICENSE was found in the inspected tree.
- Read `app/services/avito_feed_mapper.rb`, `app/views/feeds/avito.xml.builder` and `app/services/property_feed_mapper.rb` directly.
- The Avito mapper is a per-property transformation and supports six static property-type mappings (flat, room, house, land, commerce, garage), three operation types (sale, rent, daily), a subset of common real-estate attributes, image URL generation and a 100-character title truncation.
- The XML builder emits `Ads formatVersion="3" target="Avito.ru"`, uses CDATA for description and attribute-style image URLs, and conditionally emits apartment/building fields. The view skips records missing title/address/price.
- The mapper contains hard-coded operational/business values (e.g. listing fee, ad status, property-rights and agency contact fallback) and static category/enum mappings. These are repository implementation choices, not verified current Avito requirements. Its own comment references a published 40-image cap while emitting up to 30; neither number is accepted as our contract.
- The repository tree contains no dedicated Avito mapper or feed-controller spec. The previously inspected internal testing note reports no feed-controller specs. No independent live acceptance evidence was established.
- The separate YRL mapper documents an offer-by-offer serialization design intended to avoid loading the full catalog into memory. This is a useful streaming pattern only; it does not establish that the Avito feed endpoint itself streams safely for 9,000 rows.

**Decision remains PATTERN ONLY.** The deeper source confirms useful mapping boundaries and concrete XML serialization examples, but license, schema freshness, coverage and test evidence are insufficient for code reuse. Do not copy its category labels, enums, field limits, listing-fee values, or root attributes into our implementation.

### 11.2 MissiaL/avito-api — API contract reference boundary

- Rechecked repository HEAD at `9dac805f6887c2a21fba7a7c71e4ca6ece8d0bbc` (2026-10-18). The README explicitly says the OpenAPI snapshot was fetched 2026-10-03 and a refresh attempt on 2026-10-18 received HTTP 429; current freshness is not established.
- Read the root README, LICENSE, `references/sources.md`, `references/sections/autoload.md` and the offline lookup tests.
- The repository contains useful offline endpoint lookup tooling and tests for OpenAPI security inheritance, OAuth host selection and resolution of security requirements. These tests validate the local snapshot/tooling; they do not prove current Avito endpoints or real account access.
- The Autoload section documents v4 upload history/current/last-successful upload and item endpoints, and says v2/v3 report methods are deprecated with a stated removal date of 2027-03-08. Treat this as a dated third-party mirror of Avito documentation and verify against the official catalog before implementation.
- License scope is explicitly split: MIT covers the author's scripts and skill, while the bundled OpenAPI snapshot and official Avito documentation are identified as Avito-owned material subject to Avito API terms. Do not treat the whole repository as MIT-licensed or copy/redistribute its reference corpus on that assumption.

**Decision remains REFERENCE ONLY.** It is useful for endpoint discovery and preparing an API adapter design, but not a source of current truth without official re-verification. No credentials, account access or API calls were used.

### 11.3 Our documentation CI evidence

The open-source architecture/policy documentation update on PR #202 head `86b38c525287b906f4ceff9699540834c8175bfc` completed CI run `50022451133` with conclusion `success`. This is evidence for that exact documentation commit only; it does not validate any subsequent changes or employee acceptance.

### 11.4 Updated decisions

- No change to B1: keep the current durable batch manager and 9,000-row recovery behavior.
- No change to B2: define the authoritative internal inventory source and mapping contract before implementation; do not copy a third-party property model.
- No change to B3: official category-specific Avito contract remains a hard prerequisite. Use an independently licensed serializer only after fixtures exist.
- No change to API integration: deferred and unauthorized.
- No external code or dependency adopted; no Avito/CRM access or live publication performed.
