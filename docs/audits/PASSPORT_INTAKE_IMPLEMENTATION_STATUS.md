# Passport Research Engine — implementation status

**Updated:** 2026-12-21  
**Branch:** `feat/passport-research-engine-v2`  
**Status:** partial runtime slice; not production-accepted. Latest implementation head `db7f48ba1544ed3cd7eaec94f85bd23ccf20d762` passed CI and Security scan; the current documentation-only follow-up is awaiting its own CI run.

## Implemented in this branch

### One-link URL intake
- UI provides one input accepting a ЖК name or public project URL; legacy manual passport creation is collapsed into a fallback. A URL starts intake. Name-only input receives the explicit `NEEDS_SOURCE_URL` response until a free, commercially permitted discovery source is verified; the system never guesses a source URL.
- `POST /api/property-passport/intake` safely fetches the seed URL using the existing SSRF-aware public HTTP fetcher.
- The fetched seed response is reused by the collector; the seed URL is not fetched twice.
- Structured extraction resolves the project name and city from either JSON-LD or schema.org Microdata only when exactly one `ApartmentComplex`, `ResidentialComplex` or `ResidentialDevelopment` typed entity provides a name and `addressLocality`.
- Generic `Place`, page title, Open Graph metadata, `addressRegion`, conflicting/mixed subject types, multiple complex Microdata scopes or absent fields do not resolve identity.
- If identity is unresolved, the request returns an actionable error and creates no passport.
- A successful identity creates an immutable version 1 DRAFT.

### Evidence and scope safety
- User-supplied public URLs are recorded as `SECONDARY` / evidence class D until official ownership/authority is independently established.
- Extracted facts remain `CANDIDATE`.
- Seed facts can be assigned to COMPLEX only after identity resolution and are filtered by explicit structured entity type.
- Discovered pages can be assigned to COMPLEX only if structured data contains exactly one matching complex name and city, with no BUILDING/LOT entity. Pages containing recommendation carousels or structured data for another ЖК are quarantined rather than mixed into this passport.
- Pages with no safe scope or narrower scope are returned as unassigned exceptions; their facts are not attached.
- Intake UI presents these as read-only exceptions with the reason for quarantine. It no longer asks the operator to assign every page manually; unresolved scope stays out of the passport.
- Visible H1/H2, paragraphs and list items are parsed with the already-pinned `parse5` library into bounded research context (40 blocks / 700 chars each); nav/header/footer/aside/forms/scripts/styles/templates/iframes and hidden nodes are excluded.
- For explicitly assigned pages, visible copy is persisted as `TEXT_EXCERPT` evidence, separately from fact observations. It never establishes identity or scope and never becomes a passport fact automatically.
- Schema.org Microdata (`itemscope/itemtype/itemprop`) is extracted as structured CANDIDATE data, including nested PostalAddress and Organization values. Conflicting subject types, duplicate complex scopes and narrower LOT/BUILDING entities remain quarantined.
- No building or lot subjects are fabricated.

### Automated tests added
- `tests/property-passport-migration-chain.integration.test.ts` starts the real HTTP server against a disposable migrated PostgreSQL database and exercises `POST /api/property-passport/intake` with preloaded response-cache fixtures: JSON-LD and Microdata inputs create immutable DRAFT passports with CANDIDATE facts; the Microdata path persists visible `TEXT_EXCERPT` evidence; an ambiguous page returns `IDENTITY_NOT_RESOLVED` and leaves the research run PAUSED. These acceptance cases make zero outbound requests and no production writes.
- `tests/resolve-complex-seed.test.ts`: JSON-LD and Microdata identity, missing/untyped data, ambiguous names, region-vs-city, generic Place, mixed subject types, duplicate Microdata complex scopes, cross-complex recommendation carousels, hidden content and nested visible lists.
- `tests/collect-developer-site.test.ts`: seed response reuse, strict scope quarantine, visible-context evidence persistence and Microdata candidate persistence.

## Additional persistence foundation added in this branch

Migration `0060_property_research_cache_and_runs.sql` defines:
- `property_research_source_cache`: URL-keyed public-response cache with content hash, byte-size integrity check, expiry, ETag and Last-Modified metadata.
- `property_research_runs`: durable run state and JSONB checkpoints, counters for fetches/cache hits, and resumable status values.

`src/infrastructure/db/postgres-property-research-store.ts` implements PostgreSQL cache reads/writes and research-run save/load. `fetchPublicHtml` now accepts this store: it checks a fresh entry before DNS/network access and stores successful bounded responses with a six-hour default TTL. The authenticated URL intake and existing collection route inject the shared PostgreSQL adapter when DATABASE_URL is configured. The intake persists RUNNING, PAUSED (identity exception), COMPLETED and FAILED lifecycle states with phase checkpoints; fetch and cache-hit counters are instrumented. Intake starts are serialized per URL with a PostgreSQL advisory lock: a concurrent request receives the existing RUNNING run instead of creating a duplicate. A stale RUNNING run can be atomically reclaimed after a two-minute inactivity window; FAILED runs with a durable safe checkpoint can also be reclaimed. Each cache hit or network fetch refreshes the active run heartbeat and durably checkpoints fetch/cache counters, so long multi-page collections are not mistaken for abandoned work and interrupted-run metrics are not lost. Recovery replays the safe intake stages through the response cache. Before immutable passport-version persistence, the workflow durably records stable passport/source/version IDs; on recovery it checks whether that version already committed and marks the run complete rather than duplicating it. If the version did not commit, the same IDs are reused for the retry. The response returns a runId, and authenticated GET /api/property-research-runs/:id reads persisted state. Tests cover atomic stale-run claims, committed-version detection, pre-persistence checkpoint ordering, canonical URL deduplication, cache behavior and store integrity. A failure-injection test now simulates the client losing the COMMIT response after the database has committed; the recovery store detects the immutable version by ID, proving the route can complete without issuing a duplicate version insert. A failure-injection test now simulates the database committing a passport version while the client loses the COMMIT response; it verifies the durable version lookup detects the commit. The full HTTP retry response is also exercised by the PostgreSQL route fixture after forcing the durable run into a FAILED checkpoint while retaining the already-committed version. A direct fault injection that drops the actual COMMIT acknowledgement inside the HTTP route remains open. A PostgreSQL integration test now creates an isolated schema and verifies concurrent start serialization, stale-run recovery, version lookup and completion persistence against a real database; it runs when TEST_DATABASE_URL is available (configured in CI). Latest code and UI head `1475a5486fd6228905dffc041fc2f613389d0fb8` passed TypeScript, unit and PostgreSQL integration tests plus the security scan: 1,337 passed, 1 skipped, 0 failed. The name-only intake response and single name-or-URL UI input are covered by this head's CI. The skipped test is the separate LIVE ACCEPTANCE check that calls the existing OpenAI passport generator; it is not part of this public-source collector slice. Migration 0060 has not been applied to the target database. Automatic recovery from PAUSED identity-review runs is not implemented; FAILED runs are retried only when a durable checkpoint exists.

