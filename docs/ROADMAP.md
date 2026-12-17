# Roadmap — value and evidence gates

This roadmap distinguishes **code exists** from **live integration verified**, **shadow operation proven**, and **business impact measured**. Passing unit tests proves software behavior against fixtures; it does not prove account access or ROMI lift.

## Phase 0 — Foundation
**Status: MOSTLY IMPLEMENTED; live source verification remains open.**
- canonical architecture and domain boundaries;
- source inventory/provenance conventions;
- Avito capability matrix;
- security/autonomy guardrails;
- database model and migrations;
- CI/typecheck/test baseline.

**Exit:** source ownership and permitted operations are verified for the actual agency account and systems.

## Phase 1 — Observe (L0)
**Status: PARTIAL IMPLEMENTATION; not yet proven end-to-end on live data.**
- Avito read-only client and Stats ingestion command;
- listing/property/metric persistence;
- CRM JSON batch import with separate lead-event and financial-outcome completeness watermarks;
- lead/deal models and ingestion coverage;
- sync health and readiness checks.

Still required:
- actual account connectivity/scopes and complete item coverage;
- operational property inventory source;
- production CRM connector or repeatable reliable export;
- reconciliation of platform spend and CRM/accounting records;
- freshness, completeness and attribution SLOs.

**Exit:** a trustworthy read-only digital twin with reconciled data-to-margin traceability.

**P0 semantic gate implemented in code:** the economic snapshot joins margin to exact CRM contact source IDs from the Avito exposure interval, includes later deal closures through a shared 90-day horizon, and requires both a lead-completeness watermark through exposure end and a financial-completeness watermark through cohort maturity. The 90-day horizon and watermark guarantees still require validation against real agency exports.

## Phase 2 — Analyze & Recommend (L1)
**Status: SUBSTANTIAL BACKEND MODULES; operator product surface and live validation remain.**
- funnel, cohort, anomaly, bottleneck and unit-economics modules;
- listing conversion intelligence and photo/media analysis;
- content validation and recommendation building blocks;
- decision objects, work queue and management/shadow reports;
- daily agency financial center with portfolio CPQL/ROMI completeness gates;
- read-only API and Content Studio operator panel for the latest financial center, reconciliations, monthly spend run-rate and validated causal marginal budget cuts/additions;
- listing-level CPQL, view-to-contact and matured net-contribution trend signals from exact non-overlapping UTC-day cohorts, persisted idempotently by listing/day with a read-only history endpoint; historical property-only attribution and portfolio trend claims remain blocked;
- monthly promotion run-rate forecast from fresh, exact-window Avito Stats spend, gated on complete account scope and an explicit monthly cap.

Still required:
- prove recommendations on representative live data;
- expose data coverage and uncertainty clearly;
- prioritize by incremental contribution margin;
- provide a minimal operator-facing report/dashboard/API;
- validate daily trend coverage against live Avito Stats and CRM exports; add an explicit CRM stage-to-originating-CONTACT link before claiming acquisition-cohort CPQL, and verified historical inventory/ownership snapshots before enabling portfolio-level trend alerts or any automatic action based on observational trend signals.

**Exit:** recommendations are reproducible, explainable and reconciled to agency economics.

## Phase 3 — Approve & Execute (L2)
**Status: GUARDED EXECUTION SCAFFOLDING; live account contracts unverified.**
- approvals, action plans, reservations, audit and recovery;
- mutation preflight and promotion execution scaffolding.

Still required:
- live verification of scopes, endpoints, product eligibility and exact mutation behavior;
- controlled human-approved pilot with strict financial limits;
- end-to-end rollback and reconciliation evidence.

**Exit:** authorized reversible actions execute safely on the actual account.

## Phase 4 — Measure & Learn
**Status: EXPERIMENT / LEARNING INFRASTRUCTURE EXISTS; business evidence is not established.**
- experiment registry and cohort planning;
- causal gates and dose-response experiments;
- conversion observations and hypothesis layer;
- financial lead linkage and maturity checks.

Still required:
- representative CRM lead-to-deal linkage;
- verify experimental unit, variant exposure and arm-specific metric denominators against the actual Avito delivery model; current code separates exposed-unit counts from funnel traffic denominators, rejects non-finite/fractional counts and snapshots from another listing, and distinguishes internal exposure consistency from authoritative channel-delivery proof; controlled causal learning is fail-closed until variant delivery is verified;
- calibrate maturity window to actual agency conversion delays;
- unify opportunity ranking and allocation economics;
- demonstrate at least one experiment that improves qualified-lead/deal economics; a causal lift in an upper-funnel metric (impressions/views/contacts) is not evidence of incremental contribution margin and must not be reported as financial ROI;
- require separate, reconciled arm-level CRM outcomes and mature deal-margin evidence before any experiment can claim incremental financial impact; missing lead/deal linkage or incomplete maturity remains unknown, not zero.
- the financial-evidence contract is documented in `docs/EXPERIMENT_FINANCIAL_EVIDENCE_CONTRACT.md`. Internal assignment/exposure consistency is not treated as proof of Avito variant delivery; the evaluator now requires a separate `deliveryVerified` gate, which current ingestion deliberately leaves false. Current controlled assignment/exposure records do not link to CRM CONTACT source IDs or prove variant delivery at the CRM contact level, so arm-level financial causal claims remain blocked until the actual Avito/CRM integration supplies an authoritative join key.

