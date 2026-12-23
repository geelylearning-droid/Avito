# Passport Research Engine — implementation status

**Updated:** 2026-12-22  
**Main merge:** PR [#348](https://github.com/geelylearning-droid/Avito/pull/348) merged to `main` at `71c8fa482b2f11d26ae790804b29b145150795e1` on 2026-12-21.  
**Status:** the URL-only intake and durable research-run implementation are in main. Main CI [50798753037](https://github.com/geelylearning-droid/Avito/actions/runs/50798753037) passed on the merge baseline (1,347 passed, 1 skipped, 0 failed); Security [50798752983](https://github.com/geelylearning-droid/Avito/actions/runs/50798752983) passed. The pre-merge feature head `69fdc3fb48e66ca4331205843086d609927ca68a` also passed the isolated live-site smoke and direct HTTP-route COMMIT-acknowledgement fault injection. This is code merged to main, not proof of production migration/deployment.

## Implemented in main

### One-link URL intake
- UI provides one input accepting a ЖК name or public project URL; legacy manual passport creation is collapsed into a fallback. A URL starts intake. Name-only input receives the explicit `NEEDS_SOURCE_URL` response until a free, commercially permitted discovery source is verified; the system never guesses a source URL.
- `POST /api/property-passport/intake` safely fetches the seed URL using the existing SSRF-aware public HTTP fetcher.
- The fetched seed response is reused by the collector; the seed URL is not fetched twice.
- Structured extraction resolves the project name and city from unambiguous JSON-LD/Microdata complex entities.
- A conservative metadata fallback is also allowed only when the page title and an independent meta description name the same ЖК and an explicit city/street address is present in the title, description or visible page text. This fallback produces low-confidence CANDIDATE facts; it does not mark facts VERIFIED.
- A title alone, URL slug, hostname, generic `Place`, `addressRegion`, conflicting names/cities, mixed subject types, multiple complex scopes or missing address evidence do not resolve identity.
- If identity is unresolved, the request returns an actionable error and creates no passport.
- A successful identity creates an immutable version 1 DRAFT.

### Evidence and scope safety
- User-supplied public URLs are recorded as `SECONDARY` / evidence class D until official ownership/authority is independently established.
- Extracted facts remain `CANDIDATE`.
- Seed facts can be assigned to COMPLEX only after identity resolution and are filtered by explicit structured entity type.
- Discovered pages can be assigned to COMPLEX when structured identity matches, or when they are content-bearing child pages under the exact non-root path supplied by the user on the same origin. Path-based scope is rejected if the page contains conflicting project identity, BUILDING/LOT subjects, or apartment-selection signals.
- Construction-progress and project-information subpages can be retained as source artifacts/evidence. Apartment-selection and floor-plan pages, recommendation carousels, neighboring ЖК pages and pages outside the selected project path remain quarantined.
- Pages with no safe scope or narrower scope are returned as unassigned exceptions; their facts are not attached.
- Intake UI presents these as read-only exceptions with the reason for quarantine. It no longer asks the operator to assign every page manually; unresolved scope stays out of the passport.
- Visible H1/H2, paragraphs and list items are parsed with the already-pinned `parse5` library into bounded research context (40 blocks / 700 chars each); nav/header/footer/aside/forms/scripts/styles/templates/iframes, builder buttons and script-like text are excluded.
- Visible copy is persisted as `TEXT_EXCERPT` evidence, separately from fact observations. Visible text may supply explicit address evidence only in the cross-check with matching title and meta description; visible text alone never establishes identity. Path-scoped untyped metadata is retained as source material but is not promoted into passport facts.
- Schema.org Microdata (`itemscope/itemtype/itemprop`) is extracted as structured CANDIDATE data, including nested PostalAddress and Organization values. Conflicting subject types, duplicate complex scopes and narrower LOT/BUILDING entities remain quarantined.
- No building or lot subjects are fabricated.

### Automated tests added
- `tests/property-passport-migration-chain.integration.test.ts` starts the real HTTP server against a disposable migrated PostgreSQL database and exercises `POST /api/property-passport/intake` with preloaded response-cache fixtures: JSON-LD, Microdata and metadata-only inputs create immutable DRAFT passports with CANDIDATE facts; the metadata-only path also discovers and assigns a safe project-path subpage. The route fixture records two cache hits, zero network fetches, and no production writes; an ambiguous page returns `IDENTITY_NOT_RESOLVED` and leaves the research run PAUSED.
- `tests/resolve-complex-seed.test.ts`: JSON-LD and Microdata identity, missing/untyped data, ambiguous names, region-vs-city, generic Place, mixed subject types, duplicate Microdata complex scopes, cross-complex recommendation carousels, hidden content and nested visible lists.
- `tests/collect-developer-site.test.ts`: seed response reuse, strict scope quarantine, visible-context evidence persistence and Microdata candidate persistence.

## Additional persistence foundation added in this branch

Migration `0060_property_research_cache_and_runs.sql` defines:
- `property_research_source_cache`: URL-keyed public-response cache with content hash, byte-size integrity check, expiry, ETag and Last-Modified metadata.
- `property_research_runs`: durable run state and JSONB checkpoints, counters for fetches/cache hits, and resumable status values.

`src/infrastructure/db/postgres-property-research-store.ts` implements PostgreSQL cache reads/writes and research-run save/load. `fetchPublicHtml` now accepts this store: it checks a fresh entry before DNS/network access and stores successful bounded responses with a six-hour default TTL. The authenticated URL intake and existing collection route inject the shared PostgreSQL adapter when DATABASE_URL is configured. The intake persists RUNNING, PAUSED (identity exception), COMPLETED and FAILED lifecycle states with phase checkpoints; fetch and cache-hit counters are instrumented. Intake starts are serialized per URL with a PostgreSQL advisory lock: a concurrent request receives the existing RUNNING run instead of creating a duplicate. A stale RUNNING run can be atomically reclaimed after a two-minute inactivity window; FAILED runs with a durable safe checkpoint can also be reclaimed. Each cache hit or network fetch refreshes the active run heartbeat and durably checkpoints fetch/cache counters, so long multi-page collections are not mistaken for abandoned work and interrupted-run metrics are not lost. Recovery replays the safe intake stages through the response cache. Before immutable passport-version persistence, the workflow durably records stable passport/source/version IDs; on recovery it checks whether that version already committed and marks the run complete rather than duplicating it. If the version did not commit, the same IDs are reused for the retry. The response returns a runId, and authenticated GET /api/property-research-runs/:id reads persisted state. Tests cover atomic stale-run claims, committed-version detection, pre-persistence checkpoint ordering, canonical URL deduplication, cache behavior and store integrity. A failure-injection test now simulates the client losing the COMMIT response after the database has committed; the recovery store detects the immutable version by ID, proving the route can complete without issuing a duplicate version insert. A failure-injection test now simulates the database committing a passport version while the client loses the COMMIT response; it verifies the durable version lookup detects the commit. The full HTTP retry response is also exercised by the PostgreSQL route fixture after forcing the durable run into a FAILED checkpoint while retaining the already-committed version. A test-only PostgreSQL client shim now executes the actual passport-version COMMIT and then drops its acknowledgement inside the HTTP intake route. The route detects the already-committed immutable version, returns the recovered DRAFT workspace, and creates no duplicate version. A PostgreSQL integration test now creates an isolated schema and verifies concurrent start serialization, stale-run recovery, version lookup and completion persistence against a real database; it runs when TEST_DATABASE_URL is available (configured in CI). Latest tested head `df44432e6dbdd64baddd6120e55511e34aa9335b` passed TypeScript, unit and PostgreSQL integration tests plus the security scan: 1,347 passed, 1 skipped, 0 failed. The name-only intake response and single name-or-URL UI input are covered by this head's CI. The skipped test is the separate LIVE ACCEPTANCE check that calls the existing OpenAI passport generator; it is not part of this public-source collector slice. Migration 0060 has not been applied to the production database. Automatic recovery from PAUSED identity-review runs is not implemented; FAILED runs are retried only when a durable checkpoint exists.

## Not implemented yet

| Capability | Status | Why it remains open |
|---|---|---|
| Search by ЖК name | NOT_IMPLEMENTED — source audit complete | No confirmed free, commercially permitted and current API was found. Official ЕИСЖС API access is governed by business access terms; do not use non-commercial mirrors or scrape search-engine/internal catalog endpoints. See `TARGETED_JK_RESEARCH_PROMPT_SKILL_AUDIT.md` §7.1. |
| Official-source verification | NOT_IMPLEMENTED | A user-provided URL is not proof of domain ownership or developer authority |
| Wider field extraction | PARTIAL | JSON-LD + schema.org Microdata candidates and bounded visible context are supported; unstructured free-text facts still need source-specific extraction rules and remain non-facts |
| Source cache / content fingerprints | CONDITIONAL_REVALIDATION_TESTED_PENDING_MIGRATION | Safe fetcher and intake/collection routes use PostgreSQL cache; expired entries support ETag / Last-Modified conditional requests and 304 reuse; CI passes, migration remains unapplied |
| Ambiguous passport commit detection | STORE_LEVEL + DIRECT HTTP COMMIT-ACK FAULT INJECTION CI PASS | Store-level and HTTP-route tests simulate a successful PostgreSQL COMMIT followed by a lost acknowledgement; the route recovers the existing immutable version without a duplicate insert. The fault injector is test-only and is not loaded by production. |
| Durable research checkpoints / resume | STALE_RUN_RECOVERY_CI_PASS_PENDING_MIGRATION | Stale RUNNING URL intakes are atomically reclaimed; stable version IDs plus a pre-persist checkpoint prevent duplicate immutable versions after an interrupted commit. PAUSED identity-review recovery remains manual; FAILED runs are retried only when a durable checkpoint exists. |
| Incremental diff refresh | NOT_IMPLEMENTED | No persisted source-to-fact dependency graph yet |
| Buyer Intelligence collection | NOT_IMPLEMENTED | No CRM/review research connector is active in the runtime slice |
| Walking-route enrichment | NOT_IMPLEMENTED | No route adapter wired into this workflow |
| End-to-end real-site acceptance | PASSED (isolated) | Three public project pages collected; 5 assigned pages, 12 CANDIDATE facts and 132 evidence excerpts; no production writes |

## Verified live-site smoke matrix (2026-12-21)

The isolated live collector smoke completed successfully against three public project pages across two developer domains. This tests collection and scope decisions; it does not create persisted passports or write to Render.

| Project page | Assigned source pages | CANDIDATE facts | Evidence excerpts |
|---|---:|---:|---:|
| ЖК «Облака» — `https://semya.group/oblaka` | 2 | 4 | 44 |
| ЖК «Дом 48» — `https://semya.group/dom-48` | 2 | 4 | 44 |
| ЖК «Эклипс» — `https://rzv.ru/objects/v-realizatsii/eklips/` | 1 | 4 | 44 |
| **Total** | **5** | **12** | **132** |

- Neighboring project pages and apartment-selection/floor-plan pages remained unassigned; no cross-project facts were attached.
- A duplicate URL no longer appears as both assigned and unassigned. Discovered pages are canonicalized/deduplicated before processing; final assignment lists are deduplicated as a defensive invariant.
- Additional candidate domains were not crawled where robots rules disallowed access or could not be verified. No access restrictions were bypassed.
- The smoke workflow uses public collection only. The separate HTTP/PostgreSQL fixture test verifies DRAFT persistence and recovery using cached fixtures.

## Verified CI and release status

- Main merge baseline: `71c8fa482b2f11d26ae790804b29b145150795e1`. Pre-merge feature test head: `69fdc3fb48e66ca4331205843086d609927ca68a`.
- TypeScript: passed.
- Full test suite: **1,347 passed, 1 skipped, 0 failed**.
- Security scan: passed.
- Live-site smoke: passed.
- The one skipped test is the separate LIVE ACCEPTANCE call to the existing OpenAI generator; no OpenAI API call or new paid API was made.
- Production/Render was not changed. Migration `0060_property_research_cache_and_runs.sql` has not been applied to production.

## Remaining limitations and gates

1. **Name-only discovery remains NOT_IMPLEMENTED.** The one-input field accepts a public URL. A name-only request returns `NEEDS_SOURCE_URL` because no free, current, commercially permitted discovery API has been verified. No paid API or search-engine scraping is introduced.
2. **Commit-acknowledgement recovery is covered.** CI injects a fault after PostgreSQL has committed the passport version but before the client receives the acknowledgement. The real HTTP intake route recovers the existing version, returns the DRAFT workspace and creates no duplicate. The shim is isolated under `tests/support/` and is not loaded by production.
3. **Source authority remains conservative.** Production intake records user-supplied URLs as SECONDARY until official authority is independently established; all extracted facts remain CANDIDATE.
4. **No production migration or deployment** until the remaining review gates are explicitly accepted.

## Next implementation order

1. Keep the existing URL-only intake in main; do not rebuild or duplicate its safe-fetch, immutable-version or recovery path.
2. Name-only discovery remains blocked. Continue research only if a free, current and commercially permitted source is verified. Do not use the paid ЕИСЖС business API, scrape search engines or undocumented internal catalog endpoints, guess developer domains or bypass access controls.
3. Automatic BUILDING/LOT subject creation is a separate future slice. Require stable structured entity identifiers and explicit parent relationships from representative sources; otherwise retain the current quarantine behavior.
4. Keep source authority SECONDARY until independently established, and all extracted observations CANDIDATE until the existing evidence policy permits promotion.
5. Migration 0060 and any production/Render deployment remain separately access-gated. No production migration or deployment is implied by the merge to main.
