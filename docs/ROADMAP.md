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

## Current development priority — owner-approved delivery sequence

**Decision date: 2026-12-16.** This section is the authoritative execution order. Older phases above describe long-term architecture/backlog and are not permission to start those workstreams.

1. **P0 — Finish the Publication Studio vertical slice.** The current PR #197 candidate now has a completed automated real-browser walkthrough on exact SHA `77023141c96fa5e4f30eacc002325446ae77da9b`: isolated synthetic employee journey from object selection and passport import/review through separate PKP fact confirmation, three text variants, edit/save/select/history comparison, admin-only photo upload and role classification, gallery recommendation/application, manual reorder, cover selection, deletion, property isolation and the non-publishing readiness explanation. The missing `photo_role` migration was added to all three isolated HTTP test database setups. A further data-path defect was fixed: `/api/photo-library` now selects the persisted `kind`, `width` and `height` required by cover scoring, and the browser walkthrough asserts those values reach the API response and that the cover recommendation is displayed. Fast CI passed and browser acceptance passed: 869/869 tests, 0 failures, 0 skipped; the media restore drill also passed. Run evidence: [CI #49903568938](https://github.com/geelylearning-droid/Avito/actions/runs/49903568938) and [Browser acceptance #49903568948](https://github.com/geelylearning-droid/Avito/actions/runs/49903568948). This establishes **browser-verified on the candidate branch**, not employee-pilot verified or merged into `main`. Targeted integration safety review is complete: the #194 → #196 → #197 dependency chain is correctly stacked; the three newer commits on main touch only documentation assets and do not overlap PR #187's changed paths; the integration branch restores migration 0033 byte-for-byte to its original valid parent version and moves the trigger into forward migration 0066; employee API routes have a global session gate with role/property/CSRF checks, and startup remains loopback-only. This is a targeted review, not a line-by-line sign-off of all 72 files in PR #187. Remaining P0 work is one concise manual visual/usability review and a final bounded review of the remaining integration diff before a separate explicit integration decision. Do not publish or expand features.
2. **P0 exit and stabilization.** Review the actual PR dependency chain and diffs; reconcile migrations and docs; keep the candidate local-only; record exact SHA and evidence. CI green is necessary, not sufficient. Do not merge a large or stacked PR automatically; integration into `main` requires a separate explicit decision after safe diff review.
3. **P1 — Listing Intelligence.** After Publication Studio passes its acceptance gate, deliver a useful read-only operator view of our own listings and their economics. Begin with offline/synthetic contracts and the minimum data model/report needed; do not build a speculative analytics platform. Reuse Avito-native metrics when a future authorized API integration becomes available rather than duplicating them.
4. **P2 — Official Avito API integration (deferred).** Start only after separate owner authorization and verified account access, official scopes, method eligibility and data semantics. First deliver a read-only connector for the exact Listing Intelligence use cases, with provenance, completeness/freshness, idempotent sync and audit. No live listing mutations, paid promotion actions or automatic publication by default.
5. **P3 — Competitive Intelligence.** A separate segment-based workflow, not a required step for each listing. Show sample size and uncertainty; say “данных недостаточно” where appropriate. Do not infer performance from phrase frequency.
6. **P4 — Experiment & Learning Engine.** Use our own listing outcomes and controlled, valid comparisons. Separate observation from causal evidence and business impact. No CTR, ranking, conversion or profit claims from synthetic fixtures or editorial heuristics.

CRM integration, automatic publication, live Avito mutations, public/network deployment and bounded autonomy remain deferred until separately authorized. See [the product delivery governance decision](ARCHITECTURE_DECISIONS/2026-12-16-product-delivery-governance.md).

## Product delivery operating rules

- Optimize for a completed employee capability and measurable business value, not commits, PR count, module count or test count.
- Work in vertical slices. Keep Publication, Listing Intelligence, Competitive Intelligence and Experiment/Learning as distinct product workflows; retain a modular monolith until a real deployment/ownership boundary justifies separation.
- Do not start a new product workstream while the current release gate is blocked. A stacked PR is acceptable only when it is a direct dependency of the same vertical slice.
- Every PR must state: operator problem, visible capability delivered, acceptance evidence, known limitations and what is explicitly out of scope. Prefer small, reviewable diffs. No direct commits to `main`.
- Tests are risk controls, not deliverables. Add or change tests only for a new behavior, regression, security boundary or concrete defect. Do not repeat a successful test cycle without code change or a specific risk. Use fast CI for routine changes and browser acceptance only for UI/critical workflows.
- A successful CI run proves only the exact SHA and checks it executed. It does not prove employee usability, live integration, Avito ranking or business lift.
- For each vertical slice, use the smallest sufficient acceptance sequence: exact-SHA automated checks → one browser walkthrough on synthetic/local data → record defects and fix only real blockers → stop. Do not endlessly polish already accepted functionality.
- Report evidence in distinct states: **implemented**, **automated checks passed**, **browser-verified**, **employee-pilot verified**, **business impact measured**. Never collapse these into “done”.
- Keep synthetic data clearly labelled. Missing or incomplete data is UNKNOWN, not zero. Separate facts, hypotheses and measured outcomes.
- Preserve the security and autonomy boundary: no Avito/CRM credentials or connections, no live listing changes, no publication and no public deployment unless the owner explicitly opens that phase.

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

**Historical snapshot — superseded by the authoritative “Current development priority” section above.** The PR #187 status and browser-validation statements below describe the earlier integration-stack checkpoint only; do not treat them as current release status. The current candidate evidence for PR #194 → #196 → #197, including the completed synthetic browser walkthrough and the remaining manual visual/usability gate, is recorded in the priority section above.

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