**Exit:** learning produces repeatable, economically material evidence rather than fixture-only confidence.

## Phase 5 — Bounded Autonomy (L3)
**Status: NOT PRODUCTION-ENABLED.**
- policy/guardrail/recovery primitives exist.

Still required:
- live pilot proof;
- explicit per-action/day/account limits;
- circuit breakers and kill switch verification;
- proven incremental value and reliable rollback.

**Exit:** narrow reversible actions operate autonomously within measured bounds.

## Phase 6 — Optimization
**Status: BACKEND DECISION MODEL ALIGNED IN SHADOW CODE; live validation remains.**
- portfolio budget ranking and funded allocation now use the same validated causal dose-segment contribution margin;
- observational funnel rates and average cohort ROMI remain diagnostics and cannot price additional paid spend;
- validated creative-pattern effects no longer multiply or inflate causal paid-spend margin;
- budget cuts require a fresh, exact-scope causal curve and are bounded to the highest validated marginal dose segment; average cohort ROMI alone cannot authorize a cut.

Still required:
- representative live dose experiments and validation of scope transfer / contamination assumptions;
- incremental portfolio-level counterfactual;
- forecast calibration and stress testing;
- continuous measurement of contribution-margin lift.

## Mandatory open-source-first development gate

**Adopted: 2026-12-17. Applies to every substantial feature, module, integration, parser, feed generator, worker, analytics capability and infrastructure component.**

We will not automatically build a capability from scratch. Before implementation, we must search GitHub and relevant ecosystems for existing solutions, inspect actual source/tests/maintenance, verify licenses, compare compatibility and operational cost, and record an explicit decision: **ADOPT / INTEGRATE / ADAPT / PATTERN ONLY / BUILD / DEFER / REJECT**.

Required rules:
- Search by capability and implementation terms, not only by our product name. Search across public owners, organizations, forks and relevant ecosystems; include known repositories and their upstream/dependency relationships.
- Maintain a watchlist of relevant GitHub owners and repositories. Review it before substantial work and check for meaningful new projects/updates. The watchlist is a starting point, never the search boundary.
- Inspect implementation, data model, tests, CI, releases, recent activity, open issues, dependencies, security and performance. README claims alone are not evidence.
- Verify the actual license before copying/adapting code or adding a dependency. No license or ambiguous rights means no code reuse; architecture-only learning may still be recorded.
- Compare candidates with existing internal code. Prefer a proven reusable component or narrow adapter where it fits; do not replace working code without a measured compatibility and migration case.
- For work expected to exceed 2–3 engineering days, complete and record the targeted reuse audit before implementation. Re-check if scope changes or new sub-capabilities emerge.
- If discovery is incomplete, mark the task **BLOCKED — REUSE AUDIT REQUIRED**. A documented search with no suitable candidate supports a BUILD decision.
- Never adopt scraping, private endpoints, CAPTCHA/anti-bot bypass, unauthorized account access, or tools that violate platform/privacy constraints.
- API wrappers and MCP servers are not assumed to implement feed generation, schema validation, or a full business workflow. Evaluate each capability separately.

The controlling procedure, audit template and repository watchlist are in [OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md](OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md). Findings are recorded in [OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md](OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md) and the dedicated [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md).

**Immediate consequence:** Bulk Publication B2/B3 may not begin as bespoke implementation until a side-by-side reuse audit compares our B1 import/batch lifecycle and candidate XML/feed builders/API adapters. This is a discovery and decision gate, not a reason to discard our tested B1 work. Official current Avito real-estate schema remains the controlling XML contract. No third-party code/dependency is adopted by this rule.

---

## Current development priority

> **Historical priority snapshot — superseded.** The controlling order is the later section **“Owner-approved immediate delivery order (2026-12-17)”** below and ADR `adr/2026-12-17-vertical-slice-first-delivery.md`. The current single-property Publication Studio path already exists in PR #187 and has synthetic HTTP integration coverage; do not rebuild it. The next implementation target is the 100-object synthetic vertical slice defined in `VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md`. Latest B2e and documentation CI evidence is recorded in the execution ledger.


**Owner-approved direction (2026-12-17):** freeze P0 feature expansion; P1/P2 Listing Intelligence is implemented and exact-SHA CI verified, with employee acceptance still open. Do not keep expanding P1/P2 while waiting for the employee walkthrough. The next Publication priority is P3 Bulk Publication Studio. B1a–B1f are implemented with exact-SHA CI evidence, including 9,000-row PostgreSQL recovery acceptance; employee acceptance remains open. The first-pass reuse audit is complete: keep B1, run a pg-boss comparison before building continuous worker orchestration, and use fast-xml-builder as the preferred B3 serializer candidate only after official real-estate schema verification. B2a canonical field-mapping engine is in Draft PR #214 (exact head `a3195d41279f585ddb272acbdc0af1eefff002b2`; CI run #50030009425 passed on the exact SHA). No third-party mapping dependency is adopted. B2b1 immutable mapping-template persistence is in Draft PR #215 (stacked on #214; exact head `a80e5a257c5a2939fb39eb40c960195fa28b9871`; CI pending). It stores owner-scoped immutable versions with concurrency-safe version allocation. B2b2 native employee UI and preview/apply API remain next; B2c passport linking/inventory reconciliation remains gated on a configured authoritative agency source. B3 remains blocked on the official category contract. Photo Intelligence expansion follows the bulk vertical slice. Avito/CRM integrations, live listing mutations, automatic publication and public/network deployment remain separately gated.