## Not implemented yet

| Capability | Status | Why it remains open |
|---|---|---|
| Search by ЖК name | NOT_IMPLEMENTED — source audit complete | No confirmed free, commercially permitted and current API was found. Official ЕИСЖС API access is governed by business access terms; do not use non-commercial mirrors or scrape search-engine/internal catalog endpoints. See `TARGETED_JK_RESEARCH_PROMPT_SKILL_AUDIT.md` §7.1. |
| Official-source verification | NOT_IMPLEMENTED | A user-provided URL is not proof of domain ownership or developer authority |
| Wider field extraction | PARTIAL | JSON-LD + schema.org Microdata candidates and bounded visible context are supported; unstructured free-text facts still need source-specific extraction rules and remain non-facts |
| Source cache / content fingerprints | CONDITIONAL_REVALIDATION_TESTED_PENDING_MIGRATION | Safe fetcher and intake/collection routes use PostgreSQL cache; expired entries support ETag / Last-Modified conditional requests and 304 reuse; CI passes, migration remains unapplied |
| Ambiguous passport commit detection | STORE_LEVEL_FAILURE_INJECTION_CI_PASS; HTTP RETRY RECOVERY FIXTURE PASS | Store-level test simulates a lost COMMIT acknowledgement; HTTP + PostgreSQL fixture verifies retry recovery from a durable PERSISTENCE_PENDING checkpoint without a duplicate version. Direct in-route COMMIT-acknowledgement fault injection remains open. |
| Durable research checkpoints / resume | STALE_RUN_RECOVERY_CI_PASS_PENDING_MIGRATION | Stale RUNNING URL intakes are atomically reclaimed; stable version IDs plus a pre-persist checkpoint prevent duplicate immutable versions after an interrupted commit. PAUSED identity-review recovery remains manual; FAILED runs are retried only when a durable checkpoint exists. |
| Incremental diff refresh | NOT_IMPLEMENTED | No persisted source-to-fact dependency graph yet |
| Buyer Intelligence collection | NOT_IMPLEMENTED | No CRM/review research connector is active in the runtime slice |
| Walking-route enrichment | NOT_IMPLEMENTED | No route adapter wired into this workflow |
| End-to-end real-site acceptance | NOT_RUN | Route-level fixture acceptance now passes against a disposable PostgreSQL database; live public-site smoke tests remain open |

## Candidate live smoke-test matrix (not yet executed)

These public pages were identified as representative acceptance candidates. This is a test shortlist, not a claim that the current collector has passed them or that their raw JSON-LD has been inspected.

| Candidate | Public page | Intended stress case |
|---|---|---|
| ЖК Z-town | https://z-town.ru/ | Dedicated project website; test identity resolution where visible project branding and address are present. |
| ЖК «Городские сады» | https://vrndk.ru/projects/zhk_gorodskie_sady/ | Developer's project page; test project facts alongside multiple building references and related projects. |
| ЖК «Облака» | https://semya.group/oblaka | Project page within a multi-project developer portal; test that navigation and neighboring projects do not contaminate the selected complex. |

The collector must be run only in an isolated acceptance environment with disposable test storage. Do not create test passports in the Render production workspace. If a page does not expose unambiguous structured identity, the expected safe result is IDENTITY_NOT_RESOLVED—not a guessed passport.

## Release gates

1. Run the intake against at least three real sites: structured-data-complete, Microdata/visible-context, and mixed complex/building/lot markup, only in an isolated disposable environment.
2. Confirm no wrong identity, no scope leakage, no ungrounded VERIFIED status, and no duplicate seed fetch.
3. Add direct HTTP-route fault injection for a lost COMMIT acknowledgement, proving recovered response and no duplicate immutable version.
4. Confirm graceful failure when the source blocks access or identity cannot be resolved; keep unassigned pages quarantined.
5. Keep PR in Draft and do not deploy to Render until these gates pass.

## Next implementation order

1. Run isolated real-site smoke tests against Z-town, «Городские сады» and «Облака»; record which expose JSON-LD, Microdata or only visible text.
2. Add direct HTTP-route lost-COMMIT acknowledgement injection and verify recovery/no duplicate version.
3. Continue source-authority verification and no-cost name-search research only when a compliant source is found; never scrape search engines or bypass blocks.
4. Add incremental diff refresh and improve passport-level exception review without reintroducing page-by-page operator mapping.