1. **P0: Publication Studio — freeze current scope; keep acceptance open.** The property-scoped workflow is implemented: select object → upload passport → review extracted suggestions → separately confirm PKP facts → generate/edit title and description variants → select primary version → upload/organize photos → review preparation readiness. The continuous synthetic HTTP journey and exact-SHA CI have passed for the current candidate. Do not add unrelated polish or OCR unless a concrete blocker is found. Conduct one employee browser walkthrough when a PC is available; no claim of employee acceptance or release before then.
2. **P1: Listing Intelligence — implementation and CI verified; employee acceptance open.** Read-only per-listing observations, daily trend, source/provenance, completeness/freshness and content-version performance history are implemented in PR #203. The 7-day evidence-gated diagnostic panel requires seven consecutive UTC-day observations, flags samples below the existing 100-view minimum without calling it a market benchmark, reports views with no contacts as an observation, and withholds economic conclusions when qualified-lead coverage or financial maturity is incomplete. Final P1/P2 feature SHA `6a2cad05192509ff0a96090eb9322bd2983f40b5` passed exact-SHA CI run [#49916633719](https://github.com/geelylearning-droid/Avito/actions/runs/49916633719), with both required jobs successful. Bounded authorization/data-contract review is complete. Employee walkthrough remains open; no causal recommendations or missing-value imputation. Freeze further P1/P2 expansion unless a concrete defect or acceptance finding appears.

3. **P2: Economic decision usefulness — implemented; exact-SHA CI verified; employee acceptance open.** PR #203 separates operational diagnostics (latest seven completed calendar days) from economics (latest seven consecutive matured acquisition cohorts, cutoff derived from the API-provided maturation horizon). The economic panel requires exact daily Avito spend, complete CRM lead coverage and all seven cohorts marked MATURED under direct originating-CONTACT attribution. It shows attributed margin, Avito spend, margin less spend and CPQL only with at least 3 qualified leads and positive spend. Missing evidence stays unknown. It does not report agency net profit or causal advertising lift and cannot recommend budget increases/cuts. Final cohort-window correction SHA `6a2cad05192509ff0a96090eb9322bd2983f40b5` passed exact-SHA CI run [#49916633719](https://github.com/geelylearning-droid/Avito/actions/runs/49916633719), with both required jobs successful. Employee walkthrough remains open.
4. **P3: Bulk Publication Studio — B0 official-schema blocker; B1a–B1f CI verified; employee acceptance remains open.** Make one managed batch handle up to 9,000 listings end-to-end: import, map fields, deduplicate, prepare, review, generate and validate official XML, export and reconcile item-level errors. PR #206 B1a CSV parser/preview planner passed exact-SHA CI on `860c93672e48108e5a0bd23404873612b191331e` (run #50009392642), including a 9,000-row fixture split into 36 chunks. Stacked PR #207 adds XLSX parsing and manifest-driven PDF/DOCX passport ZIP ingestion; exact head `3903df94f6b68647d577d747a21a30756c86215f` passed CI run #50010859224. Stacked PR #208 adds persistent owner-scoped batch/items/events, idempotency, queue/pause, DB-clock leases and resumable bounded chunk claims; exact head `e3083b7fc229381fa508fb7d95bd1e14a568d486` passed CI run #50013616763. Draft PR #209 adds authenticated CSV/XLSX upload and owner-scoped batch/row monitor UI; earlier head `02ee80e6b21620666bb9fd7acec62db5b86d15a2` passed CI #50015109135; current exact head `6235a1a2ab90df191585931cf0363434dc564e8d` adds integration tests for CSRF, idempotency, owner scoping and malformed UTF-8 rejection and passed exact-head CI #50015590386 (repository-sanity, TypeScript, all tests and media restore drill). B1d is CI VERIFIED; employee acceptance remains open. Draft PR #212 adds B1e: one-shot bounded offline intake worker, CSRF-protected queue/pause and employee status controls. Valid imported rows remain NEEDS_REVIEW until mapping, reviewed passport linkage and internal-inventory reconciliation exist; invalid rows become BLOCKED. Exact head `3f0a51e8604f5505ab7bc0adbe129bd27b31e512` is under CI #50016760406 (repository-sanity passed, typecheck/tests running). B2a field-mapping engine is in Draft PR #214 with exact-SHA CI pending; B2b versioned mapping-template persistence/native UI and B2c reviewed passport linking/inventory reconciliation remain open. Draft PR #213 adds B1f real PostgreSQL acceptance: 9,000 synthetic rows through parser/planner/store, 36 bounded insert chunks of max 250, idempotency, 2,500-row checkpoint, active-lease exclusion, forced crash/lease-expiry recovery, attempt/event-count checks and no terminal reprocessing. Initial head `550d0f7f29c42dbaa19be87583860f34aad072e0` exposed a real cursor defect (terminal rows pinned the cursor at 1); fixed with a status-filtered MIN query in corrected head `7b898570c6508b558034eced3dc45da5e0716071`, now under automatic CI #50018229480. B1f is not CI verified until this exact run passes. Mapping, reviewed passport linking, inventory reconciliation, B2, B3 XML and B4 export remain incomplete. B0 official real-estate XML/category schema remains unverified; third-party API mirrors are discovery leads only. Autoload live submission is a separate authorization-gated B5. See `docs/BULK_PUBLICATION_STUDIO.md` and the detailed evidence ledger.
5. **P4: Description Intelligence.** Resume semantic coverage, buyer-intent arguments, factual consistency, editorial quality, hook/CTA and optional lead-magnet validation after the P1 first vertical slice is validated. Keep observed facts, hypotheses and measured effects separate.
6. **P5: Photo Intelligence — foundation and cover evidence gate CI verified; further expansion sequenced after P3.** PR #204 technical metadata foundation passed exact-head CI on `e667dfd9d83e65512b665028a25eadeac43a14b3` (run #50006339573); PR #205 evidence-gated cover recommendation passed exact-head CI on `2b2fa555d9096752b896bd54be746b4fadfd7556` (run #50006822619). Unify these contracts with the existing vision/upload/gallery pipeline without creating a second analyzer. Treat model scores as hypotheses until real listing performance data is lawfully available; do not claim marketplace CTR lift from synthetic tests.
7. **P6: Segmented Competitive Intelligence.** Keep competitor research separate by comparable property segment. Report sample size and uncertainty; say “данных недостаточно” when evidence is weak. Frequency is not effectiveness.
8. **P7: Experiment & Learning.** Use controlled experiments on our own listings only when exposure and outcome evidence is sufficiently complete; distinguish observational differences from causal effects.
9. **Deferred: Avito/CRM integration and live pilot.** Start only after explicit owner authorization, account/data access and verified official capabilities. No scraping, live publication, listing mutation or promotion changes in the current phase.


## Deferred workstream — Content Intelligence

Content Intelligence remains part of the product architecture, but it is not the active delivery lane while P1 Listing Intelligence is being validated. Resume it after the P1 first vertical slice, unless a concrete P0 publication blocker requires a narrowly scoped fix.

Preserved scope:
1. **Description Intelligence Core:** property fact validation/provenance, buyer-intent analysis, semantic clusters, description linting, hook/CTA checks, optional lead-magnet validation, "Пиши, сокращай" editorial checks and fact/compliance checks.
2. **Competitor description research:** compare only comparable public listings; record observable facts and sample sizes. Frequency is not effectiveness; do not invent views, contacts, conversion or spend.
3. **Description variants and operator review:** generate editable, fact-grounded alternatives with clear explanations and unresolved questions. No automatic publication.
4. **Offline evaluation:** use verified facts and clearly labeled synthetic fixtures. Expert scores and offline tests are not evidence of Avito ranking or conversion lift.
5. **Later, after explicit authorization:** connect official Avito data and CRM outcomes, then measure funnel and margin using validated windows and provenance.

The existing Description Intelligence implementation is partial: semantic coverage, buyer-segment evidence, argument hypotheses, copy lint, hook/CTA checks, optional lead-magnet validation and numeric fact matching exist in code. This is not measured conversion improvement. Do not expand it during the active P1 lane without a concrete dependency.

Editorial requirements remain in `docs/DESCRIPTION_INTELLIGENCE.md`: clarity, concrete facts, useful information first, no filler or misleading hype; a lead magnet is optional and may only be offered when the actual asset is ready and deliverable. Hashtags are not used by default. Semantic keywords must be relevant, natural and true for the property.

## CRM acquisition-cohort attribution

CRM pipeline events now accept `originatingContactSourceRecordId`, a stable link to the original CONTACT event. The PostgreSQL importer validates that the target is a CRM CONTACT with matching person identity, event chronology and compatible listing/property identity. The link is immutable after first confirmation. Daily listing history records cohort progression through QUALIFIED, VIEWING, RESERVATION, DEAL and LOST only when the relevant event history is complete and unambiguous. Legacy unlinked stage events remain importable but block cohort-level counts/CPQL for affected data. CPQL and CRM stage progression compare only cohorts with the same fixed 90-day follow-up, preventing right-censoring of recent contacts; calibrate this conservative horizon from real agency stage-delay distributions.

Next: validate the adapter against a real CRM event-history export. A mutable current-status export cannot supply acquisition-cohort conversion. The historical inventory/ownership source remains a separate unresolved gate.

## Property inventory source gate

The current database stores property rows and Avito listing observations, but does not yet prove the agency's complete property portfolio or preserve property lifecycle event history. See `docs/PROPERTY_INVENTORY_SOURCE_CONTRACT.md`. Do not add ownership/history schema speculatively: first select the agency's authoritative CRM/property source and verify its identity, lifecycle, ownership and complete-export semantics. Until then, portfolio ownership/completeness remains UNKNOWN / NOT_CONFIGURED.

## Build-value gate

A new feature is in scope only if it:
- adds agency-owned information unavailable from Avito;
- joins platform metrics to CRM/business outcomes;
- improves causal/economic decision quality;
- enables safe, auditable execution; or
- creates durable proprietary learning.

Do not recreate Avito's native descriptive analytics or add vanity metrics. Do not increase statistical complexity until the data and economic estimators are validated.


## Content Studio engineering delivery track (2026-12-16)

This track stabilizes the shared Publication foundation without changing the product priorities above. It is an engineering prerequisite for reliable passport, fact-review and media workflows; it does not authorize live Avito/CRM integrations or automatic publication.

### Product and architecture boundaries

- Keep **Publication**, **Analytics & Optimization**, and **Competitive Intelligence Lab** as separate product directions with distinct workflows and operator surfaces.
- Reuse the canonical property/fact/provenance and media layers; do not make competitor research a mandatory step for each listing.
- Keep the current implementation as a modular monolith in the existing repository. Create another repository only when a concrete deployment, ownership or scaling boundary requires it.
- Treat extracted passport suggestions as unverified until individually reviewed; PKP fact approval remains a separate decision with attributable, append-only audit.
- Use synthetic fixtures for engineering acceptance and label them as synthetic. A green CI run is not evidence of live source access, ranking improvement or business lift.

### Integration candidate — PR #187

**Status at 2026-12-16: open Draft; not merged.** The branch `integration/content-studio-stack-2026-12` assembles the media storage, passport import, PKP and employee access layers. The Metropol test-fixture mismatch was corrected in `067c6f0308bae1bd6fdd64533d21cfd91a68c904`. CI [#2547](https://github.com/geelylearning-droid/Avito/actions/runs/49876483961) passed on that exact code SHA: TypeScript, all 865 tests, repository sanity and isolated media backup/restore. CI [#2548](https://github.com/geelylearning-droid/Avito/actions/runs/49876842028) also passed on exact HEAD `41809acadeb185c1ca6f559cb8dd842a818585af`. PR #187 remains Draft and must not be merged without a separate explicit decision. The branch is diverged from `main` (363 commits ahead, 3 behind; 71 changed files), so a green CI result is necessary but not sufficient for merge. Browser-level employee validation remains open; see [PUBLICATION_STUDIO_MVP_AUDIT.md](PUBLICATION_STUDIO_MVP_AUDIT.md) and tracked issues [#191](https://github.com/geelylearning-droid/Avito/issues/191) and [#192](https://github.com/geelylearning-droid/Avito/issues/192) for the next gates.

The photo lifecycle fixes from PR #185 must be present in this candidate, regardless of the fact that PR #185 was merged into the separate PR #184 integration branch:
- protected object-photo and competitor-photo file responses use `Cache-Control: private, no-store`;
- photo reorder locks the parent property row before locking the gallery, serializing it with uploads;
- reorder accepts only a complete permutation of the current gallery; empty, partial, unknown and cross-property lists fail without changing positions;
- HTTP integration tests assert the no-store response and verify rejected reorder requests leave gallery positions unchanged.

### Delivery sequence and exit gates

1. **Stabilize the integration candidate.** Carry forward the PR #185 media fixes into #187; keep #187 Draft and unmerged.
2. **Verify the migration chain.** Apply the full numbered migration chain through 0067 in order to a clean isolated PostgreSQL database; test fresh installation and idempotent rerun. Do not touch production data.
3. **Run combined synthetic acceptance.** Exercise the continuous synthetic reviewer journey: passport upload/import → employee review → PKP fact confirmation → draft generation → variant persistence and generation audit → reviewer edit/save → primary-version selection → photo upload/gallery/protected file read/reorder/cover/delete. Keep the separate isolated media backup/restore drill as its own CI gate.
4. **Review security and deployment boundaries.** Verify role and property isolation, CSRF, session revocation, append-only audit, failure-closed behavior and loopback-only startup. Network/LAN exposure remains blocked until HTTPS and the trusted deployment boundary are implemented and tested.
5. **Reviewer content workflow authorization.** Reviewer draft generation, version edits and primary-version selection are permitted only for explicitly granted properties, with CSRF validation and an append-only generation audit. The continuous synthetic HTTP acceptance now covers this workflow through photo management; this does not enable publication or external mutations.
6. **Update architecture and operational docs from observed implementation.** Record exact commit, CI run, migration/test evidence, known limitations and outstanding risks. Only then consider marking the integration PR ready; merging requires a separate explicit decision.

### Product work after the foundation gate

Once the shared foundation passes the synthetic acceptance gate, continue the owner-prioritized Content Intelligence workstream:
- Publication: passport → verified facts → title/description variants → employee review → separately uploaded photos → preparation package; no automatic publication.
- Description Intelligence: semantic coverage, fact-grounded arguments, editorial quality, hook/CTA and optional deliverable lead magnet, with uncertainty made explicit.
- Photo Intelligence: hero-image and gallery-order assessment, technical quality and controlled experiments; never present synthetic scores as marketplace CTR evidence.
- Competitive Intelligence remains a separate research workflow; frequency is not proof of effectiveness.
- Analytics & Optimization remains focused on our own listing performance and unit economics, without duplicating Avito's native analytics.

**Explicitly out of scope until separately authorized:** Avito integration, CRM integration, live listing mutations, automatic publication and public/network deployment.


## Migration-chain acceptance addendum — 2026-12-16

The first clean-database run of the real migration runner exposed a pre-existing SQL defect in `0033_financial_outcome_revision_audit.sql`: the `prevent_financial_revision_mutation()` function used an invalid dollar-quote delimiter (`AS $` / `$;`). The migration runner stopped after `0032_crm_lead_sync_state.sql`. This was a real schema-installation defect, not a test harness failure.

Compatibility-preserving remediation in the PR #187 integration branch:
- Restored migration `0033` byte-for-byte to its original valid version from its parent commit, preserving its previously recorded checksum for existing databases.
- Moved the append-only financial revision trigger into new forward migration `0066_financial_revision_append_only.sql`, with valid dollar quoting. This makes the behavior available to clean installations and to existing databases that have already recorded `0033`.
- Added `tests/migration-chain.integration.test.ts`: create an isolated clean database, run the production `scripts/migrate.ts` runner over every numbered migration in deterministic filename order, verify all expected files/checksums and required schema objects, run the migrator a second time, and assert that the migration ledger remains unchanged.
- The migration test explicitly includes migrations `0055–0066`, including competitor gallery/photo intelligence and passport/PKP/employee-review changes.

**Validation status:** CI run [#2485](https://github.com/geelylearning-droid/Avito/actions/runs/49810318901) completed successfully on exact branch HEAD `6d4ec030ae0673da78f06db4a5f5af5aaf38d6ee`: repository sanity, TypeScript, all 862 tests, and the isolated media backup/restore drill passed. The clean-database migration test passed: the production runner applied every numbered migration, verified the expected schema and SHA-256 ledger, then completed a second idempotent run without changing the ledger. Migration-chain clean-install acceptance is therefore passed for this candidate. The full combined product acceptance remains open: passport/PKP and own-photo lifecycle are currently exercised by separate synthetic integration suites, not yet one continuous scenario.


### Follow-up: migration assertion precision

The first forward-fix validation exposed two distinct stages: run #2479 stopped at malformed historical `0033`; after that migration was restored and forward migration `0066` added, runs #2481 and #2482 exposed a test-query issue because `information_schema.triggers` returns separate rows for the UPDATE and DELETE events. The assertion was corrected to select a distinct trigger name and scope it to `event_object_table='deal_financial_outcome_revisions'`. This was a test-query correction, not a change to migration semantics. Run #2485 then passed on the exact current branch HEAD.

### Publication vertical slice — reviewer workflow (2026-12-16)

PR #187 now connects the existing passport, PKP and content-version capabilities into a property-scoped reviewer workflow:

- Reviewer object history is filtered to explicitly granted properties; unscoped object listing no longer exposes the global set.
- Draft generation requires reviewer/admin role, CSRF, a property ID bound to the request and an explicit reviewer grant. The existing PKP verification gate remains authoritative; pending, conflicting, stale, unsupported or unevidenced facts still block claims.
- Version edits resolve the property's ID from the stored version before checking the reviewer grant. Version selection and listing-version assignment are scoped by the property in the route and validated again by their stores.
- The UI links the selected property to the PKP review panel. Passport extraction review imports facts as pending; the employee must separately confirm or reject those facts before the next generation attempt.
- Saving a draft no longer overwrites an existing property row. Generated versions and an immutable `content_generation_audit` record (actor, property, optional passport, model, input hash and generated version IDs) are committed in one database transaction.
- New forward migration `0067_content_generation_audit.sql` creates the append-only audit table and trigger. Historical migrations remain unchanged.
- Reviewer HTTP acceptance covers CSRF rejection, denied cross-property draft/version access, permitted access within a grant and the fact-verification block. The test schema includes a synthetic content-version table for this route coverage.

**Synthetic acceptance update — 2026-12-16:** the continuous reviewer HTTP scenario now exercises one property-bound journey in a single isolated PostgreSQL database and one local Content Studio server: passport upload/import → employee review → PKP fact confirmation → draft generation through a local synthetic OpenAI-compatible endpoint → persistence of three content variants and one generation-audit event → reviewer edit/save → primary-version selection → upload of two object photos → reviewer gallery access and protected file read → reorder → cover selection → delete → final gallery verification. It verifies that the passport, PKP facts, selected text and photo gallery remain bound to the same property; the generation audit records the authenticated actor, property, passport reference, SHA-256 input hash and generated version IDs. The test does not call the public OpenAI API. The separate CI media backup/restore drill remains a separate acceptance step, not part of this same HTTP journey; browser-level visual validation and real employee usability are also still open. The earlier branch HEAD `a8c06a68ca6460ec79ab4213c71412aa1bfdbce7` passed automatic CI run [#49821099038](https://github.com/geelylearning-droid/Avito/actions/runs/49821099038): repository sanity, TypeScript, all 864 tests, and isolated media backup/restore drill. The later exact HEAD `376eb777f26576e14774a6bc1f2e03bf18807415` also passed automatic CI run [#49823624810](https://github.com/geelylearning-droid/Avito/actions/runs/49823624810), including TypeScript, full tests and media backup/restore. PR #187 remains open Draft and unmerged. The UI remains local only: no Avito/CRM integration, no publishing, and no external mutation.


---

## Operational delivery plan and live progress ledger — 2026-12-17

The detailed execution sequence, PR inventory, evidence-backed stage statuses, acceptance gates, and next actions are maintained in [DEVELOPMENT_EXECUTION_PLAN.md](DEVELOPMENT_EXECUTION_PLAN.md).

**Execution authority:** the development execution plan is the operational source of truth for current stage status and PR disposition. This section supersedes earlier priority lists in this roadmap where their ordering conflicts with the active sequence below.

### Active delivery order
1. **Stage 0 — Governance and PR consolidation:** PR #201 is merged into the integration branch; PRs #187, #202, #203, #204 and #205 remain Draft/open. Keep one evidence ledger and audit legacy PRs before closing anything.
2. **Stage 1 — Publication Studio P0:** implementation and exact-SHA CI are verified on `46ee12e5c056a0ccca64b94169d37d2048189a6f`; employee walkthrough and final bounded review remain open; no merge to `main` without separate approval.
3. **Stages 2–3 — Listing Intelligence P1 and economic usefulness P2:** implemented in PR #203; final SHA `6a2cad05192509ff0a96090eb9322bd2983f40b5` passed exact-SHA CI run #49916633719. Freeze expansion pending employee acceptance; no causal/budget claims from observational data.
4. **Stage 4 — Bulk Publication Studio P3:** B1a–B1f remain CI verified for their implemented scope, including the PostgreSQL 9,000-row interruption/recovery acceptance; employee acceptance remains open. B2a (#214 canonical mapping engine), B2b (#215 immutable templates/snapshots) and B2c (#216 employee mapping editor) have passed exact-SHA CI. B2d (#222 resumable mapping application) passed exact-SHA CI on `a0de38fb6570152c7c789e7c980fdf64941e1981` (run #50048326792): repository-sanity, TypeScript, all 914 tests and isolated media backup/restore. Its PostgreSQL acceptance mapped 9,000 rows in 36 bounded chunks, resumed after 2,500 and blocked both rows with duplicate canonical IDs; 8,998 remain NEEDS_REVIEW. B2a–B2d are CI verified for their implemented scope; employee acceptance remains open. B2e (#223 mapping progress and transformed-row preview) is in Draft PR on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382`; CI #50050267027 passed on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382` (repository-sanity, typecheck, full tests and isolated media backup/restore); B2e is CI VERIFIED for its implemented scope, while employee acceptance remains open. The source-level reuse audit is recorded in [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md) and [BULK_MAPPING_REUSE_AUDIT_2026-12-17.md](BULK_MAPPING_REUSE_AUDIT_2026-12-17.md). Preserve the existing batch ledger and mapping engine; no new runtime dependency was adopted. PR #224 extracted the shared reviewed-draft service and passed exact-SHA CI on `909b0eae5bea7ed3da272e98f884d4000c64847f` (run #50054117943). PR #225 now implements the first bounded preparation-orchestration sub-slice on the existing batch ledger: per-item outcomes, DB-clock leases, stale-worker fencing, resumable chunks and generation idempotency. Its latest candidate SHA is `e98524c5166a8b72c25dda17364f866d39010a88`; CI is NOT VERIFIED. Run #50059348225 found a literal backslash-n in the synthetic CSV fixture, fixed in `77fb70f58656067fbc810353d5c207b73a5c343f`. Subsequent runs #50060038039 and #50060243128 failed without job-step details/logs; no CI pass is claimed. The synthetic processor test and real PostgreSQL preparation-store test are separate; combined PostgreSQL + shared-generator acceptance, employee progress/review UI and browser acceptance remain open. The authoritative internal inventory source is not configured, so production passport association/reconciliation/readiness remain blocked. For B3, fast-xml-builder is only a serializer candidate; official current real-estate category schema remains a hard blocker. Avito MCP projects remain potential later API adapters only. B5 live Autoload submission is separately gated and unauthorized.
5. **Stage 5 — Photo Intelligence:** PR #204 technical metadata foundation and PR #205 evidence-gated cover recommendation have passed exact-head CI; resume unification after the P3 vertical slice and only for concrete employee workflow gaps.
6. **Later — Description Intelligence, Competitive Intelligence and Experiment & Learning:** resume in the documented order with factual provenance, segment comparability and controlled evidence gates.
7. **Official Avito/CRM data access and live pilot:** separately authorized only; no connection, scraping, live publication, listing mutation or promotion changes in the current phase.

### Progress recording rule
Update the execution plan after each meaningful stage transition. Before any substantial implementation, complete the mandatory open-source-first reuse audit described above. Code present, PR opened, tests added, or an empty CI result do not count as completion. Record the exact SHA and CI run for CI verification; record a real employee walkthrough for acceptance; record owner-approved merge and post-merge evidence for release.


## Owner-approved immediate delivery order (2026-12-17)

The owner has approved a **vertical-slice-first reset**. This section supersedes earlier wording that implied continuing B2 sub-stages as the immediate next work.

- Freeze B2 expansion after B2e. PR #223 is CI VERIFIED on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382` (run #50050267027, both required jobs successful); employee acceptance remains OPEN.
- Reconcile PR dependencies and the progress ledger. Keep all relevant PRs Draft/unmerged pending their acceptance gates and separate owner authorization.
- The single-property Publication Studio backend workflow is already implemented in PR #187 and covered by the synthetic HTTP journey in `tests/passport-http.integration.test.ts`: passport import/review, separate PKP confirmation, three variants through a local synthetic model endpoint, generation audit, photo lifecycle, content edit and primary-version selection. Exact-SHA CI is recorded; browser-level employee acceptance remains OPEN. Do not rebuild this path.
- Next, extend the same workflow to a 100-object synthetic batch with per-item outcomes, diagnostics, provenance and safe retry/resume, using `VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md`.
- Reviewed passport association and internal inventory reconciliation follow only when an authoritative inventory source/identity contract is available. Until then, no READY status may be inferred.
- Continue official Avito schema discovery as a bounded parallel task. B3 XML remains BLOCKED until current official residential-real-estate schema and media rules are verified.
- After the official contract is obtained, implement offline XML generation, validation and export. Live Autoload, Avito/CRM connections and remote listing mutations remain separately unauthorized.
- Validate the finished workflow at 100 objects before repeating scale/recovery acceptance at 9,000 objects.
- Defer further Listing Intelligence, Photo Intelligence, Competitive Intelligence and Experiment & Learning expansion until the Publication Studio vertical slice is accepted or the owner explicitly reprioritizes.

**Delivery rule:** the unit of progress is an employee capability proven end-to-end, not a count of PRs, migrations, tests or backend modules. CI verification is not employee acceptance, live integration verification or business-impact evidence. See [DEVELOPMENT_EXECUTION_PLAN.md](DEVELOPMENT_EXECUTION_PLAN.md) and [the vertical-slice-first ADR](adr/2026-12-17-vertical-slice-first-delivery.md).


## Development governance — strategy lock (adopted 2026-12-17)

The approved product direction and delivery sequence are a controlled baseline. We do not repeatedly restart discovery or rewrite architecture during implementation.

- Follow the current active delivery order in [DEVELOPMENT_EXECUTION_PLAN.md](DEVELOPMENT_EXECUTION_PLAN.md).
- Read existing ADRs, reuse audits and PR evidence before starting a task. Previously completed research is not repeated without a named new question or new evidence.
- Every task must have a business outcome, bounded scope, chosen approach, dependencies and explicit acceptance/exit criteria.
- After the decision gate, implement the chosen approach. New ideas go to the backlog unless they reveal a critical defect, disprove an assumption, materially improve cost/risk against the same criteria, or reflect an owner-approved requirement change.
- A proposed strategy change requires an evidence-based change note with stay-vs-switch cost, affected work, risks and migration/rollback plan. Material changes require owner approval.
- Preserve completed work. Do not rewrite functioning modules simply because an alternative is available.
- Close a stage when its acceptance criteria are met; optional polish is a separate backlog item.
- CI, employee acceptance and release are distinct statuses. Do not claim one from evidence of another.

The enforceable procedure is recorded in [ARCHITECTURE.md](ARCHITECTURE.md) section 2B and [ADR: Strategy lock and development change control](adr/2026-12-17-strategy-lock-and-change-control.md).


## Mandatory best-system rule — no sunk-cost protection

The project must select the best verified solution for each capability boundary, not the solution we happen to have written ourselves. If an external architecture/system is demonstrably better against the same acceptance criteria and passes license, security, privacy, platform-policy and operational gates, the default decision is **ADOPT / INTEGRATE / MIGRATE**.

Historical engineering effort is a sunk cost. It is not a reason to keep an inferior implementation. Compare only forward-looking migration, integration, regression, operational, training and security costs. If the candidate replaces only one component, adopt that component and retain only the agency-specific domains it does not cover.

When a credible superior candidate appears, pause expansion of the overlapping internal component while completing a bounded comparison. Require source-level evidence, a parity/gap matrix, exact capability boundary, license and maintenance verification, forward-cost comparison, migration/rollback plan and owner approval before a material cutover. Popularity, a polished README or a larger feature list alone is not proof.

This rule is complementary to strategy lock: strategy lock prevents speculative churn; verified superiority is a valid evidence-based reason to change course. Research must still end with a recorded decision. See [ARCHITECTURE.md](ARCHITECTURE.md) section 2B, [OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md](OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md), and [ADR: Strategy lock and development change control](adr/2026-12-17-strategy-lock-and-change-control.md).


## Automated validation pause — owner decision 2026-12-17

GitHub test/CI quota is exhausted. By owner instruction, do not start tests, typecheck, GitHub Actions workflows or reruns until **2027-01-01**. Continue bounded implementation and static review only. Mark CI and test acceptance **PENDING — QUOTA PAUSE**, not passed and not failed. In January, validate the exact current candidate SHA before any merge/release. PR #225 latest candidate at the pause: `3a76cb1cc0b4e5955b38e1d22934bc49a9951078`; the combined 100-object PostgreSQL + shared-generator acceptance has been authored but not run.
