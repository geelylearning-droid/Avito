# Roadmap — value and evidence gates

> **Operating decision (2026-12-19):** work must continue without requiring the owner to have a computer, local development environment, paid hosting, expiring trial infrastructure, or manual technical setup. Do not use Render or another paid/trial host as a prerequisite. Implement and verify what can be completed in the repository and GitHub Actions. Anything requiring unavailable runtime access, persistent external services, live accounts, or real-world operator observation stays explicitly deferred; never ask the owner to run commands or claim unverified acceptance. The owner provides product direction and evaluates deliverables, not infrastructure operations.
>
> **Immediate product objective:** make the strongest complete, repository-verifiable Content Studio experience possible, prioritizing the canonical passport-backed new-build listing workflow. See [Content Studio product audit](CONTENT_STUDIO_PRODUCT_AUDIT_2026-12-19.md).

## Operating rules

1. **No owner-side setup.** No local commands, Docker, database provisioning, secrets, account credentials, or deployment steps as prerequisites for progress.
2. **No paid or expiring infrastructure.** Render and trial hosting are out of scope unless the owner explicitly changes this decision.
3. **Repository-first delivery.** Prefer product functionality, deterministic fixtures, documentation, static checks and focused GitHub Actions workflows that run in the repository's existing CI.
4. **Honest evidence labels.** Distinguish implemented, repository-verified, runtime-unverified, and live/business-unverified. CI passing does not prove browser usability, real content quality, or conversion lift.
5. **Defer blocked verification.** Keep a concise deferred list; do not make it the next owner action and do not stall unrelated work.
6. **No test theatre.** Add a test only when it protects a meaningful product behavior or catches a concrete defect. The goal is a usable product, not test/PR volume.
7. **No unapproved spend or live integrations.** Do not call live OpenAI APIs, incur API cost, connect Avito/CRM accounts, or publish listings without separate approval.


## Buyer research integration — ICP, JTBD and customer discovery (2026-12-19)

Reviewed the new root research files `ICP в недвижимости единая методика.md`,
`Кастдев как проводить правильно.md`, and the additional Voronezh high-ticket
new-build ICP research supplied in chat.

Adopted into the existing Buyer Brief/JTBD reference and the single copywriting
entrypoint; no parallel ICP module, customer database, lead score, anti-ICP
rejection rule or experiment engine was created.

- Reuse the existing `BuyerBriefInput` fields for situation, trigger, goal,
  financial context, decision progress, requirements, preferences, criteria,
  concerns, alternatives, reported statements, observed actions, inferences,
  hypotheses, evidence source and capture date. The passport-first Buyer Brief UI
  now exposes these fields; the draft endpoint parses them and edit/re-review
  rehydrates the same evidence context from the immutable source version.
- Apply five qualification lenses only when relevant: purchase path/ability,
  trigger/timing, JTBD, barriers/risks, and decision behaviour. Collect only
  necessary information; do not infer income, creditworthiness, family roles or
  motives from demographics.
- Keep reported statements, observed actions, manager inferences and hypotheses
  separate. These buyer-evidence classes do not replace or alter passport fact
  statuses/provenance.
- Adopt Mom Test and JTBD switch-interview practices: reconstruct recent real
  behaviour, alternatives, barriers and decision evidence; obtain recording
  consent and minimise personal data. Suggested interview/CRM sample sizes are
  exploratory only, not statistical guarantees.
- Voronezh-specific segments and market claims remain hypotheses until verified.
  Market figures, mortgage rules, segment shares, traffic, finish preferences and
  liquidity claims require dated, geographically relevant sources before use.
- No automatic anti-ICP exclusion: low readiness, distant timing or an unmet
  budget should inform a suitable next step/nurture path, not an unsupported
  judgment about the person's value.
- The OpenAI copywriter prompt now explicitly uses the full Buyer Brief to shape
  the buyer argument and information order: situation/trigger, goal, financial
  path, decision progress, criteria, alternatives, reported language and observed
  actions. Manager inferences and hypotheses remain lower-confidence context and
  cannot be presented as buyer statements or property facts.
- Existing per-variant Strategy Map remains the inspection point: each variant
  must tie its buyer need to an explicit goal/requirement/preference/concern and
  its argument to allowed fact keys. Audience context alone is not accepted as a
  confirmed buyer need. No second strategy engine or storage model was added.
- Offline regressions verify the expanded Buyer Brief reaches the model request,
  prompt rules distinguish evidence classes, and ungrounded strategy needs are
  rejected. These checks verify prompt/data contracts, not actual live-model
  quality or whether a real model consistently changes useful copy. Live model
  acceptance remains deferred; no OpenAI API request or spend was made.

**Scope:** research-informed Buyer Brief and copywriting guidance only. The
current Content Studio MVP workflow, passport fact gates, copy acceptance,
manager approval and publication controls remain unchanged.

## Development operating method — complete scenarios over commit volume

The development process is optimized for the fastest reliable path to a usable product, not for the number of commits, pull requests, tests, or isolated code changes.

1. **Start from the roadmap and the user journey.** At the beginning of each work cycle, check the current roadmap, latest CI state, and the most important unfinished canonical user scenario. Do not invent parallel workstreams while a core journey remains incomplete.
2. **Choose one end-to-end scenario as the unit of progress.** Prefer completing a full journey (UI → API → domain rules → persistence/version lineage → export/review) over polishing isolated components. Define what “done” means from the operator's perspective before changing code.
3. **Trace data and state before patching symptoms.** Follow the exact passport, lot, construction stage, content version, structured facts, review decision, and export payload across the whole journey. Fix the root cause and adjacent gaps within that same scenario; do not create duplicate generators, critics, workflows, or scoring layers.
4. **Batch cohesive work into one logical delivery.** Related implementation, focused regression coverage, and documentation belong to the same delivery unit. Avoid separate commits for trivial fragments; keep changes reviewable and commit directly to `main` under the repository's existing workflow.
5. **Use risk-based verification.** Prioritize protections against wrong-object/version data, invented or inapplicable facts, lost structured characteristics, stale state, bypassed manager approval, and exporting unreviewed text. Add tests only for meaningful behavior or a demonstrated defect. Do not run tests for volume or appearance.
6. **Keep CI as a quality gate, not the product goal.** Run the existing relevant CI after a coherent change set. Diagnose failures to their actual failing tests/steps, fix regressions before declaring completion, and never describe queued/in-progress/failed CI as passing. Avoid rerunning unchanged suites without a reason.
7. **Measure progress by scenario completion.** A feature is complete only when the intended user journey is implemented across its relevant layers, protected by proportionate checks, and accurately documented with evidence status. A button, endpoint, passing isolated test, or commit alone is not completion.
8. **Separate immediate work from blocked acceptance.** Implement everything possible in the repository now. Put browser, hosted runtime, PostgreSQL/live account, real OpenAI quality, and business-impact acceptance into a concise deferred list when those require unavailable infrastructure or approval. Such blockers must not stop unrelated repository work or become owner-side setup requests.
9. **Protect focus.** Do not expand CRM, analytics/ROMI, publishing automation, hosting, or other secondary scope until the canonical Content Studio journey is coherent, unless the roadmap or owner explicitly reprioritizes it.

**Default work cycle:** roadmap/CI review → select one high-value unfinished scenario → trace its complete data/state path → implement the cohesive fix → add only necessary regression coverage → run and inspect CI → update roadmap/evidence → move to the next scenario.

**Progress metric:** number and importance of canonical operator journeys completed and verified, with runtime limitations stated honestly. Commit/PR/test counts are not success metrics.

## Current product scope

**Build now:** Content Studio / AI Copywriter for new-build listings: property passport, evidence and fact applicability, selected apartment, Buyer Brief/JTBD, copy strategy, headline and description generation, Copy Critic, New Build Acceptance, editing/re-review, version history, operator decision UX, and clean copy/export output.

**Defer:** PostgreSQL-backed persistence acceptance, browser acceptance in a hosted runtime, live OpenAI quality, real listing acceptance, Avito/CRM integrations, publishing, analytics/ROMI, budget optimization, autonomous execution, and measured business impact. These are not abandoned; they are not prerequisites for repository-first progress.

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

## P1.3 — New-build listing generation acceptance

**Status: SYNTHETIC OFFLINE REGRESSION CI-VERIFIED; live OpenAI generation and operator acceptance NOT VERIFIED.** The deterministic ЖК «Метрополь» fixture exercises the existing `createReviewedVariants` application pipeline with a fake copywriter model and checks three editorial angles, trusted fact keys and claim provenance. Specification and limitations: `docs/NEWBUILD_SYNTHETIC_ACCEPTANCE.md`. This deterministic regression passed GitHub Actions CI run `50303845542` (repository sanity, TypeScript typecheck and tests) on 2026-12-18. This is not evidence of live model quality, OCR accuracy, Avito ranking, conversion lift or real agency acceptance. Continue with rights-cleared real material when available; do not reopen Render/local-browser setup as a prerequisite.


## P1.3.1 — Manager edit and re-review loop

**Status: IMPLEMENTED IN THE PASSPORT-BACKED UI; current CI run pending; browser/PostgreSQL runtime acceptance deferred.**

- Editing a generated variant still creates a new immutable draft version and re-runs the existing Content Critic / New Build Acceptance pipeline against the same passport-backed facts; the source version remains in history.
- After a successful re-review, the manager screen now replaces the displayed New Build Acceptance report with the new response instead of leaving the original score and checks visible.
- The latest critic issues and hard blockers are shown in a separate expandable result, and the UI explicitly distinguishes automated checks from the manager's approval decision.
- Focused regression coverage protects the refresh behavior and the preserved-version/manager-approval wording.
- This is not proof of browser behavior or PostgreSQL persistence in a live runtime. Those acceptance checks remain deferred under the repository-first operating rule.

## P1.4 — Universal real-estate copywriting skill quality pass

**Status: SKILL REFACTORED; CI VERIFIED for the skill and CTA/lead-magnet documentation commits; operator acceptance with representative live listings remains open.**

- Refactored `skills/avito-real-estate-copywriting/SKILL.md` into five phases instead of a 15-step linear workflow.
- Added QUICK, FULL and DIAGNOSE modes; ordinary rewrite requests default to concise output.
- Split universal checks from market-specific rules: NEW_BUILD uses the specialized new-build gate; RESALE, RENTAL and HOUSE_LAND_COMMERCIAL use their own relevant fields. A missing new-build lead magnet no longer blocks rental/resale copy.
- Standardized the universal editorial score to 10 binary checks (YES/NO) across five named dimensions. The stricter new-build publication gate remains separately defined in `AVITO_COPYWRITING_SPEC.md`; no 0–2-per-criterion conversion.
- Added definitions for Buyer Brief, JTBD, claim ledger, completeness gate, first screen and Description Intelligence; added safe fallback behavior when reference files are missing.
- Added an illustrative short example, tone guidance and flexible length policy.
- Clarified that mutable Avito rules require a dated official source check; stale or third-party claims are not treated as current hard blockers.

**Still required:** run CI on the current main commit, compare the skill against the canonical new-build spec and market-specific workflows, then conduct operator review with real examples. The sample in the skill is illustrative, not evidence of generation quality or conversion lift.


## P1.4.2 — Presentation-first CTA for new-build listings

**Status: DEFAULT CTA DIRECTION APPROVED; presentation generation explicitly OUT OF SCOPE for Avito; all four related GitHub Actions CI runs passed on 2026-12-18.**

- The preferred new-build CTA is a request for the approved presentation of the ЖК and exact apartment through Avito chat, rather than a generic “ask us for details”.
- The presentation, if it already exists, should help the buyer inspect the offer from available visual angles and understand the apartment/project: dimensioned floor plan, approved photographs/renders, available video, lot characteristics, finish specification and verified purchase terms.
- The wording must list only actual, current, rights-cleared assets. “See it from different angles” / “full visual overview” is permitted only when sufficient photographs, renders or video are actually included; distinguish project renders from photographs of completed construction.
- CTA shape: one action, one channel, one exact deliverable and one confirmed delivery SLA. Example pattern: “Напишите в чат «Презентация» — отправим [confirmed contents] в течение [confirmed SLA]”.
- This extends the existing `lead-magnet-workflow.md` and `presentation-template.md`; no parallel lead-magnet system is created. Avito only checks and offers an existing external presentation. It does not create, edit, render or export presentations.
- For the «Метрополь» test lot, the actual presentation file, included media, approval, responsible manager and delivery SLA are not yet verified. Do not claim that this lot already has such a package.

**Next:** request/assemble the exact-lot presentation asset record, verify its contents and then use the presentation-first CTA in the next regenerated listing.

- **Explicit exclusion:** a presentation generator (slide authoring, visual engine, PDF assembly/export, template editor and presentation production workflow) is a separate large product for a separate environment. It must not be added as an Avito milestone or dependency. If the user later starts that product, it requires its own project, architecture, prior-art review and roadmap.

## P1.4.1 — Operator review regression: ЖК «Метрополь», one-bedroom LOT

**Status: MANUAL REVIEW RECORDED; listing NOT_READY; manager evidence collection remains open.**

- Recorded the operator's 5/10 review of the first real-source draft in `docs/NEWBUILD_METROPOL_OPERATOR_REVIEW.md`.
- Captured the stricter new-build acceptance estimate (~4/10), the proposed fact-first opening, and the unresolved issues: delivery/stage, exact-lot finish, floor plan, payment terms, location evidence, lead magnet, second-floor/commercial adjacency and lot-number reconciliation.
- Tightened the parent copywriting skill: missing facts stay out of public copy; no “уточнить/данные уточняются” placeholders; CTA must be one action in one channel with a real deliverable; “поможем уточнить” is not a lead magnet.
- This is a human review record and a documentation/skill update, not proof of live Content Studio acceptance or runtime gate coverage.

**Next acceptance path:** collect the manager evidence checklist for this exact lot; reconcile source identity and dynamic price; then regenerate one listing for a selected buyer scenario and score it against both the 10-check editorial rubric and the separate new-build publication gate. Do not claim READY_FOR_COPY or publication readiness before hard blockers are resolved.

## P1.5 — New-build listing skill alignment with passport contract

**Status: SKILL REFACTORED; CI and operator acceptance not yet verified.**

- Reworked `skills/avito-realty-listing/SKILL.md` to contain only NEW_BUILD-specific rules; universal copywriting, tone, modes and editorial checks remain in the parent skill.
- Added an explicit passport-to-claim-ledger mapping for all seven canonical fact statuses: VERIFIED, OPERATOR_CONFIRMED, CANDIDATE, CONFLICTED, STALE, REJECTED and UNKNOWN. Provenance, scope, source, evidence locator, checkedAt and reviewer attestation are retained.
- Corrected the canonical document reference to `docs/NEWBUILD_CONTENT_AND_GALLERY.md` and routed the parent skill through the same file.
- Split publication contracts for LOT, COMPLEX_CARD and MULTI_LOT_SERIES; series copy is per-lot with a shared project-level section and a per-lot differentiation matrix.
- Replaced the overloaded first-200-character requirement with the strongest evidenced benefit plus 2–3 relevant parameters; added explicit Avito category confirmation for ambiguous layouts.
- Documented the current field-specific freshness policy (`maxAgeDays`: 1 day for price/availability/financial terms, 30 days for routes, 365 days for several stable fields). The current implementation is code-configured, not operator-configurable; a separate `checkedAt` field is not yet in the passport schema. The skill now states this limitation instead of claiming configurability. Add operator-managed thresholds and explicit `checkedAt` as a follow-up domain/UI task.
- Clarified critical-field blockers for each publication scope and separated the specialized NEW_BUILD gate from the parent's universal editorial assessment.
- Added a first-screen example and safe fallback behavior for unavailable references.

**Still required:** validate field-key mappings against actual passport fact keys and the new-build intake adapter; run CI on the latest main commit; compare the specialized acceptance gate with the parent rubric and canonical specification; conduct operator review.


## P1.10 — Unified property data contract and passport skill alignment

**Status: SHARED CONTRACT AND FOUR SKILL UPDATES COMMITTED; first-screen acceptance code and regression test updated; CI VERIFIED for the code change (run `50327711225`: repository sanity, typecheck, 981 tests passed, 0 failed). Latest documentation-only commits follow that run and have no separate CI status reported.**

- Added `docs/PROPERTY_DATA_CONTRACT.md` as the single semantic source for passport statuses, claim dispositions, source authority, provisional evidence classes A–E, extraction confidence, scope, freshness, READY_FOR_COPY, conflict priority, media rights and cross-skill hand-offs.
- Reworked `skills/avito-property-passport/SKILL.md`: platform-independent passport boundary; public-source discovery and cross-check workflow including applicable ЕИСЖС / наш.дом.рф checks; anomaly/fake-signal review; privacy controls; structured batch output and single-lot refresh; explicit media hand-off.
- Aligned `avito-real-estate-copywriting`, `avito-realty-listing` and `avito-newbuild-gallery` with the shared contract; removed the duplicate passport-status mapping from the new-build listing skill.
- Replaced the overloaded new-build first-screen rule (ЖК + room count + area + floor + 3 facts) with ЖК + at least two concise parameters selected from room format/area/floor; the strongest segment proof is checked separately. Updated the TypeScript acceptance checker, regression test and canonical copywriting spec together.
- Explicitly documented current limitations: PDF/OCR and XLSX extraction are not implemented; RTF is planned after DOCX; the domain model has no general `appliesTo` relation or `checkedAt`; evidence class A–E semantics are provisional; operator-configurable freshness is not implemented.
- The current model is still new-build oriented (COMPLEX/BUILDING/LOT). Resale/rental/house/land publication profiles and channel-specific Avito category fields require separate domain/profile work.
- `READY_FOR_COPY` is defined per publication target and does not mean READY_FOR_PUBLISH. Conflicts take top-level priority over missing data; reviewer SLA is not invented where no owner/due date is assigned.
- Centralized the new-build mandatory-field inventory in the shared contract; `lot-data-and-blocks.md` is now a data inventory, and the specialized acceptance spec references the shared profile instead of duplicating its list. Identified a remaining runtime gap: specific-lot availability is freshness-controlled in the passport policy but is not independently required by the current new-build copy checker; manual verification remains required until code is extended.

**Still required:** code review of the proposed semantics; formalize evidence-class definitions in schema/domain if approved; add explicit applicability and checkedAt support; add publication profiles and channel-specific category metadata; implement RTF, PDF/OCR and XLSX extraction in prior-art-reviewed slices; add privacy/redaction tests; run CI and conduct operator review with representative source-backed ЖК, lot and media fixtures.


## Temporary Content Studio acceptance access

**Status: DEFERRED — Render hosting is not an active workstream.** The temporary Render attempt exposed a port-binding configuration issue after a successful build. The owner explicitly chose to stop spending time on this hosting path. Do not trigger more deploys, change secrets, or troubleshoot Render unless the owner explicitly reopens this task. The temporary service may remain untouched; do not delete it or the earlier service as part of this deferral. No live operator acceptance has been claimed. Revisit P1.2 UI/model acceptance later through a simpler route that does not require the owner to manage hosting, credentials, or local development.

## Current development priority — Content Studio MVP 1.0

**This section overrides the older agency-economics priority list below the legacy Phase 0–6 architecture.** The current product being built in this repository is the Avito Content Studio / AI Copywriter, not the analytics/ROMI platform. Avito/CRM integrations, financial reconciliation, budget optimization and autonomous actions are not MVP priorities.

### Product outcome

A real-estate sales manager can prepare and produce a high-quality, fact-grounded new-build Avito listing in one coherent workflow, without switching between competing forms or manually reconstructing the property's facts.

### MVP 1.0 — required operator journey

1. **Open or create one ЖК/property passport.** Ingest the available DOCX/source material or enter facts manually.
2. **Review facts and evidence.** Confirm source, value, scope (complex/building/exact lot), freshness and applicability. Unconfirmed facts remain unavailable to copy generation.
3. **Choose the exact apartment and construction stage.** The selected lot is the only source of lot-specific facts.
4. **Complete Buyer Brief/JTBD.** Capture buyer goal, hard requirements, preferences and concerns without turning buyer assumptions into property claims.
5. **Generate grounded copy through the existing AI COPYWRITER.** The system may create internal alternatives and use the existing fact/provenance pipeline, Copy Critic and New Build Acceptance. Do not make the manager compare variants or decide which marketing treatment should win.
6. **Edit and re-review.** Every edit is a new immutable content version; the same passport snapshot, lot and stage are retained; all existing editorial checks run again.
7. **Review the recommended working draft and its facts.** The manager confirms factual correctness and makes the required decision on the exact content version; approval is never inherited by its successor. Editorial readiness is not a conversion winner.
8. **Export a clean Avito-ready package:** title, description and structured characteristics, with a clear status. Copy/export is not publication; actual Avito placement remains manual and requires the manager's approval.

### MVP completion gates

- One obvious passport-first NEW_BUILD route; the generic draft form is not presented as an equal alternative for new-builds.
- A deterministic synthetic fixture can traverse the complete workflow, including persistence/history, three variants, edit/re-review, manager decision and export. Use existing stores, tables, domain services and CI PostgreSQL; do not add infrastructure or duplicate models without a demonstrated need.
- Critical safety rules remain fail-closed: no unsupported/inapplicable facts, no stale passport export, no export of unsaved edits, no approval of a version that has not passed the required checks.
- UI states and operator actions are understandable as one journey; prioritize reducing navigation, repeated data entry, comparison burden and confusing status labels over adding more safeguards for already-covered edge cases.
- The manager is not the A/B-test operator: no experiment setup, variant assignment, metric entry, statistical interpretation or winner selection in the primary workflow. The system owns experimentation and learning; the manager handles object facts and the required approval of the exact draft.
- Keep optional operational tasks collapsed by default: manual passport-ID lookup is secondary to the recent-passport picker, and lead-magnet attachment is opened only when a ready, rights-cleared asset is available.
- Until trustworthy performance evidence exists, any system-selected draft is only an editorially safe recommendation, never described as a proven conversion winner.
- CI passes for the coherent delivery. CI is supporting evidence, not the product outcome.

### What is explicitly not required for this MVP

- Render, paid/trial hosting, a public production server or owner-side local setup.
- Live OpenAI calls or API spend without explicit permission.
- Avito/CRM account integrations, automatic publication, analytics/ROMI, budget optimization or autonomous execution.
- Real-world conversion claims. Synthetic fixtures validate workflow behavior, not copy quality in the market.

### Immediate next priority

Stop expanding isolated race-condition and status-hardening work unless a concrete defect blocks the MVP journey or risks wrong-object data, unsupported claims, lost versions, unauthorized approval or unsafe export. First reconcile the current UI and existing CI coverage against the eight-step operator journey above. Then implement the single largest remaining user-facing gap as one cohesive slice. Do not add a new subsystem merely because it is technically possible.

### Deferred acceptance, not a development blocker

Real browser/operator acceptance and live model-quality evaluation remain unverified under the current no-hosting/no-live-API constraints. Keep these visible as deferred evidence gates, but do not use them to justify unrelated infrastructure work or ask the owner to prepare an environment.

## New active workstream — Content Intelligence before live integrations

**Owner direction (2026-11-09): do not connect Avito or CRM yet.** The accounts/data are not available for live integration. Do not start those integrations until the owner explicitly opens that phase and provides access/data.

Current workstream:
1. **Description Intelligence Core.** Implement property fact validation/provenance, buyer-intent analysis, semantic clusters, description linting, hook/CTA checks, optional lead-magnet validation, "Пиши, сокращай" editorial checks and fact/compliance checks.
2. **Competitor description research.** Compare comparable public listings for structure, wording, semantic patterns, hooks, CTAs and lead-magnet offers. Record only observable facts and sample sizes. Frequency is not effectiveness; do not invent competitor views, contacts, conversion or spend.
3. **Description variants and operator review.** Generate editable, fact-grounded alternatives with clear explanations and unresolved questions. No automatic publication.
4. **Offline evaluation.** Use manual verified facts and synthetic fixtures clearly marked as synthetic. Expert scores and offline tests are not evidence of Avito ranking or conversion lift.
5. **Later, after explicit authorization:** connect official Avito data and CRM outcomes, then measure impressions-to-views, views-to-contacts, qualified leads, viewings, deals and margin using validated windows and provenance.

`Description Intelligence Core` first implementation slice is now in code: semantic coverage by cluster, buyer-segment evidence and explainable argument hypotheses, copy quality lint, hook/CTA checks, optional lead-magnet promise validation, numeric fact matching and Content Studio display.

**P1.2 — Buyer Psychology & Evidence Brief: IMPLEMENTATION CI-VERIFIED; PostgreSQL persistence and HTTP review-cycle API CI-VERIFIED; live model/operator acceptance DEFERRED.**
**Acceptance status update (2026-12-19):** The owner stopped the temporary Render acceptance attempt because hosting/debugging overhead became disproportionate. Render is not a dependency for CI acceptance; do not trigger deployments or resume hosting troubleshooting. Live model generation, full browser/UI review and operator acceptance remain NOT VERIFIED.

**Content Studio PostgreSQL persistence slice — CI VERIFIED on main.** PR #240 was merged as `397fbb7452329f0c8174a9e48d2f44e639e9d8c3`. GitHub Actions run `50386436742` (run #4180, push to `main`) completed successfully: repository sanity, TypeScript typecheck and full test suite, including a real PostgreSQL 18 round-trip against the disposable CI database. The test verifies save/read/list of the synthetic object and three variants, preservation of claim provenance and REVIEW compliance state, selection persistence, and edited-version persistence while retaining the original version. The round-trip exposed and fixed PostgreSQL numeric mapping: `area_m2` is normalized to a JavaScript number at the storage boundary. This verifies persistence behavior against CI PostgreSQL, not live model quality, browser UX, agency data or publication readiness. Existing Content Studio stores and schema were reused; no new persistence entity or Render dependency was introduced.

**Content Studio HTTP review-cycle slice — CI VERIFIED on main.** PR #242 was merged as `63ab34ea3512211c9e965f45c7d5d1a4cf5908a1`. PR CI run `50387218938` and main CI run `50387444231` (run #4184, push to `main`) completed successfully. The existing PostgreSQL 18 integration test now starts the real Content Studio HTTP server against the disposable CI database and verifies object listing/detail, version history retrieval, manual edit via HTTP creating a new `REVIEW` version, preservation of earlier versions, and selected-version persistence. The browser UI now refreshes canonical version history after edits and preserves the selected object while refreshing the object list. This validates server routes and persistence integration with synthetic fixtures; it does not claim a full browser-driven UI test or validate live model output. No new schema, storage entity, Render deployment or external account access was introduced.

**Synthetic Buyer Brief comparison — CI VERIFIED on main (2026-12-19).** PR #248 verifies that two materially different Buyer Briefs traverse the existing passport-to-copywriter application path with identical approved property facts and without promoting unsupported buyer needs into property claims. PR #252 extends this deterministic offline fixture to assert different editorial framing for the two scenarios while preserving the same fact set, claim ledger and compliance boundaries. The `CopywriterModel` is mocked: this proves application-path handling and deterministic scenario differentiation, not that a live LLM will reliably produce equally useful differences. Live OpenAI acceptance remains deferred by owner; no API requests or spend are authorized.

**Remaining P1.2 acceptance:** complete a full browser UX review and operator review on a source-backed agency object when an appropriate low-friction review route and source material are available. Human approval remains mandatory before any real publication.
 The optional brief flows from editable Content Studio fields into the copywriter prompt and an evidence review. The resolver preserves hard requirements, preferences and concerns as separate classes; maps supported topics to candidate fact keys; and returns evidence keys, gaps, practical questions and neutral follow-ups. Ambiguous or untrusted facts are not treated as evidence. Operator-stated priorities are applied to BuyerFit verification questions: hard requirements are CRITICAL, concerns HIGH, preferences NORMAL; explicit Buyer Brief items are surfaced ahead of generic segment defaults, while missing evidence remains a question rather than a claim. The copywriter instructions preserve this priority order and the three classes. Regression coverage includes all four default segments, a custom audience, trusted/untrusted evidence, and an investor segment whose explicit lift requirement and repair concern override generic defaults. GitHub Actions run `50281634538` for commit `73d526891b9a04e3861e47ef723ad7155423ccd2` passed repository-sanity, typecheck and the full test suite. This verifies code behavior against tests, not live model quality or agency acceptance. Remaining acceptance: inspect the complete Content Studio review/edit cycle and compare genuinely generated buyer-specific variants for materially different Buyer Briefs on the same property; then complete acceptance on a real agency object. No persistence migration is planned. No demographic or psychological stereotypes, inferred sensitive traits, invented objections, conversion weights, CTR/ranking claims, or Avito/CRM integration.

**P1.3 — New-build listing & gallery composition: ACTIVE (2026-12-18); P1.2 live acceptance is deferred and does not block this independent workstream.** The owner-supplied skills are integrated into the architecture. Scope is NEW_BUILD only; resale and rental generation remain unchanged. Implemented on `main`: explicit LOT / COMPLEX_CARD / MULTI_LOT_SERIES intake; construction-stage selection; separate lot and complex facts; media source/rights/date/scope metadata; visualization labels; missing-media requests; stage/scope-aware ordering; up to three evidence-supported cover concepts; and a per-lot fact/media matrix. Content Studio now exposes the new-build passport, photo upload/analysis and gallery review. Photo metadata is entered per upload batch; images are analysed in-session and are not persisted as an asset archive. The server computes SHA-256 from uploaded bytes and reuses the existing Photo Intelligence `exactPhotoHash` / `findExactDuplicates` helpers to detect byte-identical uploads across batches in the open session; duplicates are identified in the upload review and excluded from the gallery. New-build intake now blocks duplicate lot/media IDs, repeated fact keys within a lot or complex, and blank or non-finite fact values to prevent ambiguous fact and media mapping. CI run `50300798108` passed repository sanity, typecheck and all 862 tests for commit `29c67014dd36fe2b1eb5fed9ca07aed891144cac`. For a multi-lot series, the operator selects one lot for text generation; only that lot's verified JSON facts are passed to the copywriter. Complex-card generation excludes lot-specific numeric facts. The existing photo analyzer is adapted to the gallery planner; no parallel scoring model was added. CI run `50296533327` passed the first UI slice. A new claim-to-media preflight is now implemented on `main`: each generated fact claim is resolved back to a scoped passport fact, mapped to an expected media kind, checked against lot/complex scope, rights and existing vision assessment; model scene versus operator-declared media kind mismatches are flagged. The output is explicitly advisory and never treats an image as proof of a numeric/legal/project fact. The vision analyzer now returns up to 20 clearly legible text snippets; numeric tokens are compared only with verified facts in the corresponding lot/complex scope, and unmatched numbers or promotional-overlay flags are surfaced for review. CI run `50298495230` passed repository sanity, TypeScript typecheck and all 845 tests for commit `9fa438672bf0275c2826f6781fddda43f4ee8a1f`. This is model-assisted text extraction, not guaranteed OCR. A series fact-differentiation preflight is also implemented: it checks whether the selected lot's verified distinguishing facts appear in its claims and flags claims that match another lot's verified values. CI run `50299055771` passed repository sanity, typecheck and all 851 tests for commit `d13976a3cf63e321b6b04094a239df1c644e2a43`. Cross-description text review is now implemented: Content Studio retains generated drafts in the open page session and compares different lots using normalized three-word phrase overlap; prior-session drafts can be supplied as JSON. High overlap is an editorial warning only, not a semantic-duplicate verdict or automatic block. CI run `50299964430` passed repository sanity, typecheck and all 856 tests for commit `29c3122a95951b228b17a33000b1c75f718d183c`. A boundary bug was fixed: the comparison now retains up to 50 prior drafts plus all three newly generated variants (53 total), rather than truncating the new variants. Regression CI run `50301992383` passed repository sanity, typecheck and all 863 tests for commit `730ff27023d76f3177d933ab7d43ec2fe1e5b1fb`. Prior-art review found existing TypeScript word-shingling and MinHash implementations; the current bounded pairwise comparison is intentionally retained because at most 53 drafts means only 1,378 possible pairs and no LSH dependency is justified. A media-adapter edge case was fixed: a successful extraction returning an empty array is preserved as `NO_TEXT_DETECTED`, while a missing extraction remains `NOT_ANALYZED`. CI run `50302619834` passed repository sanity, typecheck and all 864 tests for commit `238d531bb6285aa3e3d91a614fdebd49444e2710`. A repeatable real-material evaluation protocol is now documented in `docs/NEWBUILD_REAL_MATERIAL_EVALUATION.md`: it defines anonymization/rights requirements, image and cross-lot text-pair sampling, human labels, precision/recall measures, provisional gates, held-out calibration and operator acceptance. No agency benchmark data has been supplied in this workstream, so these checks remain NOT_TESTED; the protocol does not imply measured quality. Remaining: run the protocol on rights-cleared, anonymized agency materials; decide whether dedicated OCR is justified from measured failures; validate phrase-overlap thresholds; complete operator acceptance. Do not wire imported Python scripts directly into the Node service. No Avito/CRM integration, publication or mutation. Imported photo limits and moderation notes are not authoritative; verify before hard enforcement. Acceptance criteria are in `docs/NEWBUILD_CONTENT_AND_GALLERY.md`.

**P1.1 — explainable quality rubric: COMPLETE (2026-12-18).** The implementation is on `main`; GitHub Actions run `50276477739` passed repository sanity, typecheck and the full test suite. Acceptance coverage includes the synthetic Metropol-style draft, generic/weak copy, missing evidence, unsupported claims, contradictions, semantic stuffing and unavailable promised assets. The seven-dimension rubric is an offline editorial diagnostic, not evidence of Avito ranking or conversion lift. The former fixed-penalty 0–100 score has been removed. The report now returns seven independent dimensions (factual support, buyer relevance, hook specificity, argument chain, semantic coverage, readability and CTA), each with status, explanation, recommendation and evidence keys. Missing evidence is represented as `NOT_ENOUGH_DATA`; critical fact conflicts remain blocking; semantic stuffing is reviewed even when a phrase is individually grounded. Content Studio renders the seven dimensions instead of a numeric score. Synthetic regression cases cover a clean Metropol-style draft, weak/generic copy, missing facts, contradictions, unsupported descriptors, semantic stuffing and unavailable promised assets. This remains an offline editorial diagnostic, not evidence of Avito ranking or conversion lift. The active workstream below takes priority over the older data-to-margin integration backlog until the owner explicitly opens Avito/CRM integration.

Editorial requirements are specified in `docs/DESCRIPTION_INTELLIGENCE.md`. Hook and one CTA are required design checks in a standard description. A lead magnet is optional and may only be offered when the actual asset is ready and deliverable. Apply the principles of "Пиши, сокращай": clarity, concrete facts, useful information first, no filler or misleading hype. Hashtags are not used by default. Semantic keywords must be relevant, natural and true for the property.

## New-build listing and gallery specialization

**Status: first end-to-end NEW_BUILD UI slice and claim-to-media preflight implemented; CI run `50298053933` passed repository sanity, typecheck and all 835 tests; live operator acceptance remains open.** The two user-supplied skills from branch `geelylearning-droid-patch-2` were reviewed and normalized into the existing architecture rather than merged blindly. The new-build listing guidance is routed through the existing real-estate copywriter and Buyer Brief. The editorial prompt now includes a separate concise rewrite pass; average sentence length around 15 words and a 25-word sentence ceiling are soft readability heuristics, surfaced as REVIEW rather than publication blockers. Existing seven-dimension Description Intelligence remains the single quality rubric.

The new-build-only gallery standard is documented in `docs/NEWBUILD_CONTENT_AND_GALLERY.md` and `skills/avito-newbuild-gallery/SKILL.md`. It distinguishes a specific unit, a general ЖК card and a multi-unit series; separates unit facts from project facts; requires media provenance, rights, date, scope and visualization labels; and defines stage-aware gallery ordering, cover concepts, missing-asset requests and per-unit uniqueness checks. It does not apply to resale or rental.

**Next:** validate image-text extraction and phrase-overlap review on representative agency materials, tune thresholds only from observed false-positive/false-negative cases, then complete operator acceptance using a representative new-build passport and rights-cleared media. The current gallery plan is advisory, session-only and human-reviewed; it does not generate synthetic cover images or persist uploaded image files. P1.2 live acceptance remains deferred and is not a dependency for this isolated NEW_BUILD workstream. Do not copy source Python scripts as runtime dependencies; production checks remain in TypeScript. No Avito/CRM publication or mutation is included. Ranking/CTR claims and technical moderation rules remain unverified until checked against current primary Avito sources.

### P1.3 — New-build listing copy quality and publication gate

**Status: implementation and CI verified; representative operator acceptance on a real source-backed passport remains open.**

The new-build copy workflow now has a goal-first brief, diagnosis-before-rewrite mode, a single canonical five-criterion / ten-check scorecard (hook, buyer pain, JTBD, lead magnet, compliance), a 9/10 threshold, no-zero-criterion rule and hard blockers. The seven-dimension Description Intelligence rubric remains the editorial diagnostic; it is not duplicated.

Implemented guidance:
- mandatory intake for ЖК/developer, city/district, Avito room format, area/floor/floors, current price, delivery, transaction structure, finish scope and named walking routes;
- segment pain-to-proof tables and five hook patterns;
- three lead magnets (presentation, payment calculation, video viewing) with asset readiness and SLA requirements;
- presentation content checklist and a shared text/gallery first-screen contract;
- public-copy separation from manager/legal notes, plus the “what is included / excluded” block;
- TypeScript acceptance checks and regression tests for phone solicitation, service notes, missing fields, distances, generic headings, CTA count, first-screen evidence, asset readiness and numeric fact integrity.

Do not create a parallel Python checker: repository inspection found no maintained `check_text.py` / `test_check_text.py`; the production checker is TypeScript and runs in CI. The incomplete Metropol reference case must return NEEDS_DATA and list manager questions. The complete synthetic case is only a fixture, not evidence that the actual property passport, presentation file or service SLA exists.

**CI verification:** run `50310568479` completed successfully: repository sanity, typecheck and all 874 tests passed. The incomplete Metropol reference case remains blocked in regression coverage. **Exit criteria still open:** a complete source-backed passport and real lead-magnet asset must pass the gate; an operator must review and approve the generated listing. A synthetic score of 9/10 does not mean the real listing is publishable.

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


## P1.4–P2.0 — Property Passport & Developer Data Collector

**Status: P1.4 COMPLETE; P1.5 CONTRACT COMPLETE AND CI-VERIFIED; P1.6 FIRST HTML EXTRACTION SLICE CI-VERIFIED.** The code-level reuse audit is recorded in `docs/audits/PROPERTY_COLLECTOR_PRIOR_ART_AUDIT.md`. Selected MIT extraction and realtor-workflow patterns are adapted; no whole third-party application or incompatible skill pack is imported. No live developer-site integration is claimed.

This workstream builds on the existing `NewBuildIntake`, `SOURCE_POLICY`, `PROPERTY_INVENTORY_SOURCE_CONTRACT`, Description Intelligence and NewBuild copy/gallery pipeline. It does not create a second source-of-truth store or duplicate current content acceptance rules.

1. **P1.4 — Prior-art/current-code audit: COMPLETE.** Code-reviewed PropertyWebScraper extraction, mapping, strategy, URL validation, portal registry, sanitizer, fixtures and tests; reviewed realtor skill packs and Avito MCP. Reuse decisions and licensing constraints: `docs/audits/PROPERTY_COLLECTOR_PRIOR_ART_AUDIT.md`. Skill.sh catalogue coverage remains unverified.
2. **P1.5 — Passport/evidence contract: COMPLETE.** Added `src/domain/property-passport.ts` with Complex / Building / Lot, Source / Artifact / Evidence / FactObservation / MediaAsset and typed immutable PassportVersion snapshots. Added `schemas/property-passport.schema.json` as the formal versioned JSON Schema. Unknown facts may omit/null their normalized value and are never exported as factual claims. Operator-uploaded documents can use opaque `artifact:<id>` storage references; public URL and internal reference are mutually exclusive, and internal references are limited to operator sources. `src/domain/passport-fact-policy.ts` applies field-specific authority and freshness policies for volatile price/availability/financing, handover dates, apartment characteristics, location and project features; conflicting confirmed values block validation. `src/integrations/property-collector/passport-newbuild-intake-adapter.ts` maps facts and media into existing NewBuild Intake, preserving separate Complex / Building / Lot scopes. Building facts and media remain tied to a building and are visible to claim/media checks only for the selected lot's building. Regression tests cover unknown values, internal uploads, source authority, freshness, conflicts, version snapshots, schema contract and building-scope isolation. CI run `50317904921` passed repository sanity, TypeScript and all 918 tests (0 failures) on 2026-12-18. The domain contract is versioned and validated independently; storage is implemented as a separate append-only adapter in P1.6, with no silent schema changes at application startup.
3. **P1.6 — MINIMAL DEVELOPER-SITE COLLECTION PIPELINE IMPLEMENTED; CI-VERIFIED ON SYNTHETIC FIXTURES.** `structured-page-extractor.ts` parses JSON-LD, Open Graph, meta and title with source locators/diagnostics; `passport-candidate-adapter.ts` maps supported fields to passport keys by explicit Complex / Building / Lot scope. `safe-http-fetcher.ts` accepts only credential-free public HTTP(S), rejects local/private/reserved targets, pins validated public DNS addresses, revalidates redirects and enforces timeout, HTML content-type, compression and response-size limits. `host-rate-limiter.ts` adds per-host request spacing and concurrency caps. `page-discovery.ts` ranks bounded same-origin HTML/document links. `collect-developer-site.ts` orchestrates seed fetch → page discovery → bounded HTML fetch → extraction, but only for a registered, ALLOWED source with OFFICIAL_DEVELOPER authority and matching origin; caller explicitly assigns every page to a passport subject/scope. It returns exact fetched HTML bytes, artifact metadata (URL, SHA-256, size, capture time), field-level evidence locators and CANDIDATE facts; fetches and redirects are constrained to the registered source origin. `merge-collection-into-passport.ts` appends results only when source registration and record IDs are valid. `ingestDeveloperSiteIntoPassport` now ties together source validation → bounded collection → passport merge → immutable DRAFT version → persistence port. `migrations/0055_property_passport_storage.sql` adds append-only version and raw HTML artifact tables; `PostgresPropertyPassportStore` transactionally stores snapshots and original bytes, verifies hashes/size, requires prior HTML artifacts to remain durable and blocks APPROVED snapshots with unreviewed facts. The authenticated Content Studio endpoint `POST /api/property-passport/collect` exposes this workflow behind the existing Basic Auth gate and applies a 1-second per-host throttle. Passport creation can optionally register an official page for the specific ЖК. The collapsed workspace action collects a bounded same-origin HTML set and persists an immutable DRAFT. The seed page is assigned to the ЖК (including after redirects); discovered pages remain unassigned until the manager explicitly maps each page to this ЖК, one of its buildings, or one of its lots. The mapping-only pass fetches the seed for link discovery but does not re-add seed facts; it persists only selected pages and leaves unselected pages available for later mapping. Server-side validation rejects stale passport versions, off-origin URLs and subject IDs outside the current ЖК. All extracted values remain CANDIDATE. Focused tests cover seed-only scope and mapping-only persistence. CI run `50533212698` passed repository sanity, TypeScript and the full suite (1,182 passed, 1 skipped, 0 failed); security scan `50533212617` passed. Live PostgreSQL migration/application, browser acceptance and a real authorized developer-site crawl remain unverified.
4. **P1.7 — Editable documents/media.** DOCX extraction and explicit passport mapping are implemented and CI-verified. RTF remains deferred pending representative DOCX manager acceptance. A separate prior-art/security audit for PDF and XLSX is now recorded in `docs/audits/PDF_XLSX_EXTRACTION_PRIOR_ART_AUDIT.md`; no PDF/XLSX parser has been selected or installed. PDF text extraction is planned before OCR; scanned pages must be marked `OCR_REQUIRED` until a separate OCR decision is made. XLSX must preserve sheet/row/cell locators and keep formula text separate from cached/displayed values. Exit: sourced CANDIDATE facts with exact document/page/sheet/row/cell provenance; unknown rights cannot become publishable media.
5. **P1.8 — Passport builder/review.** Build Complex → Building → Lot graph; show missing/stale/conflicting facts; manager approve/correct/reject with audit history. Exit: mandatory gaps block READY.
6. **P1.9 — Content Studio integration.** Map approved passport versions into existing NewBuild Intake and reuse the current listing/gallery/9-of-10 acceptance pipeline. Exit: synthetic multi-lot regression and manager acceptance on one authorized real object.
7. **P2.0 — Refresh/scale.** Different refresh schedules for stable project facts and volatile prices/availability/offers; change detection, idempotent multi-lot jobs and approved feeds. Exit: repeatable, observable batch collection. Human approval remains required before publication.

**P1.6 follow-up status (2026-12-18):** the full collector, passport merge adapter, append-only PostgreSQL store and migration are present in `main`; GitHub Actions run `50322470473` passed repository sanity, typecheck and tests (956 tests, 0 failures). The run is fixture-only. The migration has not been applied to a live database and no real developer site has been crawled.

**P1.7 — DOCX extraction, passport mapping and authenticated binary persistence IMPLEMENTED; CI-VERIFIED. P1.7 remains in progress for operator UX and RTF.** Added exact pins `mammoth@1.13.1` (BSD-2-Clause) and `parse5@8.1.1` (MIT), with security review recorded in `docs/audits/EDITABLE_DOCUMENT_EXTRACTION_PRIOR_ART_AUDIT.md`. `docx-zip-guard.ts` preflights ZIP central-directory integrity, paths, encryption/ZIP64, compression methods, entry counts, per-entry and total uncompressed size, and compression ratios. Mammoth runs in a worker with memory and timeout limits, external file access and embedded style maps disabled, and image embedding suppressed. Its generated HTML is parsed as inert data; raw HTML is never rendered and only text, tables and HTTP(S) links are projected. `docx-document-extractor.ts` emits ordered headings, paragraphs, nested list items, tables and hyperlinks with stable table/row/cell locators. `docx-passport-candidate-adapter.ts` maps only explicit operator-selected locators, fact keys, scopes and subject IDs into field-level TABLE_CELL/TEXT_EXCERPT evidence and DOCUMENT_PARSE CANDIDATE facts; it does not infer semantics or verify values. `ingest-docx-into-passport.ts` validates the registered OPERATOR/OPERATOR_CONFIRMATION source, subject scope and explicit mappings, then creates a DRAFT version. `POST /api/property-passport/docx` accepts an authenticated, bounded Base64 DOCX upload (5 MiB max), returns extracted blocks and candidates, and persists the original bytes, SHA-256, safe filename and authenticated uploader in append-only `property_passport_upload_artifacts` within the same passport-version transaction. Tests cover generated real DOCX conversion, Russian text, Word tables, hyperlinks, nested lists, ZIP safety, explicit mappings, scope rejection, immutable upload storage and rollback. CI run `50326947405` passed repository sanity, TypeScript and all 976 tests (0 failures) on 2026-12-18. The fixture is generated in test code rather than stored as a binary file. Implemented in the existing Content Studio passport workspace: create a passport, upload DOCX, inspect extracted blocks, explicitly map blocks to fact keys/scopes/subjects, view CANDIDATE results and version history, and download the original artifact. Manager approve/correct/reject, applicability and recheck controls are now implemented in P1.12 and CI-verified; P1.12 remains open for operator acceptance with a representative manager-supplied DOCX and verification against the target database/migration 0055. A separate developer-source/page-assignment form and live authorized-source validation remain open. RTF stays deferred until the manager journey is accepted. PDF and XLSX implementation must follow the new prior-art audit, exact dependency pinning and hostile-file fixtures; neither is currently available in the collector.

## P1.11 — Explicit passport applicability, recheck evidence and live LOT availability gate

**Status: IMPLEMENTED IN CODE, DOCUMENTED AND CI-VERIFIED.** GitHub Actions run `50330883167` passed repository sanity, TypeScript and all 995 tests (0 failures) on 2026-12-18; verified commit `1d01666846725a342cb387b7a41ea1c26ada9ae9`.

- Extended passport schema to 1.1 while accepting legacy 1.0 snapshots. Added `PassportFactApplicability`: a fact can apply to an explicit finite list of lower-scope BUILDING/LOT subjects only when a supporting evidence record, rationale, reviewer and review time are present. The validator checks the Complex → Building → Lot hierarchy. No wildcard inheritance and no fact-status promotion.
- Added `checkedAt`, `checkedBy` and `checkEvidenceId` as an all-or-none source recheck record. Recheck evidence must belong to the same source; future dates and incomplete attestations block validation. Volatile offer facts use checkedAt for freshness and require an explicit recheck.
- Updated the NewBuild passport adapter to preserve original fact scope and carry an explicit applicability record to the selected lot. Conflicting direct and inherited values produce a BLOCK issue; unverified or stale facts remain untrusted.
- Added a mandatory specific-lot availability gate to NewBuild Intake and the copy acceptance checker: exactly one lot-scoped AVAILABLE / В продаже status, trusted and rechecked within 24 hours, with a named reviewer and traceable evidence locator. Missing, stale, future-dated, duplicate, RESERVED or SOLD status blocks LOT and MULTI_LOT_SERIES publication; availability is never inherited from ЖК/corpus scope. The gate is wired into the main intake validator, not merely exposed as a standalone helper.
- Updated JSON Schema, domain/policy tests, adapter tests, NewBuild Intake tests, copy acceptance tests, architecture and shared property data contract. No SQL migration is required because the passport snapshot is stored as immutable JSONB; this is an additive snapshot-schema extension.

**Synthetic coverage completed:** the adapter tests now exercise both COMPLEX → LOT and BUILDING → LOT applicability, conflicting direct/inherited values, per-lot availability evidence, stale/missing/future availability and reviewer/evidence propagation. CI is green. Still required: validate against a representative manager-supplied passport, add UI controls for fact approve/correct/reject, create/revoke applicability and record recheck evidence, and verify the existing migration against the target database. No live developer-site collection or production DB migration is claimed.


**Next action — P1.12: finish the manager review loop in the existing Content Studio passport workspace.** Reuse the current DOCX upload/mapping UI, immutable version store and artifact download endpoint. Add explicit manager approve/correct/reject, applicability creation/revocation and volatile-fact recheck controls; every action creates an auditable new passport version and never silently mutates an old snapshot. Keep all extracted values CANDIDATE until manager review. Then validate with a representative real passport DOCX and implement RTF against the same extraction interface. Avito API/XML/bulk publishing remain downstream, separate roadmap work.


### P1.12 implementation log — manager fact-decision core (in progress)

- **Prior-art/reuse check:** reviewed the current repository's `property-passport.ts`, `passport-fact-policy.ts`, DOCX candidate adapter, immutable PostgreSQL store, and existing Content Studio workspace. The current implementation has upload, explicit mapping, candidate display, version history and artifact download, but no manager decision API/UI. The existing append-only snapshot store is the correct persistence boundary; no second review database or mutable fact table is needed. The recorded PropertyWebScraper audit confirms it has no passport approval/audit workflow to transplant. No third-party code was copied.
- Added `src/application/property/review-passport-fact.ts` as a pure application decision core: explicit approve, reject and correct actions; authority-policy check before approval; correction rejects the old observation and appends a separately evidenced manual observation; actor/time and rationale are recorded; validation blockers prevent an unsafe decision from being accepted. It returns a new snapshot and does not mutate the supplied snapshot.
- Added `tests/review-passport-fact.test.ts` for approval, rejection, correction, source-authority rejection and missing rationale.
- **Not yet complete / not yet CI-verified:** this first slice is not wired to HTTP routes or the Content Studio screen; applicability create/revoke, volatile-fact recheck controls, optimistic concurrency/version-number handling, and end-to-end UI/API tests remain open. No successful CI run has yet been observed for commits `32483b280d140cfc87e9bf5c2573f4841e6823a5` and `b135705cc5a8e2701f1c3a65fe9b8b1e0227c758`; workflow lookup returned no runs and combined commit status is empty. Do not treat this slice as verified or usable from the UI.
- **Next:** wire the decision core into a single authenticated, version-creating review endpoint, then expose approve/reject/correct controls in the existing workspace. Preserve append-only versions and require the latest version ID as a concurrency precondition so stale manager screens cannot overwrite newer decisions.

### P1.12 follow-up — authenticated API and existing workspace controls (implemented; CI pending)

- Imported the review decision core into the existing Content Studio server and added `POST /api/property-passport/:passportId/review`. It requires the authenticated Content Studio session, an exact `expectedVersion`, a fact ID and an explicit action. Stale screens receive HTTP 409; accepted decisions persist a new immutable DRAFT snapshot through the existing append-only store.
- Added workspace controls for manager recheck, approve, reject and correct. The UI refreshes the latest snapshot after DOCX mapping, tracks the current version, and keeps a rechecked CANDIDATE visible so the manager can subsequently approve it.
- Added explicit `RECHECK`: it records `checkedAt`, `checkedBy`, and a linked `MANUAL_CONFIRMATION` evidence record on the same registered source without promoting the fact. This enables volatile commercial facts to be rechecked before approval; an approval without required recheck remains blocked by domain validation. Both recheck and approval require an ALLOWED source.
- Added a regression test for recheck metadata and provenance. Existing decision tests cover approve/reject/correct and source-authority restrictions.
- **CI status:** GitHub workflow lookup for latest implementation commit `c31a5100ec1ff2294183374f6c0a73971cb9d4e4` returned no workflow runs and no commit statuses. Therefore the API/UI wiring and all changes after the last known green CI are **not CI-verified**. No live DB or deployed UI validation is claimed.
- **Remaining before P1.12 can be marked complete:** get a real CI run green; add route-level tests for authorization, 409 version conflict and persisted version history; add applicability create/revoke UI and controls; validate against a representative manager-supplied DOCX. Do not start RTF until this manager review loop is CI-verified and fixture-accepted.


- Latest integration fixes: `scripts/content-studio-server.ts` now exposes RECHECK in the UI and API, preserves the current passport/version after create and DOCX upload, refreshes the snapshot after mapping, keeps rechecked candidates available for subsequent approval, and removes duplicate candidate cards. `review-passport-fact.ts` requires the source to be ALLOWED for both recheck and approval. The latest code commit is `ea27ce4b49e0c19586f158359a553e6558a99f66`. A push-run lookup and combined commit-status lookup still return no CI runs/statuses; keep P1.12 marked pending verification.


### P1.12 follow-up — manager-controlled applicability (implemented; CI pending)

- Reused the existing schema 1.1 `PassportFactApplicability` relation and validator; no new parallel data model or migration was introduced.
- Added `src/application/property/update-passport-fact-applicability.ts` for create/revoke decisions. It requires a reviewer, rationale, an ALLOWED registered source belonging to the source fact, explicit finite target IDs, valid lower-scope direction, and validator-confirmed hierarchy. LOT facts cannot be propagated. Each created relation receives a linked MANUAL_CONFIRMATION evidence record. Revocation removes the relation from the new snapshot only; prior snapshots preserve history.
- Added `POST /api/property-passport/:passportId/applicability` with optimistic expected-version checking and append-only DRAFT persistence. Added Content Studio controls for selecting a verified complex/building fact, target scope and specific buildings/lots, adding a rationale, listing current relations and revoking a relation with a reason.
- Added tests for complex-to-building, complex-to-lot, building-to-lot, cross-building rejection, lot-source rejection, source access restriction, duplicate targets and revocation/history preservation.
- **CI status:** latest implementation commit `f5c708f659a7aaa1bad6b1bf8d3541219e01e99d` has not produced a workflow run or combined status in the available GitHub response. The code and UI are therefore not CI-verified; no deployed UI or live database test is claimed.
- **Remaining:** obtain a green CI run, add HTTP route integration tests for auth/version conflicts/persistence, test the manager journey on a representative DOCX, then consider P1.13 RTF extraction. Do not mark P1.12 complete until those checks pass.


- **CI follow-up / defect correction:** first run `50338887070` exposed two TypeScript narrowing errors in the new decision service and one incorrect test expectation (the test accidentally chose another lot in the same complex, which is a valid COMPLEX → LOT target). The decision discriminant is now captured locally for TypeScript narrowing; the negative hierarchy test now uses a BUILDING fact and a LOT in a different building. These corrections are committed in `d251ea1fcd919f38011410ced55363558d980e60` and `89e6d8fa3a9672166e64a938ccc4f798aea8a2e1`. Latest CI run `50339103658` for the corrected test commit is queued/in progress at last check; repository-sanity has passed, typecheck/tests are still running. P1.12 remains CI-pending until that run completes green.


- **Additional CI correction:** run `50339103658` confirmed the previous narrowing fix was incomplete: three remaining `input.decision` property accesses in the CREATE branch still prevented TypeScript discriminant narrowing. Replaced those with the narrowed local `decision` reference in commit `aa86d55bdf8761ab95d4988da282b56121845db9`. The corrected code commit has been pushed; a workflow run for this exact SHA was not yet visible at the last lookup. P1.12 remains unverified until the new run is green.


### P1.12 verification update — manager review and applicability workflow

- Fixed the Content Studio inline JavaScript syntax defect in the passport workspace (two literal `\\n` sequences had been inserted outside string literals). The browser script now parses successfully under Node's JavaScript parser.
- Corrected the recheck test expectation: a rechecked fact remains `CANDIDATE` and the passport validation can remain `NEEDS_REVIEW`; approval of a valid fact continues to produce `VALID`.
- Hardened applicability decisions: only `VERIFIED` / `OPERATOR_CONFIRMED` facts can be propagated; effective/expiry dates are validated; revocation creates a linked `MANUAL_CONFIRMATION` evidence record containing the manager's reason while the prior immutable version retains the old active relation.
- Extracted expected-version comparison and append-only DRAFT persistence into `persist-passport-applicability-decision.ts`. Missing passports return NOT_FOUND; stale versions return CONFLICT without writing; successful changes persist version N+1. The HTTP route maps stale and concurrent unique-version collisions to 409.
- Added tests for 404/no write, stale-version conflict/no write, immutable version N+1, retained revocation rationale, rejection of candidate facts, and invalid effective/expiry ranges. Added route-wiring checks that the Basic Auth gate precedes the endpoint and the endpoint uses optimistic versioning and the existing passport store. Existing Basic Auth tests cover credential validation.
- **CI:** run `50340744594` passed TypeScript, repository sanity and all 1,012 tests (0 failures) for the application persistence service and its unit tests. Run `50340806473` completed successfully: repository sanity, TypeScript and all 1,014 tests passed (0 failures), including the additional route-wiring regression test.
- **Still required before P1.12 acceptance:** run the route-wiring CI to completion; perform a representative manager-supplied DOCX journey (upload → map → recheck/approve/reject/correct → applicability create/revoke → version history); verify against the target database after applying migration 0055. No live DB or deployed UI validation is claimed. RTF remains deferred until these acceptance checks are complete.


**Latest P1.12 code verification:** GitHub Actions run `50340806473` for the manager review/applicability code and route-wiring tests completed green on 2026-12-18: repository-sanity passed, typecheck passed, 1,014 tests passed, 0 failed. This verifies the code and synthetic fixtures, not a live deployment or live PostgreSQL migration. P1.12 remains open only for operator acceptance with a representative DOCX and verification against the target database/migration.


### Passport generation QA — Metropol test (2026-12-18)

- Generated the first research draft for ЖК «Метрополь» in the Notion “Жилые комплексы” operator registry. It correctly preserves COMPLEX scope, CANDIDATE status, the commissioning/key-handover distinction, the EISЖС/developer schedule conflict, and quarantines the brochure whose footer says project ID 55029 / permit RU50-56-2015-541 against EISЖС ID 54532.
- Reviewed the saved page against the live Notion data-source schema and opened source pages. The evidence locators used in the fact table were checked and correspond to the opened source lines. The Notion database contains summary fields only; per-fact provenance remains in the page body, not normalized database properties.
- Removed uncalibrated 0.98/0.99 extraction-confidence values from the Notion fact table. Numeric confidence must not be invented.
- Added mandatory pre-output passport QA to `skills/avito-property-passport/SKILL.md`: exact locator verification, date-type separation, source URL checks, identity quarantine, confidence calibration, legal/project disclaimer capture, live Notion schema inspection, and reproducibility test.
- Full audit: `docs/audits/METROPOL_PASSPORT_GENERATION_AUDIT.md`.
- Commits: skill QA gate `c302fb6b5dde98e3cce33d2da7abab10cda82773`; audit latest correction `8b4aae5c201caaa2be1f6ee06deb54891c6f96a4`.
- **Status:** first test is useful as a research draft, not yet accepted as a production passport. Remaining: add canonical per-fact IDs/subject IDs and observation metadata to the Notion page-body register; keep manager verification and target DB integration separate from source collection. No manager approval or production DB validation is claimed.


### Second passport generation QA — multi-phase ЖК «Городские сады» (2026-12-18)

- Created a second research draft in Notion for ЖК «Городские сады» (ВДК), deliberately selecting a different developer and a multi-phase complex.
- Official developer page opened and inspected. Recorded evidence for the address cluster, six buildings, 13–22 floors, phase I/II handover, phase III key date, phase-specific finishing, parking and social infrastructure.
- Identified that EISЖС ID 62600 belongs to the phase III building record, not a confirmed complex-level ID. Cleared Notion complex_source_id rather than incorrectly storing 62600 there. Set source_namespace=vrndk_developer_site and review_status=«На проверке».
- EISЖС search result could not be opened; its claims remain explicitly unverified search observations. No fabricated line locators or manager verification.
- Corrected the fact table to use canonical COMPLEX/BUILDING scopes. Phase is a qualifier, not a new scope.
- Added a general multi-phase complex rule to the passport skill: build phase/building identity matrix; separate IDs, addresses, cadastral plots, permits and legal entities; never propagate phase-specific finish, parking, lifts, infrastructure or construction status without explicit applicability; separate commissioning from key transfer.
- Audit: `docs/audits/GORODSKIE_SADY_PASSPORT_GENERATION_AUDIT.md`.
- Commits: skill `9dd0793c38fb0d22ab2f1aa2ff24e43d98278fbc`; audit `58e59b2041fa5cd2c7c2ed464ce379d0947c4d4d`.
- **Status:** useful research draft, not publication-ready. Remaining: retrieve full EISЖС record and declaration for ID 62600; build complete phase/building matrix; confirm legal entities, permits and dates; define normalized per-fact evidence storage; add multi-phase synthetic regression fixtures.


### P1.13 — normalized property fact/evidence read model

**Status: IMPLEMENTED; UNIT AND REAL-POSTGRESQL DISPOSABLE-DATABASE ACCEPTANCE CI-VERIFIED. Production/target database migration and operator acceptance remain open.**

- Reused the canonical passport domain model and JSON Schema; no parallel fact schema introduced.
- Migration 0057 adds immutable, version-scoped relational projections for subjects, sources, artifact metadata, evidence, fact observations, applicability relations/finite targets and media. The immutable JSON snapshot remains the canonical source of truth.
- `PostgresPropertyPassportStore.saveVersion` writes the snapshot, normalized projection and raw artifact bytes in one transaction. Projection failure rolls back the full version transaction.
- Added `property_passport_latest_facts` and the read-only `listNormalizedFacts` repository query. The authenticated operator endpoint and Content Studio fact/evidence register are covered by their own CI regressions.
- PR #267 added a real PostgreSQL integration fixture to the existing GitHub Actions PostgreSQL 18 disposable database test. It applies migrations 0055–0057 to a fresh temporary database and saves a synthetic multi-phase passport with one COMPLEX, two BUILDING and two LOT subjects; facts across all three scopes; explicit COMPLEX → BUILDING, COMPLEX → LOT and BUILDING → LOT relations; and three immutable snapshots (before applicability, with all relations, and after one relation is revoked).
- The integration acceptance verifies actual `saveVersion`, `listVersions`, `getLatestVersion`, `listNormalizedFacts`, the latest-facts view, JSONB number preservation, finite applicability targets and historical version-2 relation/snapshot retention after version 3 removes one relation. The fixture is synthetic and isolated to a disposable database.
- PR #267 merged as `b9ec6ef6c3b32c5062cc27e758ba2f331a1e4873`; PR CI run `50403306227` passed repository sanity, typecheck and tests, including the PostgreSQL migration-chain integration test. Main push CI run `50403487641` also passed repository sanity, typecheck and tests.
- **Still open:** apply migrations 0055–0057 to the actual target database only after the owner confirms the exact database and backup; verify the live Content Studio UI and representative manager journey. No production database migration or live data acceptance is claimed.

### P1.14 — operator read access to normalized passport facts

**Status: IMPLEMENTED IN CODE; PR #269 and main push CI PASSED. Live/target database and manual browser acceptance remain open.**

- Added `PostgresPropertyPassportStore.listNormalizedFacts`: read-only query of a selected immutable passport version, joined to exact subject, source and evidence rows; supports bounded scope/subject/status filters and pagination. Omitting `version` preserves latest-version behavior.
- Added authenticated `GET /api/property-passport/:passportId/facts`; validates filters, caps page size at 100, verifies that an explicitly requested version belongs to the passport, returns 404 for an unknown version and a clear 503 setup response if migration 0057 is not installed.
- Added the Content Studio «Реестр фактов и доказательств» panel with scope/status filters and a version selector populated from persisted passport history. Latest version remains the default; historical versions are read-only and are never edited in place.
- Each registry record displays raw and normalized values, scope/subject, status, source authority/class/link, exact evidence locator/excerpt, extraction confidence/method, observation and reviewer/recheck metadata where available from the selected version's persisted projection/snapshot.
- Registry refreshes after passport creation, DOCX upload/mapping, manager review and applicability changes. Operators can reopen an existing passport by ID after a browser refresh; its latest snapshot, review queue, version history and normalized facts are restored. Existing approval/recheck/reject/correct actions remain attached to the canonical snapshot workflow; the relational projection is read-only.
- PR #269 adds repository-level and PostgreSQL 18 disposable-database acceptance for explicit historical version queries, API validation and the Content Studio selector. PR CI run `50404014448` passed repository sanity, TypeScript and tests. PR #269 merged to `main` as `eb2e986bdc87d8804f1956932846a9ea37b75650`; main push CI run `50404175952` also passed repository sanity, TypeScript and tests.
- **Not done:** migration 0057 application to an authorized target database, production UI/browser verification, representative operator acceptance and target database backup/application. Do not apply migrations to an unconfirmed database.

- **Manager decision audit follow-up:** rejection and correction retain the manager's required rationale on the rejected original fact (`reviewRationale`) in the immutable passport snapshot; the JSON Schema allows a bounded non-empty rationale, and the Content Studio fact registry displays it from the canonical snapshot for the current snapshot. Added a PostgreSQL snapshot round-trip regression: save a reviewed version, read the latest version back, and assert rationale/reviewer metadata survive. No new table, migration or review subsystem. Automated persistence acceptance is covered; manual browser/operator acceptance remains open.

### P1.15 — passport-backed new-build listing generation

**Status: IMPLEMENTED IN CODE; CI PASSED (1,025 tests, 0 failures); live DB/UI acceptance remains open.**

- Reused the existing `passport-newbuild-intake-adapter`, `NewBuild Intake`, `createReviewedVariants`, copy critique and strict new-build acceptance gate. No second copywriter or scoring engine was introduced.
- Added `src/application/content/passport-newbuild-copywriter.ts`: loads the latest immutable passport version, requires one explicit LOT selection and construction stage, passes only VERIFIED / OPERATOR_CONFIRMED facts, and blocks superseded snapshots, unknown lots, unavailable inventory and policy/structural blockers.
- Added a conservative explicit fact-key alias map (for example `lot.total_area → areaM2`, `lot.availability → availability`, `building.handover → deliveryDate`). Unmapped facts are withheld from the model and surfaced as REVIEW; collisions block generation.
- Extended NewBuild intake facts and claim provenance to preserve passport fact ID, original scope/subject, source URL, exact evidence locator, observation/review dates, confidence, passport version and explicit applicability relation. These values remain attached to generated content claims.
- Added authenticated `POST /api/property-passport/draft`; it saves variants through the existing Content Studio draft store and never publishes automatically.
- Added the Content Studio «Создать объявление из паспорта» operator panel: choose one apartment, construction stage and optional audience; review generated variants, compliance status and source evidence.
- Regression tests cover selected-lot isolation, candidate exclusion, explicit applicability, unavailable-lot blocking, superseded versions, provenance lineage, route authentication and UI wiring. CI run `50364053132` passed repository sanity, TypeScript and all 1,025 tests (0 failures).
- **Not done:** migration 0057 application to an authorized target database, live API/UI execution, representative passport-backed generation acceptance, media/gallery claim checks on this route, and manager approval of generated text. The Notion «Объекты недвижимости» registry contains synthetic acceptance fixtures only; none is approved as a production property/passport. **Current owner direction (2026-12-19): pause all real-object research, developer-site collection and real-data acceptance work.** Until the owner supplies verified materials, use only fictional, internally consistent synthetic fixtures to improve and exercise the software. Do not request screenshots or spend time researching live properties. Synthetic acceptance must remain explicitly non-production and must never be treated as publication evidence. Resume real-data work only after the owner supplies/approves the source materials. No automatic publication.


### P1.16 — Unified Avito CTA copywriting skill

**Status: CORE SKILL CI-VERIFIED; NEW-BUILD RESEARCH EXTENSION IMPLEMENTED, ITS CI RUN IS IN PROGRESS; OPERATOR ACCEPTANCE AND PERFORMANCE MEASUREMENT REMAIN OPEN.**

- Added `skills/avito-cta-copywriting/SKILL.md` as the single specialized workflow for CTA design across NEW_BUILD, RESALE, RENTAL, HOUSE_LAND_COMMERCIAL.
- Consolidated the research into one decision model: buyer task/readiness → one micro-commitment → concrete deliverable → one channel → confirmed delivery timing → truthful friction reducer.
- Added CTA mechanics: codeword/chat, verified information asset, alternative inventory, comparison, safe viewing/video and a standalone Favorites variant.
- Added buyer-readiness and segment patterns, mobile-aware distributed placement with one consistent conversion action, and optional visual CTA guidance for the gallery.
- Extended the skill with a dedicated new-build-on-Avito profile: publication-data prerequisites, buyer-readiness ladder (availability → plan/price → mortgage calculation → viewing → reservation), verified CTA examples for plans, inventory, mortgage, comparisons, video, visits and booking, plus safeguards for full-price accuracy, program eligibility, reservation/price-lock terms, mobile placement and photo overlays.
- Added source-quality notes: official Avito new-build help is the required current source for listing fields/rules, but the linked page could not be independently opened during this update; relevant platform-specific claims remain `NEEDS_CURRENT_VERIFICATION`. Yandex CTA guidance is generic marketing guidance, and LeadConverter is secondary material—not proof of Avito-specific conversion lift.
- Added a mandatory first-reply protocol: fulfil the promised value before asking a qualification question; no immediate contact harvesting when the CTA promised an in-chat asset.
- Added operational readiness, promise-fulfilment, anti-scarcity and platform-safety gates; lead magnets reuse the existing lead-magnet workflow, not a second asset system.
- Added A/B experiment design and measurement guidance. Unsupported percentages, claims about chat/call/Favorites ranking weights, and neuroscience claims are not treated as facts; they remain hypotheses until official evidence or controlled agency data supports them.
- Integrated the skill into the universal copywriting skill, new-build listing skill and new-build gallery skill. No duplicate copywriter, lead-magnet system, or scoring engine was created.
- **CI:** run `50364918557` passed repository sanity, TypeScript and all 1,025 tests (0 failures) for the skill creation commit `6521b2ff47fe79d9d2a53a948e4173608f1a6f5d`. Subsequent integration edits are documentation-only.
- **Not done:** operator review of CTA variants on real listings, current official Avito moderation/source verification, and empirical measurement of CTA performance. The skill does not claim conversion lift or ranking benefit.

### P1.17 — Real Estate Narrative Architecture

**Status: EDITORIAL STANDARD ADDED; OPERATOR VALIDATION REMAINS OPEN.**

- Analyzed three premium listing examples: a premium apartment emphasizing material specificity and the LOT → BUILDING → LOCATION progression; a four-level townhouse using a floor-by-floor spatial tour; and a premium-complex apartment combining unit features, residential environment and neighborhood lifestyle.
- Added `skills/avito-real-estate-copywriting/references/REAL_ESTATE_NARRATIVE_ARCHITECTURE.md` with eight narrative layers, property-type-specific spatial models, fact-to-meaning-to-use interpretation, scope isolation, truthful limitations, composition guidance, expert/CTA safeguards and a 10-check diagnostic narrative gate.
- Integrated the standard into the universal copywriting skill and the new-build listing skill. Reuses the existing passport, claim ledger, CTA workflow and editorial scoring; no second generator or scoring engine created.
- The examples are editorial references, not verified evidence of conversion lift. Their wording and factual claims must not be copied into other listings.
- **Remaining:** validate on representative comfort/business new-build listings and at least one family apartment / townhouse or resale object; compare output quality against current baseline; adjust only after observed failures. No conversion uplift is claimed.
- **Fourth editorial reference added:** concise apartment description in «Садовые кварталы». Extracted a high-information-density rule: every sentence must add new buyer value; avoid repeating facts already stated in the opening, ornamental transitions, bureaucratic phrasing and unsupported adjectives. The supplied sample itself repeats “three bedrooms” between its opening and layout list, recorded as a minor defect to correct rather than a pattern to imitate. Brevity must not remove material facts, rights, limitations or compliance context.

### P1.18 — adaptive narrative mode selection and validation

**Status: DECISION ALGORITHM ADDED TO EDITORIAL STANDARD; CROSS-SEGMENT OPERATOR VALIDATION OPEN.**

- Added three primary modes to the narrative architecture: **concise information summary**, **detailed multi-layer presentation**, and **spatial walkthrough**.
- Selection is based on the property's spatial complexity, independent verified information layers and Buyer Brief—not price, luxury label or assumed audience.
- Added deterministic precedence: explicit user/Buyer Brief preference → spatial mode when spatial sequence is essential → detailed mode when several distinct verified layers help a decision → concise mode by default.
- Added calibration scenarios for a simple resale apartment, a family apartment, a multi-level townhouse, a multi-layer new-build and a compact high-priced apartment. These are expected-mode fixtures, not claims about conversion.
- Added `docs/audits/NARRATIVE_MODE_SELECTION_CALIBRATION.md`, applying the rule to four previously reviewed reference listings: compact «Садовые кварталы» → concise; four-level «Сосновка» townhouse → spatial; two multi-layer premium apartment descriptions → detailed. This is an editorial desk calibration, not an automated or live performance test.
- Added a preflight gate before narrative-mode selection and CTA: a COMPLEX-only passport cannot generate a listing for an individual LOT; critical conflicts stop publication copy; unready passports return diagnostics rather than fabricated listings.
- Audited the two real Notion ЖК passports in `docs/audits/REAL_PASSPORT_COPYWRITING_PREFLIGHT_AUDIT.md`: «Метрополь» → BLOCKED_BY_CONFLICTS (plus missing LOT); «Городские сады» → NOT_READY (missing LOT and incomplete phase/source verification). Neither was used to invent a listing or CTA. This is a real-data readiness test, not proof of end-to-end copy generation.
- Integrated the mode decision into the universal copywriting workflow. FULL output reports the chosen mode and reason; QUICK keeps the reasoning internal unless requested.
- Clarified in the CTA skill that narrative length and CTA mechanics are independent: one deliverable, one action, one channel, with no repeated competing prompts.
- Reuses the existing narrative checklist, 10-point editorial score, Description Intelligence and new-build acceptance gate; no duplicate scoring or generation engine.
- **Remaining:** validate against representative real listings across resale/family/new-build/townhouse segments; compare mode choice and useful information retention against the prior baseline; record editorial defects and manager acceptance. No conversion lift or automated test coverage is claimed until measured.

## P1.19 — Buyer-outcome lead-magnet system

**Status: WORKFLOW REBUILT AND INTEGRATED; real asset registry and operator validation remain open.**

- Reframed lead magnets as buyer outcomes, not downloadable files.
- Added four distinct deliverable classes: information asset, personalized result, expert interaction and transaction incentive. Reservation/price fixation/discounts require separate documented terms and approval.
- Added buyer task/readiness matrix and candidate library: inventory shortlist, dimensioned plan, mortgage/cost scenario, fair project comparison, location map, finish/cost specification, dated video, legal/transaction guide.
- Added readiness requirements for exact LOT/BUILDING/COMPLEX scope, provenance, freshness, inventory status, calculation assumptions, media rights, owner/approver, channel and SLA.
- Added first-reply fulfilment protocol: deliver promised value before qualification.
- Added Avito profile for low-friction in-chat fulfilment and Cian/Yandex as hypotheses only, subject to current platform rules and actual data.
- Added measurement for promise fulfilment, qualified leads, viewings, transactions and cost per qualified lead; no universal CPL or conversion benchmark adopted.
- Research audit: docs/audits/LEAD_MAGNET_RESEARCH_AUDIT.md. RAISH is treated as idea library; HSE 2024 and REPA 2025 as directional context; Novostroikino figures not adopted as project benchmarks; inaccessible Ignite/Workspace claims remain unverified.
- **Remaining:** create/maintain a real asset registry in Notion or backend, confirm deliverable owners and SLAs, validate first-response fulfilment with operators, then run controlled or honestly labelled observational experiments. No conversion lift is claimed.
- Second research synthesis integrated into P1.19: classified users are not universally hot; buyer evidence supports cost, location, mortgage, infrastructure, reliability and layout as relevant decision questions. “80% fail”, “3x document value”, finance-conversion leadership and universal “rule of five” are not adopted.
- Added a two-stage fulfilment protocol (useful in-chat preview, one qualification question, then full asset/next step) and a mandatory platform-policy gate. Official Yandex chat rules restrict service offers, external messengers/links and unrelated images; current Cian rules (04.12.2026) restrict chat content not directly related to the listing, including service offers and other channels. Avito's relevant official policy page was not independently retrievable and remains NEEDS_CURRENT_VERIFICATION.
- Added safeguards for mortgage scenarios, authorized inventory/chessboards, fair competitor comparisons, exact-subject construction footage, evidence-based location maps and approved/safe site visits.
- Remaining: validate exact Avito current chat/attachment rules; create the real asset registry and owner/SLA process; test deliverable fulfilment and downstream qualified outcomes on comparable listings.


### Unified real-estate copywriting skill — single entrypoint

**Status: UNIFIED WORKFLOW INTEGRATED; latest CI PASSED; synthetic acceptance 15/15; real operational acceptance pending.**

- Consolidated listing copy, Buyer Brief/JTBD, narrative mode, buyer-outcome lead magnets, CTA, platform-policy gating, first manager reply and measurement into `skills/avito-real-estate-copywriting/SKILL.md` as the single entrypoint for all writing tasks.
- CTA and lead-magnet skills remain detailed subordinate references, not competing workflows. New-build specialist retains only new-build-specific requirements and defers universal writing/CTA logic to the parent skill.
- Added buyer-readiness mapping, ten lead-magnet result categories, asset readiness contract, two-stage delivery, one-action/one-channel CTA, current platform-rule verification and anti-fabrication controls.
- Preserved canonical passport contract, LOT/BUILDING/COMPLEX isolation, three narrative modes, existing 10-check editorial score and separate strict new-build publication gate. No duplicate generator or scoring backend introduced.
- Explicitly rejected unverified claims about 80% failure, 3x document value, finance conversion leadership, universal rule-of-five, platform-wide audience stereotypes and fixed response-time thresholds.
- Initial unified-skill CI run `50368982244` passed repository sanity, TypeScript and all tests (0 failures). A subsequent editorial refactor consolidated the duplicated sections into a coherent five-phase sequence and added explicit AVITO/CIAN/YANDEX_REALTY channel selection; its CI run is tracked separately.
- Created the initial Notion database `Материалы и лид-магниты` under `Реестр недвижимости — операционная база`, with relations to ЖК and property records, asset lifecycle, buyer task/readiness, file/source/evidence, owner/approver, rights, channel-policy check, dates, SLA and first-reply fields. Added board, ready-for-delivery, review queue and expiry calendar views plus operator instructions. The database was fetched and queried: it currently has zero asset rows. This is intentional; no sample assets were invented or marked READY.
- Remaining: populate the registry with actual verified assets; confirm real owners and SLAs; validate first-response fulfilment with operators; test the unified workflow on real LOT passports across new-build and resale; verify current official platform rules at publication time.

- Editorial consistency follow-up: the main skill is now ordered as five phases (passport/preflight → buyer/positioning → copy → lead magnet/CTA/fulfilment → type-specific publication check). The old duplicate appended section was removed, and the CTA Skill is explicitly a subordinate reference. This prevents competing instructions and clarifies the channel-specific policy gate. Latest refactor commit: `f0c5eedb7df4506db5a8f4b59c3d984c889538c2` (follow-up terminology correction in main skill committed separately).
- Added `docs/audits/UNIFIED_COPYWRITING_SKILL_ACCEPTANCE.md` with 15 acceptance scenarios covering all property types, three classified channels, scope/freshness conflicts, deliverable readiness, CTA fulfilment and publication gates. Execution remains pending: current real Notion registry has zero assets, and the two real project passports are COMPLEX-level drafts rather than publishable LOT passports.
- Executed a manual synthetic walkthrough of all 15 scenarios: `docs/audits/UNIFIED_COPYWRITING_SYNTHETIC_ACCEPTANCE.md` — 15/15 expected decisions consistent. This is instruction-level acceptance only, not automated runtime coverage or real-world approval. CI passed for the workflow refactor and follow-up documentation commits (latest observed run `50369949036`, success).


## P1.20 — Creative Performance Learning: unified content experimentation and feedback loop

**Status: PRIOR-ART AUDIT COMPLETE; title/description experiment workflows and observational modules exist; the first read-only TITLE/DESCRIPTION aggregation slice is implemented and CI-verified. Further expansion is ON HOLD until P1.15 passport-backed listing generation passes real-LOT operator acceptance.**

Specification: [docs/CREATIVE_PERFORMANCE_LEARNING.md](CREATIVE_PERFORMANCE_LEARNING.md).

### Integrated research and existing assets

- Title research: docs/RESEARCH_REAL_ESTATE_TITLES.md. Key decision: first verify which Avito category fields generate the public title; optimize structured attributes before inventing free-form title variations. Keep one verified differentiator in the first description sentence. No claim that a title pattern improves ranking.
- Existing title experiment protocol and operator API: docs/TITLE_EXPERIMENTS.md. It plans matched listing pairs, confirms active versions, stores immutable activation snapshots/events and evaluates aligned Stats windows. It is an operator-controlled listing-level experiment, not a visitor-level split test.
- Existing description experiment engine: `src/application/experiments/description-experiment.ts`, `description-experiment-evaluation.ts`, `PostgresDescriptionExperimentStore`, migrations 0052–0053. It has matched pairs, confounder events and append-only offline metric snapshots; evaluator is `OBSERVATION_ONLY`, not a winner/causal evaluator.
- Existing media logic: `cover-experiment.ts`, `gallery-experiments.ts`, `cover-experiment-proposal.ts` validates/proposes isolated cover/order changes but no equivalent persistent measured lifecycle was found.
- Existing generic learning engine: `experiment-planner.ts`, `controlled-evidence.ts`, `experiment-evaluator.ts`, `learning-cycle.ts`; it has power and assignment/exposure checks, but controlled evidence currently sets `deliveryVerified=false`, preventing causal eligibility until authoritative platform delivery proof exists.
- Full inventory and gap analysis: `docs/audits/CREATIVE_EXPERIMENTS_PRIOR_ART_AUDIT.md`.
- Existing observational comparison: docs/LISTING_CONVERSION_INTELLIGENCE.md and src/application/content/listing-conversion-intelligence.ts. It compares title/description/photo/response features using matched property cohorts, explicitly forbids causal claims and requires conservative independent-listing sample thresholds.
- Existing query-to-content learning: docs/QUERY_CONTENT_VERSION_LEARNING.md. This is query-linked observational analysis, not a randomized experiment.
- Existing cover recommendation: src/application/content/cover-intelligence.ts. It identifies candidates; actual conversion impact still requires controlled measurement.
- JTBD research now reviewed from branch `geelylearning-droid-patch-3`, commit `7dfdbe1c3377326077f17666179f105193fcb957`: `JTBD для новостроек Воронежа сегменты, тексты, реклама.md`. Adopted the situation-based job statement and Push / Pull / Anxiety / Habit prompts; six local scenario groups remain hypotheses pending CRM/interview validation. Unverified market and mortgage figures are not adopted as ad facts.
- Headline-writing research now reviewed from the same branch: `Навык заголовки, которые конвертируют (новостройки).md`. Adopted one idea/one verified differentiator and platform-aware title handling. Rejected the unverified universal Avito 50-character limit and Cian 33-character/Premium claims; current category form/API/autoload schema takes precedence.
- Added subordinate references `skills/avito-real-estate-copywriting/references/BUYER_JTBD_REFERENCE.md` and `HEADLINE_WRITING_STANDARD.md`; integrated them into the single copywriting entrypoint. Audit: `docs/audits/HEADLINE_AND_JTBD_RESEARCH_AUDIT.md`.
- Added `docs/audits/HEADLINE_JTBD_SYNTHETIC_ACCEPTANCE.md`: 10 instruction-level cases pass (JTBD hypotheses, sensitive-trait safeguards, unverified mortgage/trade-in/investment claims, generated-vs-editable title fields, unknown platform limits, variant generation and deliverable readiness). This is not runtime test coverage, live platform verification or conversion evidence.
- P1.20.1 prior-art/path audit is complete for both supplied files. Existing Buyer Brief, title experiment registry, title research and conversion intelligence are reused; no duplicate skill entrypoint, scorecard or experiment store is created.

**Execution hold (2026-12-18):** Do not add generic-learning/media adapters, a unified learning UI, new creative snapshot entities, another experiment store, scorecard or skill, or proceed to the controlled pilot/validated-knowledge stages before the real-lot publication workflow is accepted. Preserve the existing TITLE/DESCRIPTION read model and research as-is. The owner gate against live Avito/CRM integration remains in force.

### Product target

One evidence-aware optimization loop across structured title fields, title where editable, first line, description, JTBD framing, cover, gallery order, CTA, lead magnet and first manager response. Evaluate the full funnel separately: impressions→views, views→contacts, contacts→qualified leads, viewings/deals, cost per qualified lead/deal and mature contribution margin where attribution permits.

### Implementation sequence

1. **P1.20.1 — Prior-art and current-code audit: COMPLETE.** Both supplied branch files and current title, description, cover/gallery, generic learning and observational modules have been reviewed. Findings are recorded in `docs/audits/HEADLINE_AND_JTBD_RESEARCH_AUDIT.md` and `docs/audits/CREATIVE_EXPERIMENTS_PRIOR_ART_AUDIT.md`. Source research is integrated into subordinate references and the unified copywriting skill.
2. **P1.20.2 — Common experiment read model: FIRST SLICE IMPLEMENTED IN CODE.** Added `src/application/experiments/creative-experiment-read-model.ts` with pure adapters for existing TITLE and DESCRIPTION records, preserving their different evidence semantics and always setting `causalClaimAllowed=false`. Added regression tests; run `50374831435` passed repository sanity, typecheck and tests. Added read-only `GET /api/creative-experiments` in Content Studio (commit `217e8d95b0866aa1f4ed092ab944fcc9372ef300`); CI run `50375000728` passed repository sanity, typecheck and tests. **Remaining in P1.20.2:** add generic-learning and media-proposal adapters, verify response contract against a migrated database, and build the unified operator panel. No unified UI panel yet; existing stores and APIs remain unchanged.
3. **P1.20.3 — Versioned creative snapshots:** reuse ContentVersion and GalleryVersion; add only missing immutable component references/diffs for structured title fields, JTBD framing, CTA and lead-magnet deliverables. Keep property facts, media rights/provenance and deliverable readiness separate from copy variants.
4. **P1.20.4 — System-managed learning (DEFERRED):** if/when authorized delivery and outcome evidence becomes available, the system—not the listing manager—will orchestrate experiments, evaluate results and maintain reusable winning patterns. Do not build a manager-facing experiment dashboard or require managers to create plans, assign variants, enter metrics, interpret statistics or select winners. Preserve evidence classes and never label observational results as causal winners.
5. **P1.20.5 — Feedback and delivery evidence:** integrate authorized Avito Stats and CRM qualification/rejection/viewing/deal outcomes; establish what proves actual platform delivery/exposure. Until authoritative delivery evidence exists, controlled causal eligibility remains blocked. Missing CRM/financial coverage stays UNKNOWN.
6. **P1.20.6 — Controlled pilot:** reuse the existing title-only and description workflows first; then one cover experiment once media activation and metrics are persisted; CTA/JTBD tests only after exact isolated component snapshots and deliverable invariance exist. One variable at a time. No automatic publication or mutation.
7. **P1.20.7 — Validated knowledge:** require repeatable, scoped experimental evidence and economic guardrails before a pattern becomes a reusable rule. Keep observational signals labelled as hypotheses.

### Evidence and safety gates

- Current title thresholds (10 matched pairs, 10 listings and 1,000 impressions per arm, ≥7 days) are initial screening gates, not a universal statistical power guarantee; calculate power/minimum detectable effect before scale.
- Matched listing assignments are not visitor-level A/B. Label the experimental unit and residual confounding.
- Do not infer CTR from views without impressions. Do not equate CTR with qualified-lead conversion or profit.
- Do not report causal uplift from observational feature comparisons or query-to-content pattern analysis.
- Do not declare a winner from incomplete windows, mismatched versions, small samples, immature cohorts, missing CRM linkage or unverified delivery.
- Never alter an active listing automatically; human approval and existing execution policy remain mandatory.

**Exit:** at least one controlled component experiment is verified end-to-end on live agency data, with exact active-version evidence, complete metric windows, qualified CRM outcomes and an explainable decision. A rise in CTR alone does not satisfy the exit criterion.


## P1.2 — Buyer Brief integration update (2026-12-19)

**Status: END-TO-END REQUEST WIRING AND MOCKED OPENAI REQUEST-BOUNDARY TEST MERGED; actual model-output differentiation and operator acceptance remain open.**

- PR #244 merged to `main` as `c3fb55df66db7b2969ec2a63f5721c0b67206f6b`. Main CI run #4189 (`50388515736`) passed repository sanity, TypeScript typecheck and the full test suite.
- The existing Content Studio passport-generation form now accepts buyer context, primary goal, hard requirements, preferences and concerns. Inputs are bounded and normalized before entering the existing `generateNewBuildVariantsFromLatestPassport` path.
- The existing passport adapter forwards the Buyer Brief to `CopywriterInput`; the existing `OpenAICopywriterModel` includes it in the Responses API request payload. No second generator, schema, persistence entity or storage path was introduced.
- Buyer Brief is retained in each saved version's generator metadata. The existing per-variant acceptance report is displayed with scores, criteria, blockers and manager questions; it remains an editorial diagnostic, not employee approval.
- Regression coverage verifies UI/API parsing and forwarding to the copywriter interface. PR #245 merged to `main` as `938433376bf48f51298eacafee088e561782c051`. Its mocked-fetch test verifies that two materially different briefs reach the actual OpenAI Responses request distinctly while the verified-facts set remains unchanged. PR CI run #50389200825 passed repository sanity, typecheck and the full test suite.
- **Synthetic application-path acceptance — CI VERIFIED.** PR #248 merged to `main` as `0cd4e9a083adff95b0917ccf0cbd3e94d023e65c`. Its test runs two materially different synthetic Buyer Briefs through the existing `generateNewBuildVariantsFromLatestPassport` application path using the same synthetic passport fixture and mocked model. It confirms the brief is forwarded distinctly, the approved selected-lot fact set remains identical, claim provenance stays bounded to the selected lot, and unsupported buyer needs are not converted into property claims. PR CI run #50390873529 passed. This is a deterministic application-boundary regression, not live model quality evidence.
- **Not verified:** live OpenAI output differentiation/quality, browser-driven UI acceptance, operator review on a source-backed agency LOT, Avito ranking or conversion impact. No live OpenAI API call or live account was used for PR #248.
- **Live API acceptance — DEFERRED BY OWNER (2026-12-19).** The opt-in GitHub Actions workflow was dispatched after the repository secret was configured, but the run failed at the OpenAI request with HTTP 401. The workflow confirmed that the secret was present; no model output was produced, so this is an authentication failure, not a generator-quality result. Per owner decision, do not request or configure another key, incur API cost, or rerun the live workflow for now. Keep the workflow available but dormant.
- **Next work without API:** continue only with useful synthetic/offline acceptance and the existing deterministic application-path regressions; do not present mocked results as live model quality. Revisit live OpenAI comparison only after the owner explicitly reopens API testing and authorizes its cost. Source-backed agency LOT operator acceptance and human approval remain separate gates before publication.


## P1.21 — Avito NEW_BUILD operations skill integration (2026-12-19)

**Status: RESEARCH REVIEWED; CANONICAL ADVISORY SKILL ADDED; runtime and live account integration NOT IMPLEMENTED.**

- Reviewed both text specifications and extracted/compared both .skill archives from PR #257. They are distinct versions, not duplicates. The expanded package was selected as the source because it contains diagnostics, ranking, modules 1–7, implementation notes and a config example.
- Normalized the useful material into skills/avito-newbuild-operations/ (SKILL.md, ranking, diagnostics, modules, implementation blueprint and inert config template).
- The skill is subordinate to skills/avito-real-estate-copywriting/SKILL.md. Copy generation, Buyer Brief/JTBD, CTA and segments remain owned by existing copywriting references; duplicate copywriting.md and segments.md were deliberately not imported.
- Added POST_PUBLICATION routing in the unified copywriting skill for new-build funnel diagnosis, SLA, competitor context, reporting and experiment hypotheses.
- Reconciled imported ranking labels with docs/SOURCE_POLICY.md A–E. The 2024 ranking article and secondary research do not establish current algorithm behavior. Unverified thresholds remain D/E context or hypotheses.
- Replaced sample numeric defaults with nulls in assets/config.example.yaml. SLA pauses, auto-stop, auto-renewal and paid promotion are advisory-only. No API, CRM connector, account mutation, publication, messaging, pricing or budget execution was added.
- No new storage entity, experiment registry, generator, queue or service. Existing passport, evidence, Content Studio, Photo Intelligence, cohort, experiment and approval contracts remain authoritative.

**Synthetic workflow walkthrough — DOCUMENTED:** `docs/NEWBUILD_SYNTHETIC_ACCEPTANCE.md` now covers the existing passport/copy/acceptance path, simulated card audit, synthetic funnel diagnosis and one bounded experiment hypothesis. It confirms the intended advisory flow on invented data only; it is not runtime execution, live Avito data or business-impact evidence.

**Remaining:** source-backed operator acceptance and verification of actual Avito/CRM data access remain separate gates.


## P1.22 — Avito listing analytics research integration (2026-12-19)

**Status: RESEARCH REVIEWED; CANONICAL ADVISORY SKILL ADDED; runtime/API/CRM integration NOT IMPLEMENTED.**

- Reviewed `geelylearning-droid-patch-5` and the 463-line research document «Система аналитики объявлений и конверсий Авито: ТЗ и архитектура».
- Normalized the research into `skills/avito-listing-analytics/`: entry skill plus references for metrics/attribution, cohort diagnosis and data-source/API validation.
- Added routing from the unified copywriting entrypoint and NEW_BUILD operations skill. The analytics skill is subordinate; it does not replace Creative Performance Learning, Listing Conversion Intelligence, Avito Stats ingestion, KEY OS, Cohort Engine or existing experiment registries.
- Accepted the business logic: CPQL and meeting cost over raw contact volume; Avito → CRM → qualification → meeting → reservation → deal attribution; comparable cohorts; immutable active content versions; denominator/data coverage checks; UNKNOWN is not zero; recommendations must expose evidence level and limitations.
- Reclassified all suggested API methods, scopes, fields, limits and Messenger/Calls/VAS availability as NEEDS_CURRENT_VERIFICATION pending current official Avito documentation and authorized account checks.
- Kept proposed sample-size thresholds, 14-day windows, 20% unattributed-lead threshold, Scale/Pause/Stop-loss and budget values as hypotheses only; none become production rules or automatic actions.
- Did not create duplicate `accounts/items/leads/experiments` tables, a new database/ClickHouse, collector, CRM, dashboard, queue, Telegram bot, experiment store or budget executor. Existing domain owners and approval/execution gates remain authoritative.
- Synthetic data may validate report mechanics only; it is not evidence of real Avito performance or API behavior.
- Main-line follow-up is still required for actual API/CRM access, source-backed operator acceptance and any future runtime integration. No live account was accessed or modified.


### P1.22.1 — analytics intake architecture gap audit (2026-12-19)

**Status: READ-ONLY CODE/DOCUMENTATION AUDIT COMPLETE; NO RUNTIME CHANGES.**

- Recorded the existing Avito Stats sync, CRM event import, stable lead/deal attribution, independent completeness watermarks, economic snapshot, daily listing trends, reconciliation/coverage and experiment read-model owners in `docs/audits/AVITO_ANALYTICS_INTAKE_GAP_AUDIT.md`.
- Confirmed that the principal software paths already exist. The remaining blockers are source-backed: authorized live Avito account/scope and Stats reconciliation; a real CRM event-history export with stable source links and trustworthy completeness watermarks; historical inventory/ownership snapshots; and authoritative platform delivery evidence for causal experiment claims.
- The common creative experiment read model remains TITLE/DESCRIPTION only. Generic controlled evidence remains ineligible because `deliveryVerified=false`. Cover/gallery lifecycle and CTA/JTBD component snapshots remain deferred under the existing P1.20 hold.
- **Decision:** do not create a second collector, CRM connector, cohort engine, analytics database, experiment store or dashboard. P1.15 real-LOT operator acceptance remains the immediate product gate. Resume live ingestion only after explicit owner authorization; resume P1.20 expansion only after P1.15 acceptance.
- No live Avito/CRM access, credentials, production DB changes or additional tests were used.

### P1.22 synthetic method acceptance — DOCUMENTED

- Applied `skills/avito-listing-analytics/SKILL.md` to the existing seven-day synthetic LOT 248 funnel in `docs/NEWBUILD_SYNTHETIC_ACCEPTANCE.md`.
- Calculated CTR 4.0%, view-to-contact 5.0%, contact-to-qualified 66.7%, qualified-to-viewing 50.0%, and price per m² about 210,094 ₽. Compared only to the fixture's invented cohort medians (CTR 5.5%, view-to-contact 8.0%).
- Explicitly retained price/contact, CPL, CPQL, cost/viewing and ROMI as UNKNOWN because spend is absent; marked CRM source linkage and active content-version evidence absent.
- Diagnosis is SYNTHETIC_OBSERVATION only. The next step is to obtain rights-cleared real media and complete evidence; only then may one isolated cover hypothesis enter the existing Creative Performance Learning registry.
- This is a manual method walkthrough, not runtime analytics, API/CRM integration, a real matched cohort, operator approval or business-impact evidence. No additional software test was added because no runtime code changed.


### P1.15 — Metropol exact LOT identity refinement (2026-12-19)

- Re-opened official developer card `flat-6994083`: one-room, 33.19 m², section 1, floor 2, apartment №1; displayed base price 6,854,841 ₽, special price 5,141,131 ₽ (-25%), and 154,900 ₽/m².
- The card displays III quarter 2026 as handover/schedule text, which conflicts with the newer DOM.RF snapshot (10.12.2026: planned commissioning I quarter 2027; handover by 30.06.2027). Preserve both observations and do not use the stale developer value as current.
- The 02.11.2023 declaration describes one multi-apartment building and references sections 1 and 2 in common-premises/equipment schedules. Added one BUILDING candidate for house ID 54532 and one LOT candidate from the official inventory card; section remains a LOT attribute, not a separate BUILDING.
- The developer page describes several finish variants but does not identify which one is attached to this apartment. User-provided “черновая” remains an unverified LOT input pending unit-specific evidence.
- Added the source, evidence, and candidate facts to the research JSON. All new records remain CANDIDATE. No production registry import, status promotion, publication, or operator approval. P1.15 real-LOT operator acceptance remains open.


## Development focus reset — generator-first validation (2026-12-19)

**Owner decision: prioritize proving the generator workflow and output quality over source-truth verification during the current design/testing stage. This supersedes the earlier instruction that P1.15 real-LOT operator acceptance is the immediate next development gate.**

### Current-stage objective

Prove that the existing system can reliably transform a supplied property/complex brief into useful, differentiated, publication-style listing drafts. Use synthetic, fictional, incomplete and deliberately varied fixtures freely. Synthetic inputs are valid test material; they do not need external corroboration.

### What to validate now

- End-to-end input handling: complex, building and exact-lot attributes remain correctly scoped and are not mixed.
- Buyer Brief/JTBD interpretation and selection of relevant benefits from supplied inputs.
- Strong, non-generic headlines and first-screen copy; concise premium tone; no redundant repetition of the characteristics block.
- Meaningful differentiation between variants, not superficial paraphrasing.
- CTA and lead magnet quality, with a concrete deliverable that is actually represented in the test scenario.
- Editorial scoring, hard-blocker behavior, missing-data handling and a useful explanation of the result.
- The complete existing application path and operator-facing output, using mocked/offline model boundaries where necessary. Do not spend API budget or make live model calls unless the owner explicitly authorizes it.

### What is deliberately deferred

- Verifying every synthetic or research fact against current declarations, developer sources or DOM.RF.
- Exhaustive source discovery, freshness checks, evidence-locator completion and conflict resolution for the Metropol research fixture.
- Real-object passport acceptance, production registry import and live publication readiness.
- Further expansion of the evidence/security subsystem solely to improve completeness of test fixtures.

### Production boundary remains intact

This is a testing-priority change, not permission to publish unverified information. Before a real object is prepared for publication, use the supplied verified/current object data and apply the production checks, human review and publication approval already defined by the architecture. Do not weaken production safeguards or silently promote synthetic/candidate facts.

### Working rule

For the current stage, when a choice arises between (a) deeper source verification and (b) proving or improving generator behavior on controlled inputs, choose (b), unless a source/data issue prevents the generator workflow itself from functioning. Resume the deeper verification work when real publication data and the operator acceptance stage are available.


## P1.23 — Generator-first synthetic quality benchmark (2026-12-19)

**Status: SPECIFICATION ADDED; three-scenario offline regression MERGED to `main`; both CI jobs passed in run `50463829131`.**

- Added docs/GENERATOR_QUALITY_BENCHMARK.md with three fictional new-build cases: first-home compact unit, family layout, and intentionally incomplete investor-intent input.
- Explicitly separated current-stage generator quality (hook, buyer need, JTBD, CTA/lead magnet, editorial compliance; target ≥9/10 with hard blockers) from deferred production readiness (source truth, freshness, exact-lot verification, rights and human publication approval).
- Synthetic fixtures are expected to remain non-publishable; this must not prevent evaluation of copy behavior. The input-to-copy faithfulness rule remains: do not invent facts or transfer scope, even when supplied data itself is fictional.
- Reuse the existing generator, createReviewedVariants, Description Intelligence and acceptance report. No second generator, scoring engine, storage, API integration or live OpenAI call.
- Added a deterministic offline regression over all three fixtures using the existing `createReviewedVariants` boundary and a fake `CopywriterModel`. It asserts Buyer Brief and allowed-fact delivery, three distinct angle outputs, claim trace preservation, assessable generation critique, and a separate `NEEDS_DATA` / `BLOCKED` publication gate.
- This verifies application plumbing and gate separation only. The fake model does not validate live LLM copy quality, the ≥9/10 editorial rubric, or conversion performance. No live OpenAI calls.

## P1.24 — Separate generator critique from publication acceptance (2026-12-19)

**Status: MERGED TO `main`; repository sanity, typecheck and tests passed in CI run `50463683774`.**

- `critiqueCopy.verdict` now reflects generation/content diagnostics only: structural/editorial validation and Description Intelligence. A missing new-build intake field or lead magnet no longer injects a publication blocker into this verdict.
- `newBuildAcceptance` remains a separate strict report. `createReviewedVariants` continues to set `content.complianceStatus = BLOCKED` whenever new-build acceptance is not READY.
- Regression coverage asserts both sides at once: incomplete synthetic copy remains assessable (critique is not BLOCK solely because publication intake is incomplete) while publication status remains BLOCKED and the acceptance report remains NEEDS_DATA.
- This is a boundary separation, not a relaxation of production checks. Unsupported factual claims and other genuine content-integrity hard blockers still block generation critique.
- PR #280 was squash-merged to `main`; typecheck, tests and repository-sanity passed on the merge commit. No live OpenAI calls.


## P1.25 — Three-scenario offline generator regression (2026-12-19)

**Status: MERGED TO `main`; repository sanity, typecheck and tests passed in CI run `50463829131` (PR #281).**

- Reuses the current copywriter contract and `createReviewedVariants`; no new generator, scoring engine, data store or API integration.
- Exercises first-home, family and incomplete-investor synthetic briefs. Confirms allowed facts and Buyer Brief reach the model boundary, each run returns FACT_FIRST / LIFESTYLE / INVESTMENT, and claim provenance is retained.
- Confirms incomplete new-build inputs remain assessable by generation critique while publication stays BLOCKED with `NEEDS_DATA`.
- Explicit limitation: deterministic fake model validates wiring and policy boundaries, not the quality of actual LLM prose. Manual editorial review of real generated outputs remains a later step requiring explicit authorization for live model use.

## P1.26 — Distinct copy-angle strategy and output contract (2026-12-19)

**Status: MERGED TO `main`; repository sanity, typecheck and full test suite passed in CI run `50464949043` (PR #282).**

- The OpenAI prompt now defines separate buyer arguments and information order for FACT_FIRST, LIFESTYLE and INVESTMENT; title variation alone is not considered sufficient.
- FACT_FIRST prioritizes concrete unit facts and comparison; LIFESTYLE explains the everyday use of a supplied feature without unsupported emotional or suitability claims; INVESTMENT frames known entry parameters and due-diligence gaps without inventing rent, yield or returns.
- The model adapter rejects missing required angles, duplicate angle labels and variants with identical normalized opening sentences.
- The benchmark adds an explicit differentiation rubric. Tests use an offline mocked response and make no live OpenAI requests.
- This is a minimum deterministic guard, not a semantic proof that all three variants are persuasive. Human editorial scoring against the 9/10 rubric remains necessary.

### P1.27 — Angle-aware editorial evaluation

**Status: MERGED TO `main` in PR #285 (evaluator) and PR #286 (Content Studio UI).** CI run `50466623368` passed the full test suite for PR #285; CI run `50466872988` passed the full test suite for PR #286.

- Each generated variant is evaluated independently against its declared angle: FACT_FIRST, LIFESTYLE or INVESTMENT.
- `NOT_ASSESSABLE` depends on relevant evidence for that angle, not merely the presence of any trusted fact. Offline coverage includes first-home, family and incomplete-investor scenarios.
- Content Studio now displays angle status, checks, supporting evidence and failure reasons alongside the existing five-criterion score and hard blockers.
- The five-criterion model, publication hard blockers and human approval remain unchanged. No live OpenAI calls, new database or second evaluator.

### P1.28 — Editorial quality benchmark and improvement loop

**Status: OFFLINE DIAGNOSTIC MILESTONE COMPLETE; CI VERIFIED (run `50469090789`) and fixture-level editorial review documented. LIVE MODEL QUALITY / OPERATOR ACCEPTANCE DEFERRED.**

- Reuse the existing five-criterion score (HOOK, BUYER_PAIN, JTBD, LEAD_MAGNET, COMPLIANCE), seven Description Intelligence dimensions, Buyer Brief report, fact integrity and angle diagnostics.
- For each variant, present a concise editorial diagnosis: strongest element, weakest element, one highest-impact concrete revision. Preserve criterion-level evidence; do not turn heuristic statuses into claims of persuasion or conversion.
- Run the three synthetic buyer scenarios across all three angles. The offline regression now asserts that each of the nine variants receives the existing five-criterion score, seven Description Intelligence dimensions, angle-conformance report and separate publication blockers; incomplete fixtures must remain below 9/10. A variant must be allowed to score below 9/10 or fail; never tune fixtures or rules merely to make every variant PASS.
- Keep hard blockers overriding the average. Synthetic data stays non-publishable and production readiness remains a separate gate.
- No live API, new evaluator, database, experiment registry or analytics integration. Human editorial review is required to validate the 9/10 target; synthetic tests can only verify deterministic behavior.
- After this stage, use a small owner-reviewed sample of real listing inputs only when the user can supply or approve the material and an authorized model path is available. Do not incur API spend without explicit approval.
- Completed the owner editorial diagnosis of the exact nine fake-model fixture outputs (three buyer scenarios × three angles) in `docs/GENERATOR_QUALITY_BENCHMARK.md`. The stubs are intentionally skeletal: factual restraint is present, but buyer-specific argumentation, angle differentiation and practical explanation remain weak. This closes offline diagnostic coverage only; it does not validate live model persuasion, conversion or publication readiness.
- The passport-based Content Studio now adds a side-by-side editorial comparison of available variants using this same 10-check scorecard and hard-blocker state. It identifies strongest/weakest criteria and the next failed check to address; it does not create a second score, infer conversion, or elevate synthetic data to publication readiness. Individual criterion checks and their evidence are expanded in each variant card. This UI change is repository-committed but its browser/runtime behavior remains unverified because no supported hosted review environment is in scope.


### P1.29 — Passport characteristics handoff to description review

**Status: MERGED TO `main` in PR #291; CI passed.**

- The passport-backed generator derives structured LOT characteristics only from facts admitted as verified by the existing passport adapter.
- Buyer-visible values (rather than field labels) are passed through the existing `CopywriterInput.displayedCharacteristics` contract into Description Intelligence.
- Exact values such as `42,6 м²` are now detectable in ordinary description wording. Semantic paraphrases still require editorial judgment.
- No second analyzer, storage, live API request or publication action. Missing fields remain `NOT_CHECKED`.

### P1.30 — End-to-end overlap regression for passport generation

**Status: MERGED TO `main` in PR #292; CI passed (run `50468825889`).**

- Exercise three variants from the same synthetic passport facts through `generateNewBuildVariantsFromLatestPassport` and the existing reviewed-content pipeline.
- Confirm a description that repeats the displayed area is `REVIEW`, a non-redundant description is `PASS`, and a concise description remains valid without invented filler.
- Keep production acceptance separate: the synthetic test validates deterministic draft diagnostics, not publication readiness or live model quality.


### P1.31 — Buyer-relevant headline, first-screen and CTA refinement

**Status: MERGED TO `main` in PR #297; repository sanity, typecheck and full test suite passed (run `50469804371`). OFFLINE EDITORIAL REFERENCE SET DOCUMENTED; LIVE MODEL ADHERENCE / OPERATOR ACCEPTANCE DEFERRED.**

- Tighten the existing OpenAI copywriter instructions so the first description sentence adds value beyond the title and structured characteristics; factual interpretation is allowed, mechanical repetition is not.
- Make the Buyer Brief authoritative over a mismatched creative angle. In particular, an INVESTMENT-labelled variant must not invent an investor narrative for a first-home or family buyer; price remains a comparison parameter unless the brief establishes an investment task.
- Require one useful, buyer-task-specific Avito-chat CTA when no ready lead-magnet asset exists. Generic «обсудить объект / узнать подробнее» prompts are not accepted as meaningful next steps; no invented deliverable, SLA or unknown purchase term.
- Refine title guidance to identify the object, use one supported differentiator, and avoid mechanically duplicating the first description sentence. Platform title-field behavior remains subject to current category verification.
- Regression checks inspect the actual prompt sent by the adapter. They verify policy presence only; they do not prove live model adherence, persuasion, conversion or publication readiness.
- Added human-edited reference descriptions for the nine synthetic buyer/angle combinations in `docs/GENERATOR_QUALITY_BENCHMARK.md`. First-home/family INVESTMENT-labelled variants retain the Buyer Brief; incomplete-investor LIFESTYLE is explicitly NOT_ASSESSABLE rather than forced into unsupported copy.
- Reuse the current copywriter, Buyer Brief, CTA asset contract, Description Intelligence and acceptance gate. No new generator, score, storage, API spend or live account integration.


### P1.32 — Specificity of the final CTA

**Status: MERGED TO `main` in PR #300; repository sanity, typecheck and full test suite passed (CI run `50471304489`).**

- Reuse the existing seven-dimension Description Intelligence report; no new score or evaluator was added.
- Detect a narrow set of explicitly generic CTA phrases (for example, «узнать подробнее», «обсудить объект», «уточнить детали») and mark the existing CTA dimension NEEDS_WORK.
- Keep concrete buyer-relevant questions/actions valid. CTA counting distinguishes one primary action from subordinate infinitives explaining how it is fulfilled (for example, «Напишите в чат, чтобы договориться о просмотре»); this avoids treating one useful action as multiple CTAs.
- The existing new-build publication gate rejects a generic CTA even if a ready asset/SLA is otherwise present.
- Scope remains intentionally conservative: phrase-pattern checks catch known empty formulas, not every semantic mismatch. Buyer Brief priority remains a prompt/editorial responsibility; no heuristic claim of full semantic understanding.
- Regression covers generic CTA rejection, concrete next-step acceptance, subordinate-action counting, and CTA diagnostics across buyer/angle fixtures. No live model call or API spend.


### P1.33 — Scope CTA counting to actual CTA sentences

**Status: MERGED TO `main` in PR #302; repository sanity, TypeScript typecheck and full test suite passed (CI run `50471591038`).**

- Reuse the existing CTA sentence detector when counting primary actions in both Description Intelligence and the new-build acceptance gate.
- Ordinary description sentences containing verbs such as «получить» no longer inflate the CTA count unless the sentence is itself classified as a CTA candidate.
- Preserve the single-primary-action rule and ignore subordinate infinitives introduced by «чтобы» / «для».
- Regression covers ordinary body wording («получить больше пространства», «получить ключи») alongside one real chat CTA.
- This is a deterministic phrase/sentence heuristic, not semantic proof that a CTA is useful or buyer-specific. P1.32 generic-CTA checks remain separate.
- No new evaluator, score, storage, live model call, API spend or publication action.


### P1.34 — Buyer Brief alignment for creative copy angles

**Status: MERGED TO `main` in PR #304; repository sanity, TypeScript typecheck and full test suite passed (CI run `50472344071`).**

- A verified price/entry parameter alone does not make an INVESTMENT angle appropriate for every buyer. The supplied Buyer Brief must establish an investment or financial-analysis task.
- First-home and family briefs therefore receive REVIEW for an INVESTMENT-labelled variant; an explicit rental/investment/financial-analysis brief may pass when the other angle checks pass.
- Distinguish “buying a first home instead of renting” from a buy-to-let or rental-income objective.
- Use explicit Cyrillic ranges in Russian intent patterns; JavaScript `\\w` does not match Cyrillic letters.
- The check diagnoses angle fit only. It does not block the entire listing, change the five-criterion score, override publication hard blockers, or predict conversion.
- Offline synthetic regression only; no live model, API spend, account connection or publication action.


### P1.35 — Propagate buyer-angle mismatch into variant review status

**Status: MERGED TO `main` in PR #305; repository sanity, TypeScript typecheck and full test suite passed (CI run `50472697362`).**

- When the independent angle-conformance diagnostic is REVIEW, the affected variant's `complianceStatus` is also REVIEW. A BLOCK verdict retains BLOCKED precedence.
- This is a per-variant editorial review state; it does not turn an angle mismatch into a whole-listing publication blocker.
- The Buyer Brief remains authoritative. A selected variant must not acquire PASSED merely because it was selected.
- Synthetic regression covers first-home/family mismatch and an investor brief. The investor scenario is evaluated with its independent editorial verdict rather than assuming angle fit alone guarantees PASSED.

### P1.36 — Keep saved-version compliance status visible after selection

**Status: MERGED TO `main` IN PR #306; repository sanity, TypeScript typecheck and full test suite passed (CI run `50473513539`).**

- Render the saved version's compliance status (PASSED / REVIEW / BLOCKED) independently from its selected marker.
- Selecting a version must not visually conceal an outstanding review or blocker.
- Reuse existing version history and selection persistence; no schema or new status model.
- Regression checks the inline browser script and the separate status/selection rendering contract.


## P1.37 — Commercial value proof: labor productivity + marketing economics

**Status: SPECIFICATION ADDED; measurement/pilot not yet run.** See `docs/COMMERCIAL_VALUE_VALIDATION.md`.

- Reframe the next product gate around measurable business value, not feature count or number of generated/published listings.
- Measure two independent value streams: (1) active human minutes, rework and fully loaded cost per publish-ready listing; (2) qualified-lead, deal and mature contribution-margin economics by exact listing/content-version cohort.
- Explicitly separate released capacity from realized payroll savings; do not double count saved labor and additional margin.
- Reuse the existing Avito Stats, CRM, funnel, agency financial center, CPQL/ROMI and experiment systems. The newly identified minimum gap is operator time/cost capture per listing; no parallel analytics engine or CRM.
- The initial 30–50 listing operational pilot, if real verified materials become available, is a workflow sample only. Statistical sample size and causal claims require baseline rates, power calculation and authoritative variant-delivery evidence.
- Keep synthetic fixtures for engineering regressions only. A commercial pilot requires owner-supplied verified object/media materials, an authorized model path and human publication approval.
- Do not expand bulk automation or new creative experiment components until the pilot identifies a measured bottleneck and shows that quality is preserved.
- No live Avito/CRM access, API spend, publication, budget mutation or financial ROI claim is authorized by this milestone.


## P1.38 — AI COPYWRITER: buyer psychology and editorial quality integration

**Status: MERGED TO `main` in PR #309 (merge commit `29e29485293e7734fb329860a6171d9afbc819b8`).** The PR's typecheck passed. Its full test job reproduced four pre-existing new-build acceptance failures already present on base `main` commit `09dd290276df8140abfd60140bd0eee14b4eff33`; the same four tests failed on the base commit, and PR #309 changed documentation/skills only. See `docs/audits/SKILLS_SH_MARKETING_INTEGRATION.md` and `skills/avito-real-estate-copywriting/references/BUYER_PSYCHOLOGY_AND_EDITORIAL_QUALITY.md`.

- Keep the existing unified `avito-real-estate-copywriting` skill as the single copywriting entrypoint; do not merge all specialist references into one oversized file or create a parallel generator.
- Audit selected MIT-licensed `coreyhaines31/marketingskills` methods against current capabilities. Buyer JTBD, claim ledger, headline strategy, lead-magnet workflow, creative performance learning and attribution already exist in project-specific form; reuse them rather than duplicate them.
- Add an adapted buyer-psychology and editorial-quality reference: models are analytical prompts, never evidence of a buyer's feelings; preserve a strong supplied draft's angle/voice; remove generic AI-style filler without inventing human traits.
- Prohibit fabricated scarcity, urgency, social proof, demand, outcomes and fear-based persuasion. Existing provenance, subject scope, acceptance and publication gates remain authoritative.
- No new numeric score, evaluator, experiment engine, storage, live model call or API spend.
- Synthetic instruction-level acceptance cases are documented; they do not prove live model adherence or conversion lift.

## P1.39 — Explicit buyer strategy map per generated variant

**Status: MERGED TO `main` IN PR #310; repository sanity, TypeScript typecheck and full test suite passed (CI run `50476097681`: 1,071 passed, 1 skipped).** This is an extension of the existing copywriter, not a second generator.

- Each OpenAI-generated variant must return a structured internal strategy map: exact Buyer Brief need, primary buyer-facing argument, supporting trusted fact keys, exact objection/concern addressed (or null), and narrative logic.
- Validate that buyer need and objection are copied from the supplied Buyer Brief, not invented; supporting fact keys must be present in both allowed facts and the variant's declared usedFactKeys.
- Require distinct normalized primary arguments and narrative logic across the returned angle set, in addition to the existing distinct-opening check. This catches exact duplicates, not semantic synonym rewrites; the strategy map makes the reasoning inspectable by the operator.
- Persist the strategy map in existing ContentVersion generator metadata and expose it in the existing Content Studio variant review UI. No new table, registry, scoring system or publication gate.
- Strategy metadata is internal editorial rationale, not a property claim, proof of buyer psychology, effectiveness, CTR or conversion. Human review remains necessary; no automatic winner selection.
- Extend mocked Responses API and application regressions. No live OpenAI request or API spend.


## P1.40 — Open-source intelligence audit for AI COPYWRITER

**Status: AUDIT COMPLETED; selective adaptation documented; no external code/runtime dependency added.** See `docs/audits/OPEN_SOURCE_COPYWRITER_AUDIT.md`.

- Audited five public repositories: PromoAgent, dahliasan/marketing-skills, CopySkills, ericosiu/ai-marketing-skills and GEPA.
- Reuse the current unified AI COPYWRITER, Property Passport, Buyer Brief, Strategy Map, Copy Critic, Description Intelligence, acceptance gate and experiment/learning infrastructure. Do not create a second generator, evaluator, strategy engine or storage layer.
- Recommended near-term adaptations: concrete line-level critique (excerpt → reason → exact fix → severity); route factual/strategy/structure/expression defects to the relevant existing stage; introduce a human-approved feedback-to-source loop for recurring skill/prompt defects.
- Recommended later, after user-supplied verified materials: a buyer-language evidence library with verbatim source references, context, date, cohort and explicit separation of observed phrases from AI interpretation; a conservative Russian style lint derived from repeated human-reviewed issues.
- GEPA-style prompt optimization is deferred until a representative benchmark, sealed holdout, evaluator contract, explicit cost ceiling and user approval for model calls exist.
- Do not use simulated expert-panel averages as publication gates or A/B winners; do not infer conversion from phrase frequency; do not copy material from repositories without a usable license.
- No code from external repositories was imported. No live API call, paid service, scraping, account mutation or publication was performed.
- Audit is based on selected public source files and design review, not a full security/legal audit or evidence of real-world conversion lift.

## P1.41 — Actionable, routed Copy Critic feedback

**Status: MERGED TO `main` IN PR #313; repository sanity, TypeScript typecheck and full test suite passed (CI run `50477047393`: 1,072 passed, 1 skipped).**

- Extend the existing Copy Critic issue contract with an exact source excerpt when deterministic matching is possible, a separate reason, one concrete repair instruction, severity and a repair route: FACT / BUYER_STRATEGY / STRUCTURE / EXPRESSION / COMPLIANCE.
- Route fact integrity defects back to evidence/fact review; Buyer Brief and angle mismatches to strategy; hook/CTA/overlap issues to structure; style/readability defects to expression; unavailable promised assets and compliance defects to compliance.
- Convert failed angle-conformance checks into visible critic issues while retaining the existing angle report and publication acceptance boundary.
- Never synthesize an excerpt when no exact source span can be located. Never auto-rewrite or auto-approve from a critic recommendation.
- Add an offline regression for a first-home Buyer Brief paired with an INVESTMENT angle, asserting the actionable issue route, reason, severity and repair instruction.
- This is structured diagnosis and routing, not a second critic, aggregate score, autonomous skill mutation or proof of live-model persuasion. Human approval and regression remain mandatory before changing skills/prompts. No live API calls or spend.

## P1.42 — Human-reviewed Copy Critic feedback ledger

**Status: MERGED TO `main` IN PR #314; repository sanity, TypeScript typecheck and full test suite passed (CI run `50477809221`: 1,073 passed, 1 skipped).** Specification: [docs/COPY_CRITIC_FEEDBACK_LOOP.md](COPY_CRITIC_FEEDBACK_LOOP.md).

- Add a small append-only feedback ledger linked to the exact generated content version; preserve the original Critic issue snapshot, route, severity, excerpt, repair instruction, operator decision and rationale.
- Content Studio allows an operator to accept or reject a finding. Both decisions require a rationale; the operator label is self-reported, not identity verification.
- Reuse the existing Content Studio HTTP Basic Auth boundary and PostgreSQL; one table and one migration only, no second content store or experiment registry.
- Database UPDATE/DELETE are rejected. Corrections are new records.
- Feedback is not a publication approval and does not change content readiness. Accepted findings do not mutate skills/prompts automatically; recurring patterns may later produce a human-approved change proposal with a regression fixture.
- Add store, migration-chain and HTTP API regression coverage. Synthetic records validate persistence and routing only; no real buyer evidence, conversion claim, live API call or spend.

## P1.43 — Read-only recurring Copy Critic feedback review

**Status: MERGED TO `main` IN PR #315; repository sanity, TypeScript typecheck and full test suite passed (CI run `50478171770`: 1,074 passed, 1 skipped).**

- Reuse the P1.42 append-only feedback ledger; do not add another table, store, evaluator, score or model call.
- Aggregate by issue code and route. Show a candidate only after at least three decisions across at least two distinct content versions.
- Display accepted/rejected counts, distinct version count, recent rationales and the latest suggested repair. Label patterns as accepted-candidate, rejected-candidate or mixed/manual review.
- Expose a read-only Content Studio API and a compact operator panel. No automatic skill/prompt mutation and no publication-readiness effect.
- Pattern counts are editorial triage signals only; they do not prove critic correctness, buyer preference, persuasion or conversion.
- Add store and PostgreSQL HTTP integration regressions using synthetic records. Do not seed the live ledger with synthetic feedback.

## P1.44 — No-cost synthetic operator walkthrough

**Status: SYNTHETIC WORKFLOW AND LOOPBACK HTTP ACCEPTANCE CI-VERIFIED; visual browser / human operator acceptance remains open.** Added a deterministic local demo endpoint and UI entry point, including in-place text editing and explicit re-review. Generation calls the existing `createReviewedVariants` pipeline through a fixed fake `CopywriterModel`; re-review calls the existing Copy Critic and strict new-build acceptance gate. The UI shows three editorial angles, strategy maps, critic feedback and hard blockers. Both endpoints are restricted to loopback; they do not call OpenAI, use PostgreSQL, save drafts or publish. PRs #316 and #318 delivered the workflow. PR #319 adds a real server-process HTTP smoke test: it starts Content Studio with `OPENAI_API_KEY` and `DATABASE_URL` unset, fetches the operator page, calls generation and edit/re-review routes, and checks malformed input rejection and non-persistence/non-publication. CI run `50479881772` passed repository-sanity, TypeScript and the full suite (1,077 passed, 1 skipped). This verifies server/API workflow behavior, not browser rendering, accessibility, visual layout or human operator acceptance; no deployment was performed.

- Add an explicit local-only demo mode using a deterministic fake CopywriterModel and a clearly labelled, fictional fixture. The mode must be opt-in, impossible to activate accidentally in production, and must never silently fall back from a real model error to synthetic output.
- Reuse the existing createReviewedVariants, Description Intelligence, Copy Critic, strategy-map and acceptance pipeline. Do not create a second generator, evaluator, content store or scoring system.
- Exercise the actual browser flow: input → generated three-angle variants → critique and hard blockers → manual text edit → re-review state. All screens must visibly label the fixture as synthetic / not publishable.
- Keep the demo independent of PostgreSQL where possible; separately test database-backed feedback ledger behavior only against a disposable test database. Never seed the live feedback ledger with synthetic decisions.
- Add a small, purpose-built regression for demo-mode isolation and verify that no network request to OpenAI, Avito or developer websites is made in demo mode.
- This is UI/workflow acceptance only. It cannot establish live model quality, factual accuracy on real properties, publication readiness, buyer preference or conversion lift.
- Do not deploy the demo publicly. Local loopback only; no external credentials, no account mutations, no publication and no API spend.


## P1.45 — Buyer Brief-aware synthetic scenario benchmark

**Status: MERGED TO `main` IN PR #323; repository sanity, TypeScript typecheck and full test suite passed (CI run `50481089930`: 1,078 passed, 1 skipped, 0 failed); human/browser acceptance remains open.**

- Extend the local deterministic Content Studio walkthrough to three distinct fictional Buyer Briefs: first purchase, family with a child, and an investor whose rental-economics evidence is intentionally incomplete.
- Run all three existing editorial angles through the same `createReviewedVariants`, Copy Critic, Description Intelligence and new-build acceptance pipeline: nine reviewed variants, with no second generator, critic, score or storage layer.
- Keep scenario-specific facts, structured characteristics and Buyer Briefs separate. The benchmark checks that descriptions do not repeat the structured total area and that strategy-map fact keys match the facts actually used.
- Route in-place edit/re-review to the selected scenario so a family edit is not accidentally assessed against the first-home Buyer Brief.
- Investor copy may state only the known synthetic input parameters and explicit data gaps. It must not invent rent, vacancy, yield, payback or investment attractiveness.
- All fixtures remain synthetic and intentionally incomplete; publication acceptance stays BLOCKED / NEEDS_DATA. No API calls, database persistence, external requests or publication.
- This benchmark checks pipeline behavior and editorial alignment, not live model persuasion, buyer preference, conversion lift or commercial value. Browser/operator acceptance is still required.


## P1.46 — Scenario-specific CTA and lead-magnet acceptance in synthetic benchmark

**Status: MERGED TO `main` in PR #324; PR CI passed (1,079 passed, 1 skipped); human/browser acceptance remains open.**

- Replace generic "напишите, чтобы обсудить" endings in all nine synthetic variants with one buyer-relevant Avito-chat micro-commitment, a code word, a concrete scenario-specific deliverable and an explicitly labelled test SLA.
- Reuse the existing `ReadyLeadMagnet` contract and pass the scenario's asset through generation, Copy Critic, Description Intelligence, new-build acceptance and edit/re-review. No new asset registry, CTA engine, evaluator or score.
- First-home: dimensioned layout plus the stated finish type; family: dimensioned room layout; investor: a table of known input parameters and missing analysis inputs. The investor asset must make gaps visible and must not imply rent, yield, vacancy or payback data exists.
- Mark every demo asset `SYNTHETIC_READY_FOR_TEST_ONLY`. The UI must explicitly state that the simulated readiness and 15-minute SLA do not establish a real deliverable, operator capacity or publication permission.
- Regression checks assert one concrete codeword CTA, exact deliverable summary and SLA, no generic CTA / unavailable-asset critique, and passing L1/L2 lead-magnet checks across all nine variants and edit/re-review.
- This remains a deterministic synthetic exercise. Production must use only a genuinely prepared, approved, deliverable asset with an owner, scope and measured/approved SLA. All listing publication gates remain blocked by missing source-backed property facts.


## P1.47 — Buyer-specific first manager reply and fulfilment-before-qualification

**Status: MERGED TO `main` in PR #325 (merge commit `f8996da04e066222cda97dffb17a41fadad854ce`); CI run `50483129255` passed repository sanity, TypeScript and full tests (1,079 passed, 1 skipped, 0 failed); human/browser acceptance remains open.**

- Extend the existing synthetic Content Studio scenarios with a deterministic first-response package tied to the exact codeword and ReadyLeadMagnet already used in the listing CTA.
- The first reply acknowledges the buyer's request and provides the promised in-chat result before asking any qualification question. The optional question is explicitly separated and comes after the deliverable.
- First-home: show the synthetic room-zone values and finish type; disclose that the exact finish composition is not available in the fixture.
- Family: show the synthetic room areas and finish; do not imply furniture fit or dimensions beyond supplied facts.
- Investor: show only known entry parameters and explicit missing rent, vacancy, tax and operating-cost inputs; do not calculate or imply yield, payback or investment outcome.
- Render the synthetic first reply in the existing Content Studio walkthrough. Label it as simulated content, not a real file, approved asset or proof of operator capacity.
- No phone/contact request before fulfilment; no external messenger or channel handoff; no new generator, storage, live model call, API spend or publication.
- This milestone verifies deterministic response structure only. Real acceptance requires an owner-approved asset, confirmed in-chat delivery process, actual SLA and a human operator test using verified lot materials.


## P1.48 — Evidence-backed lead-magnet operational readiness

**Status: MERGED TO MAIN in PR #326; PR CI passed (1,080 passed, 0 failed, 1 skipped). Post-merge CI is tracked separately.** The existing `ReadyLeadMagnet` contract now accepts an optional `operationalEvidence` attestation and the existing Description Intelligence / new-build acceptance paths require it for a promised asset.

- Evidence links to the existing passport `mediaId` and `artifactId`, plus a locator and SHA-256; no second asset registry or storage was added.
- Production readiness fails closed unless a named owner, confirmed rights and sharing approval, unexpired validity, Avito-chat delivery capability, and an SLA with confirmer, timestamp and process reference are present.
- `syntheticOnly` evidence is explicitly rejected by the production readiness helper. Existing synthetic demo fixtures remain demo-only and cannot satisfy this contract.
- Boolean `ready / approved / deliverable` declarations and a free-form SLA alone no longer qualify.
- Delivery proof/event persistence remains deferred: the current repository audit did not establish an existing delivery event contract, and no new event store was introduced. A real send/recipient/time proof is required before claiming that fulfilment happened, but is not yet persisted by this change.
- No live messaging, account action, API spend or publication. CI and operator acceptance remain separate.

## P1.49 — Resolve lead-magnet evidence against the exact passport snapshot

**Status: MERGED TO MAIN in PR #327; PR CI #50484534579 passed (1,081 passed, 0 failed, 1 skipped).** The lead-magnet readiness gate now requires the attestation to resolve against the exact immutable `PropertyPassportVersion` supplied to the copy run.

- The attestation pins both `passportVersionId` and version number; the selected version must be APPROVED and its snapshot passport identity must match.
- The exact media record and artifact must exist in that snapshot; media must reference that artifact, have CONFIRMED rights, and point to a subject present in the same snapshot.
- The artifact source must match the media source; the SHA-256 must match; the locator must resolve to the artifact ID, storage reference or source URL.
- The selected passport version is carried through the existing `CopywriterInput` → content pipeline → Copy Critic and acceptance path. No second registry or storage is introduced.
- Missing snapshot, stale/wrong version, unapproved version, missing media/artifact, rights mismatch, locator mismatch or checksum mismatch fails closed.
- The passport-backed new-build generation path supplies the exact version returned by the existing passport read path. Other callers that do not supply a selected version remain non-ready for a promised production lead magnet.
- This does not prove delivery occurred. Actual delivery evidence/event persistence remains separate, and browser/operator acceptance remains open.


## P1.50 — Lead-magnet fulfilment and delivery evidence

**Status: TYPED EVIDENCE PERSISTENCE IMPLEMENTED IN PR; LIVE AVITO INTEGRATION NOT CONNECTED.** See [docs/audits/LEAD_MAGNET_DELIVERY_EVIDENCE_AUDIT.md](audits/LEAD_MAGNET_DELIVERY_EVIDENCE_AUDIT.md).

- The existing `LeadEvent` / `lead_events` model is a sales-funnel record (CONTACT, QUALIFIED, VIEWING, RESERVATION, DEAL, LOST); it does not identify a sent lead-magnet artifact, Avito conversation, outbound attempt or provider delivery receipt.
- CRM CONTACT, CTA acceptance, first-reply generation and asset readiness must never be treated as proof that a file or presentation was delivered.
- Avito Messenger API supports outbound text/image message paths and message history. The generated OpenAPI client model exposes an exact `read` timestamp on messages; a successful send response is only `AVITO_ACCEPTED`, never delivery.
- Typed evidence is persisted through the existing `execution_audit_log`; no parallel event store or CRM funnel-stage overload. Migration 0059 enforces append-only behavior at database level. Conversation references use keyed HMAC-SHA-256 with a dedicated server-side key (minimum 32 characters), not plain SHA-256; database retry comparison canonicalizes JSONB key order.
- Events distinguish `SEND_ATTEMPTED`, `AVITO_ACCEPTED`, `READ_CONFIRMED`, `FAILED`, `UNKNOWN` and `OPERATOR_RECORDED`; no generic `DELIVERED` state is used. Conversation IDs are SHA-256 hashed; message bodies and phone numbers are not persisted.
- The typed persistence layer is not connected to OAuth, a live Avito webhook, outbound sending or message-read reconciliation. Account-level API eligibility, exact webhook payload and operator acceptance remain pending.
- No live messaging, account mutation, buyer PII collection, synthetic delivery proof or causal experiment claims.


## P1.51 — Avito Messenger adapter and operator fulfilment workflow

**Status: BLOCKED ON ACCOUNT-LEVEL CONTRACT VERIFICATION; no live integration.**

- Before OAuth/webhook/send implementation, verify Messenger API entitlement for the exact Avito Real Estate category. The published subscription matrix names Goods/Work (Maximum) and Services (Extended/Maximum), but does not explicitly name Real Estate; do not assume Services rules apply. Verify account hierarchy: company chat methods require the company's main-account authorization, not an employee token. Treat both as go/no-go gates with Avito support/account owner.
- The operation registry now lists Messenger chats, messages, text-send and webhook-subscribe paths as `CONFIRMED_SCHEMA_AUDIT` but `executable: false`. Keep this fail-closed state until the exact Real Estate entitlement and main-company-account authorization are proven.
- Capture one inbound test message and one outbound text/image response; verify the exact webhook envelope, message IDs, `direction`, `created`, `read` timestamp behavior, retries and duplicate delivery semantics against the account. Do not infer the callback schema from third-party connectors.
- Reconcile uncertain send outcomes against message history before retrying. Never auto-retry a timed-out send blindly.
- Start with text and image lead magnets only. Do not promise PDF/video/file attachments through Messenger API until official capability is verified; use in-chat text or image output where appropriate.
- The integration must reuse the existing ActionPlan/Approval and `evaluateExecutionGate` contract rather than invent a second approval subsystem. Every outbound send plan must set `requiresApproval: true`, bind the exact artifact, passport/content versions and destination conversation into the payload hash, carry an idempotency key and short expiry, and require an authorized human actor. No unattended auto-send. The operator must inspect the exact content and destination before approving; a stale or changed payload invalidates the approval.
- Only after this acceptance should we add OAuth secret storage, webhook ingress, event ingestion, exact message-to-artifact correlation and a read-confirmation view. No API credentials, live send, webhook registration or account changes are performed by this milestone.



## Content Studio — pre-generation readiness

- Added a manager-facing preflight for the selected apartment and construction stage.
- The read-only endpoint reuses the same preparation logic as the generation route, so the preview cannot invent a separate definition of a usable passport.
- Hard blockers are shown before model invocation and disable generation; review-only issues remain visible as warnings.
- This is repository implementation, not browser/PostgreSQL runtime acceptance. No OpenAI API request was made.


## P1.52 — Full manager-decision timeline per content version (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** GitHub Actions run `50505877939` passed repository sanity, TypeScript and the full suite (1,123 passed, 0 failed).

- The version-history query now returns the complete append-only sequence of manager decisions for each exact content version, ordered chronologically, while retaining the latest decision as the current status used by approval/export gates.
- The existing manager history card exposes the earlier decisions, reviewer labels, timestamps and rationales in an expandable timeline. It does not create a new review workflow or mutable review record.
- Added PostgreSQL-store and UI regression coverage for preserving and displaying multiple decisions on one version.
- This closes an auditability gap: previously the database retained every decision, but the history UI exposed only the latest one. Browser rendering and target-database acceptance remain deferred under the repository-first policy.


## P1.53 — Preserve source passport and lot context during content edits (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED in run `50508318895` (TypeScript, tests and repository sanity passed).**

- Each generated passport-backed variant card now retains the exact passport ID, passport version, selected lot ID and construction stage returned by the generation endpoint.
- Edit/re-review submits those immutable source-context values from the card instead of reading the currently selected passport, lot or construction stage from the workspace controls.
- The generation response now includes the construction stage so the edit card can preserve the full source context.
- The server continues to validate the original content version against passport ID/version, selected lot, and editorial angle, and rejects stale passport snapshots. The UI binding now avoids avoidable cross-selection conflicts before reaching that guard.
- Added regression coverage for all four source-context attributes and for ensuring the edit handler does not read the currently selected workspace lot/passport.
- This is source-level workflow protection. Browser/database operator acceptance remains deferred under the no-owner-environment policy.


### P1.54 — Restore exact source context when reopening a saved version (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED in run `50508318895` (TypeScript, tests and repository sanity passed).**

- The history-to-editor action now restores passport ID, passport version, selected lot ID and construction stage onto the reopened edit card.
- The edit/re-review handler reads these values from that card. Without this fix, newly generated cards were source-bound but cards reopened from history were missing the attributes and could submit empty context.
- Added a regression test covering restoration of all four source fields, including the UNKNOWN fallback for legacy records without a stored construction stage.
- This closes the source-context handoff for both immediate editing and reopening from history. Browser/database acceptance remains deferred.


### P1.55 — Complete export summary when reopening a saved version (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED in run `50508318895` (TypeScript, tests and repository sanity passed).**

- Reopening a saved passport version now restores one coherent export surface: editable title and description, the structured characteristics saved on that exact version, and a complete copy action.
- The same surface displays the exact version ID, automated-check result, manager decision, approval for manual publication, and the fact that actual Avito placement remains manual.
- Historical manager approval is read from the exact saved version. A new edit creates a successor version and resets its manager decision to NOT_REVIEWED and manual-publication approval to not approved.
- The edit/re-review status now uses the same four-part vocabulary as generated exports; it no longer falls back to the ambiguous phrase “publication prohibited”.
- Added a focused regression test for reopened export completeness and version-bound approval state. Browser clipboard and PostgreSQL runtime acceptance remain deferred.


## P1.56 — Version-bound copy actions for reopened history cards (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** GitHub Actions run `50508611023` passed both `repository-sanity` and `typecheck-and-tests`.

- Historical versions now expose the same separate copy actions as freshly generated variants: title, description, structured characteristics, and full listing.
- The structured-characteristics action reads only the `data-structured-values` list inside the clicked version card; it cannot pull facts from another history entry or the active workspace.
- The existing full-copy action remains scoped to that same card and composes its saved title, description and characteristics. Text edits still require save plus re-review before title/description/full-list export; characteristics-only copy is independent.
- Added a focused regression assertion for the history-card characteristics action. Browser clipboard and database runtime acceptance remain deferred.


## P1.57 — Align new-build opening prompt with first-screen acceptance (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** GitHub Actions run `50510088190` (run 4677) passed `repository-sanity`, TypeScript and the full test suite, including the prompt-contract assertions added in `c28be654a5c24c1ecbc40c3023250f28efee4904`.

- The OpenAI copywriter instructions now explicitly require NEW_BUILD opening copy to identify the exact complex and include at least two available core unit parameters (room format/count, area, floor) in the first 200 characters; include all three when supplied and natural.
- The hook must remain buyer-relevant and fact-grounded, never a rhetorical question. This opening is not permission to restate every structured characteristic or pad the description.
- The rule aligns the generation prompt with the existing new-build acceptance check. No live OpenAI request was made; model output quality remains unverified.


## P1.58 — Block manager approval when the source passport has advanced (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Store guard commit `3f9830c1fd4dc21094fef96fbf8dc09edf2fc3fb`, focused unit test `c7d49f764951328c59851dd280822ec0c5df55ec`, and PostgreSQL migration-chain regression `3e1b0361286cde668020b4b7990cfad6d82ca001` passed CI run `50510599675` (run 4684), including repository sanity, TypeScript, unit tests and PostgreSQL migration-chain integration.

- Approval now checks the exact source passport ID/version saved in the content version against the latest persisted passport version.
- If the passport advanced, the old generated copy cannot be approved even if its editorial status is PASSED and New Build Acceptance is READY. The operator must regenerate and review against the current passport.
- Partial/malformed passport lineage also blocks approval. Legacy/non-passport-backed content versions retain their existing behavior.
- REJECTED and NEEDS_CHANGES remain available for historical versions; the freshness gate applies to APPROVED only.
- Added unit regressions for superseded and incomplete passport lineage, plus a PostgreSQL migration-chain scenario covering both stale-version rejection and current-version approval.
- This is a source-level approval guard. Browser, configured database runtime outside CI, and manager acceptance remain deferred.


## P1.59 — Serialize passport version writes with manager approval (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** GitHub Actions run 50510854054 (run 4690) passed repository sanity, TypeScript and the full test suite after the shared-lock implementation and focused regressions.

- Passport version creation and manager approval now acquire the same transaction-scoped PostgreSQL advisory lock, keyed by passport ID.
- Manager approval runs in one transaction: lock the exact content version, acquire the passport lock, compare the saved source version with the latest passport version, append the decision, and commit.
- Passport version persistence acquires the same lock before inserting the immutable snapshot. This removes the time-of-check/time-of-use window between freshness validation and approval recording.
- Any failed approval rolls back and releases the transaction lock. Non-approval decisions retain their existing ability to record review outcomes.
- The lock is database-coordinated and requires no schema migration.

## P1.60 — Revoke manual-publication eligibility when the source passport advances (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Store/UI changes and regression coverage are in commits ec31469db8d774e76e4de5da8a6dcb3eb7d7747b, ee83a0fc31c4d941d2ffa4a3e107c4d4314af0ce, 7ca1a786e03902d5bb725d9f178d53f77ea9ee08, and 887f5f0ac32ab10de458b7fafdc2d2fc70247ed0. CI run 50511001523 (run 4694) passed repository sanity, TypeScript, unit tests and PostgreSQL migration-chain integration.

- Version history now compares each content version's stored passport ID/version with the latest persisted passport version and exposes passportSourceCurrent as a read-model field; immutable generator provenance is not modified.
- If the passport advances after a manager has approved a copy, the historical decision remains visible, but approval for manual publication is no longer shown as valid.
- The export status names the changed source explicitly. The manager-approval control is also disabled for stale source versions; the server remains the authoritative guard.
- Added unit and PostgreSQL migration-chain coverage for stale versus current source status.
- Browser/runtime acceptance remains deferred.


## P1.61 — Unify manager approval and manual-publication status across all views (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `1723c48355bfb970997e1cf8108b1cfb3c6868ed`, focused contract test `5697be00b2346c2936c25852317d0a7efe7a8785`, assertion corrections `7532a72f55ca8f6086a7e51b2c33645c1b197ae4` and `c7c0fe9516a2df0c78cd5225efb6c57601e7e6c1`. CI run `50511621555` (run 4702) passed TypeScript, the full test suite and repository sanity.

- A single `passportPublicationStatus` rule now computes automated readiness, manager decision, passport freshness, and manual-publication eligibility.
- Passport export cards, saved-version history cards, and the editor reopened from history render the same status from the same content version.
- History now explicitly shows manual-publication eligibility instead of leaving it implicit in the manager decision label.
- History approval controls use the same automated-readiness and source-freshness gates; server-side approval remains authoritative.
- Actual Avito placement remains manual and is never inferred from approval.
- Browser acceptance remains deferred.


## P1.62 — Block copying passport-backed exports after source passport changes (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commits `389ca17bbf6615168326a8ef0528f891258e59ee`, `ae7f04b3d2c7e5dd1da249fcc19e397759c2fcca`, and `a8c95e234e15b73702ed2b29f7e30f7a1f21c843`; focused regressions `71772bc232637b6746afaeac1b8d0dd8c1a52812`, `aad516134babf70aeb791208aaf2675ec9a296cb`, and `aa2c52b3630c43fb5ed3a722359b92056240f210`. CI run `50512220357` (run 4713) passed TypeScript, the full test suite and repository sanity; follow-up docs run `50512269446` (run 4714) also passed.

- Passport-backed export cards carry an explicit source-freshness state. Refreshing the exact passport immediately compares its latest version with every open card for that passport; when the source has advanced, all copy actions (title, description, structured characteristics and copy-all) are disabled. Version-history refresh also applies the persisted source-freshness read model.
- The delegated copy handler independently rejects stale cards, so the protection does not rely only on a disabled button.
- History cards restore their own freshness state. Newly generated cards begin current; successful re-review against the current passport restores copy availability on the successor version.
- Copying is not publication, but stale facts should not be carried into an Avito listing accidentally.
- Browser/clipboard acceptance remains deferred.


## P1.63 — Ignore stale passport-history refresh responses (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `529da5b1201bc2060680dcf192f45c8fffae587b`; focused regression `f7d11999262fbbecb2702d21fa93c8fa1ed1f3bd`; corrected stale P1.62 assertion `f5b01a5c72db93443671a4d5af45c5086f16b0a5`. CI run `50512790954` (run 4723) passed TypeScript, the full test suite and repository sanity.

- Passport history refreshes now use a monotonic request sequence and bind each response to the passport ID that initiated it.
- A late response from an earlier request or previously opened passport is ignored before it can update the version selector, history label or export-card freshness.
- Late errors are also ignored, preventing an old request from replacing the current passport's status message.
- This protects the stale-export gate from UI response races; it does not replace the server-side version check or transactional approval lock.
- Browser-level race acceptance remains deferred.

## P1.64 — Refresh selected lot and readiness when replacing the passport workspace (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `8d2a781cde21ded3c9b75a78ce622683848013e6`; focused regression `0c2a694d775491b707a5a2da80a51ffc9d0b2e22`. CI run `50513046735` (run 4728) passed TypeScript, the full test suite and repository sanity.

- Opening an existing passport through the primary workspace control now rebuilds the apartment selector and invokes the shared fail-closed readiness refresh.
- Creating a new passport does the same, so the prior passport's selected apartment and readiness result cannot remain visible or authorize generation in the new workspace.
- The history-reopen path already used the same lot-option renderer and remains unchanged.
- No separate readiness state machine or new generation path was added; the existing request sequence, lot/stage listeners and server-side preflight remain authoritative.
- Browser acceptance remains deferred.


## P1.65 — Bind fact-registry refreshes to the initiating passport (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `ad54500dca05ba2d5ed5794d1b0bf85ed0f96e97`; focused regression in the same commit. CI run `50513188845` (run 4730) passed TypeScript, the full test suite and repository sanity.

- Fact-registry requests capture the initiating passport ID, version and fact snapshot before awaiting the API.
- A monotonic request sequence and passport-ID check reject late responses before they can replace the visible fact list for a different passport.
- Late failures are ignored as well, so an earlier request cannot clear the current passport's registry or replace its status message.
- Snapshot-specific review rationale is resolved against the captured passport snapshot, not whichever passport happens to be open when the response arrives.
- Added focused source-level regression coverage for overlapping requests, passport switching and stale error handling.
- Browser-level concurrent-switch acceptance remains deferred.


## P1.66 — Bind fact decisions and applicability writes to their initiating passport (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `28242a1eed64dd842d54f790234734931e465021`; follow-up scope and stale post-refresh UI guards `48103388500a8c94d4422e58f2afbd4b6753973b`, `1c99497209f999621102fb5c1ba2417d7d6966c0`; focused regressions `194eeaeb1b6596bda30f37935ff5b2ce17e5481d`, `1d997af5f6d5531f6744edb6e749e55088aa75d8`. CI run `50513563036` (run 4738) passed TypeScript, the full test suite and repository sanity.

- Manager fact-review actions capture the passport ID and expected version before sending the write; responses are applied only if that exact passport and version remain active.
- Applicability create/revoke writes use the same captured context and stale-response guard.
- Late errors from an old workspace cannot replace the current passport's status message.
- Server-side expected-version checks remain authoritative; this UI guard prevents a valid response for a prior workspace from repainting the new one.
- Added focused regression coverage for review and applicability mutation response isolation.
- Browser-level switch-during-write acceptance remains deferred.


## P1.67 — Bind DOCX upload and fact mapping to the initiating passport snapshot (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `4164641a5a83091d8a88d3db7bf5ed2a3188abcb`; UI regression `1d997af5f6d5531f6744edb6e749e55088aa75d8`; focused API regression `ae45b419305c8c13f46227763d40e8f6e574e106`. CI run `50513813964` (run 4741) passed TypeScript, the full test suite and repository sanity.

- DOCX upload captures the passport ID and expected version before reading file bytes; the request and download link use the captured passport/artifact identity.
- Upload API rejects a stale expected passport version with HTTP 409 instead of silently ingesting into a newer snapshot.
- DOCX fact mapping captures passport ID, expected version and artifact ID; both the mapping request and subsequent passport reload use those captured identifiers.
- Mapping API rejects a stale expected version. Late responses/errors cannot repaint a different passport or artifact workspace.
- Added focused UI source regressions for upload/mapping isolation.
- Browser-level switch-during-upload/mapping acceptance remains deferred.


## P1.68 — Require explicit DOCX mapping subject and deduplicate canonical facts (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFIED.** Feature commit `8d72d4e9cc1853517e01b5615a1a77cfa7f1bf18`; regression follow-up `c709479055553ae55f23c417bee8ba2ab025044c`. CI run `50514183703` (run 4747) passed TypeScript, all tests and repository sanity.

- DOCX mapping choices enumerate every actual Complex, Building and Lot subject; each option visibly names its target and carries the exact subject ID.
- Removed implicit first-building/first-lot selection. The submitted mapping contains the selected subject ID directly.
- DOCX candidate adapter deduplicates by canonical fact key, locator, scope and subject, so aliases cannot create duplicate facts/evidence for the same source location.
- Added focused UI and adapter regression coverage.
- This prevents a document value from silently being attached to the wrong apartment in multi-lot passports.


## P1.68 — Keep generic draft generation separate from publication approval (2026-12-19)

**Status: IMPLEMENTED; current combined verification pending (run #4764).**

- The generic `POST /api/draft` response now reports automated `copyChecksPassed` separately, sets `managerDecision: "NOT_REVIEWED"`, and always returns `publicationReady: false` for newly generated drafts.
- Added regression coverage to prevent an automated `PASSED` result from authorizing publication.
- The first CI attempts checked out the preceding server commit, where a transient malformed assertion in the focused DOCX test caused TypeScript failure. The assertion has been removed in the current main version; a fresh CI run is required to verify the current tree.
- This aligns generic generation with the passport-based workflow: automatic copy checks, manager decision, and actual Avito placement remain distinct states.


## P1.69 — Restore stored DOCX fragments when reopening a passport (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- Added an authenticated read-only extraction route that verifies the DOCX artifact is present in the latest passport snapshot and that source, media type, hash, byte size and storage reference match the immutable stored original before re-extracting it.
- Reopened passports repopulate the document selector and restore the chosen DOCX's text/table fragments for further explicit mapping.
- Operators can choose among multiple stored DOCX artifacts instead of silently defaulting to the first file.
- Opening or creating a passport clears fragments from the previous workspace before loading the new document.
- Original download and mapping actions follow the selected artifact ID.
- Added focused UI and route contract regressions. Live PostgreSQL/browser acceptance remains deferred.


## P1.69 — Show automated and manager approval states on generic draft cards (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- The generic `POST /api/draft` result cards now visibly show the individual variant's automated text-check status, `Решение менеджера: не принято`, and `Публикация: не разрешена` immediately after generation.
- This closes the UI gap where the API contract was safe but the immediate result cards did not visibly communicate the separate manager decision and publication prohibition. Saved-version history continues to provide the persisted manager-review controls.
- Feature commit `4c362c620e3a93ed59b40bcca65f2770bb8c93f3`; regression commit `4865cd7234cb6ea3c16bdb6a7b613068e53a8ae0`. The initial P1.69 commit passed CI #4751, but a later full-file update dropped this UI fragment; it has been restored in commit `8f9fe161c7d1e6cdd6b6f83c345799b351f50b41` and is included in current CI #4764.


## P1.70 — Bind generic edit saves to the originating object and successor version (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- Generic generated cards now retain their originating `propertyId`; edit-save no longer relies on whichever object happens to be selected in the separate history selector.
- After the server creates an immutable successor version, the UI requires a distinct returned `versionId`, refreshes the history for the originating property, selects that property, and identifies the new version to the operator.
- This prevents a successful save from refreshing the wrong object's history or silently leaving the editor bound to the predecessor version. Existing store behavior remains: successor version is REVIEW, original version and its append-only manager decision remain attached to the original ID, and New Build Acceptance is not inherited.
- Feature commit `8220ae9a2daf516c759b883e9e14a755fd766e5d`; regression commit `dc72d62c77195bd48d35723b40e418f87044c01e`. CI #4760 exposed two stale source-string assertions plus the generic status message regression; assertions/message were corrected in `8f9fe161c7d1e6cdd6b6f83c345799b351f50b41` and `0977134fe2f7475b7cb4dab8fe1227a6cd4ef51a`. Current CI #4764 pending.


## P1.71 — Verify manager decisions remain bound to the exact content version (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- Extended the PostgreSQL migration-chain integration scenario: after approving an original version, its edited successor must have no manager decision in history; attempting to approve that raw successor is rejected until its own editorial checks pass; the original APPROVED decision remains unchanged.
- This exercises the real PostgreSQL persistence/read path, not only a mocked store. It confirms the intended lifecycle: edit creates REVIEW successor; re-review is required; only that exact checked successor can receive its own manager decision.
- Test commit `6e95b18e38d6a76a46653f59d06b16e07d3b720e`; CI run #4768 pending. Assertion correction for P1.70 is in `73c86c99e2fb09b263806bbd4033d676017d9efd`; CI #4767 pending.


## P1.72 — Preserve the passport intake review gate during edited-copy re-review (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- Initial passport generation already downgrades an otherwise passing copy to REVIEW when the passport-to-new-build intake status is not READY. The edit/re-review route previously omitted this same guard, allowing a manually edited copy to become PASSED despite unresolved intake review issues.
- The edit/re-review route now applies the same fail-closed rule before persisting the successor version: if `prepared.intakeStatus !== READY`, a would-be PASSED copy remains REVIEW. New Build Acceptance may still be displayed, but manager approval remains blocked by the editorial status gate.
- Added a focused regression assertion to the existing passport edit/re-review contract test.
- Implementation commit `630e58c14d5b78db383492baec3419edc79011f4`; regression commit `ae6450ac89ff53c9d387a70dc2c04940decc9fa8`. CI run pending.


## P1.73 — Invalidate pending generation at workspace-switch intent (2026-12-19)

**Status: IMPLEMENTED IN MAIN; CI VERIFICATION PENDING.**

- Generation captures the exact passport ID/version, lot ID, construction stage, and monotonic request sequence. A response is ignored if any captured context no longer matches; stale errors and finally handlers cannot overwrite newer UI state.
- Lot/stage changes invalidate pending generation immediately.
- Workspace-switch actions (open from history, open by ID, create a passport) now invalidate pending generation at the start of the action, before awaiting the network response. This closes the interval where an old generation response could render while a passport switch was still loading.
- Regression coverage checks response-context binding and invalidation on switch intent.
- Implementation: `0548d4dacffa16455b2a0662f0477d6dfa36e21d`, `67faa1c8bc2a24969b7e1c6a63dcd0551d8ba1bb`; tests: `963b69e7ade0fd4a87e89516f3f9446f06d2d595`, `70e4a7ae209b3b412a8821d00f06994645db7e72`. CI verification pending.


## P1.73 — Put fact applicability before generation and add direct workflow navigation (2026-12-19)

**Status: IMPLEMENTED ON MAIN; latest CI #4791 pending at documentation time.**

- The passport workspace sequence is now explicit: passport → fact review → optional fact applicability → generation → review/export → version history and manager decision.
- Fact applicability remains the existing domain action and existing IDs/handlers; it is now presented as a collapsed optional section before generation, with copy explaining when it is needed (complex/building facts that must be explicitly linked to a selected lot). No domain rules or authorization gates changed.
- Primary navigation now links directly to the result/export region and to saved version history/manager review. The history section has a stable anchor and clearer title.
- Focused UI-contract regression checks enforce the order and navigation targets. CI #4788 passed TypeScript, full tests and repository sanity for the fact-review/applicability ordering. CI #4791 (latest navigation target) is pending; do not claim it green until complete.
- This is a focused usability refinement, not operator acceptance. Browser rendering and real manager task completion remain deferred. Next work should continue with the largest remaining user-facing friction in the canonical journey, not add unrelated capabilities.


## P1.73 — Make passport fact review readable for operators (2026-12-19)

**Status: IMPLEMENTED AND CI-VERIFIED ON MAIN.**

- Replaced raw fact status codes with Russian manager-facing labels (candidate, source-verified, manager-confirmed, conflict, stale, rejected, unknown).
- Replaced raw scope codes with ЖК / корпус / квартира labels.
- Simplified the default fact card to show the fact, readable status, object scope, normalized value and source link. Technical provenance (raw value, extraction method/confidence, source authority/evidence class, locator, excerpt, observation/review timestamps and passport version) remains available in a collapsed details section.
- No fact validation, source authority, applicability, or generation policy changed. This is a presentation-only simplification of the existing canonical fact registry.
- Implementation `2cafff0eef183853ac984aeda9db6aa6569be0a0`; focused regression `d06083e6fbe20f1691073935490b87ae99c0d7ce`; Russian filter-label refinement `628ddc908f282a1fe919ca04e692212f0114dcf9`; regression `e132d457b6f776ea4473e4000dd8f1f8967ebab7`. GitHub Actions run `50517114340` (run #4795) passed repository sanity, TypeScript and the full test suite.

## P1.74 — Discover and reopen saved passports from the primary workspace (2026-12-19)

- Added a read-only authenticated `GET /api/property-passports` list route. It returns one latest immutable snapshot per passport, ordered by most recent update, with ЖК name, city, version, status and building/apartment counts. Pagination is bounded and validated.
- Added `PostgresPropertyPassportStore.listLatestPassports`; the query selects the newest version per passport and never mutates passport history.
- The passport-first workspace now loads a recent-passport selector and reuses the existing exact-ID open flow when a manager chooses an item. Manual ID entry remains available as a fallback. The list refreshes after passport creation.
- Focused store and route regressions cover latest-version selection, pagination, manager-facing labels and reuse of the existing open path.
- This removes the need to retain/copy a passport UUID just to reopen an existing ЖК. Repository CI verification is required; live PostgreSQL/browser acceptance remains deferred under the no-hosting constraint.

## Security baseline — secret scanning and dependency hygiene (2026-12-19)

- Added weekly Dependabot update checks for npm dependencies and GitHub Actions (.github/dependabot.yml).
- Added a dedicated security workflow. The first Gitleaks run succeeded, but log inspection showed that the action scanned only the triggering commit (one commit), not the full repository history. That result is not evidence that historical commits are clean.
- Corrected the workflow to fetch full Git history and run pinned Gitleaks CLI with --log-opts=\"--all\", scanning all commits reachable from fetched refs. The corrected full-history scan completed successfully on the current main snapshot: Security scan run #26 (`50524172756`) passed, including the full-history Gitleaks step. This is evidence that the reachable history scanned by that run produced no unallowlisted findings; it is not a guarantee about secrets added after the scan or unreachable Git objects.
- The repository currently has no npm/yarn/pnpm lockfile. Do not invent or hand-write one. Generate and review a lockfile in a controlled Node 22 environment, then commit it before relying on reproducible installs or npm audit as a repository quality gate.
- No production credentials, database access, hosting, or paid API usage is required for these checks.

## Security review — Gitleaks findings and production auth (2026-12-19)

- Full reachable-history scan covered 5,543 commits and initially reported 15 `generic-api-key` matches. A redacted report was reviewed without exposing values. All findings were in domain identifier fields (`factKey`, `templateKey`, `sourceKey`, `externalPropertyKey`, `expected_property_key`) in a research snapshot, tests, and synthetic mapping fixtures; the inspected values were identifiers, not credential-shaped API keys/tokens. Added exact-value-only Gitleaks allowlist entries in `.gitleaks.toml`; no entire file or directory is allowlisted. The next full-history scan must pass before this is marked clean.
- Auth audit: all Content Studio routes except the intentionally public `/health` endpoint pass through one global Basic Auth gate. The host must terminate HTTPS. PostgreSQL uses a shared service connection; no per-user/tenant isolation or RLS is implemented, consistent with the current single-operator MVP, not suitable for multi-tenant SaaS.
- Tightened startup policy: Basic Auth with a password of at least 16 characters is now mandatory whenever `NODE_ENV=production`, including loopback-bound servers behind reverse proxies, and for all non-loopback hosts. Unauthenticated loopback remains available only outside production for local development/tests. Added focused unit coverage.
- Basic Auth is a single shared operator credential, not individual identity or audit attribution. TLS termination, secret provisioning, database network restrictions, backup/restore, and multi-user isolation remain deployment/runtime checks and are not claimed verified.

## Content Studio MVP — primary history navigation and remaining lifecycle fixture (2026-12-19)

**UI correction implemented:** the fifth step in the passport-first navigation now points to the passport workspace's own version history (`#passport-version-history`), where passport ID/version, selected lot, manager decision and publication eligibility remain bound to the exact listing version. The separate generic listing-history panel is now inside the collapsed secondary-tools section and explains that passport-backed decisions belong in the passport workspace. This removes a misleading jump from the primary new-build flow into the generic/alternative history surface. A focused regression protects the navigation target and secondary placement.

**Next MVP slice:** close the deterministic end-to-end fixture gate. The existing `runSyntheticContentStudioDemo` and `reviewSyntheticContentStudioEdit` are deliberately stateless demonstrations: they return `saved: false`, `published: false`, and synthetic-only lead-magnet fixtures that correctly keep acceptance blocked. They are not evidence of the required full lifecycle. Build one deterministic PostgreSQL integration scenario using the existing passport/content stores and existing reviewed-copy pipeline: three variants → immutable saved versions → edited successor and actual re-review → version-specific manager decision → history read-back → exact Avito export fields. Keep synthetic provenance explicit and do not weaken the real production acceptance or lead-magnet gates. No OpenAI API call or additional service is needed.


## Content Studio MVP — deterministic PostgreSQL lifecycle fixture (2026-12-19)

**Status: IMPLEMENTED AND CI-VERIFIED.** Commit `3a8efd2df8dbc3c02be4956447da2a4d24f059dc`; CI run #4832 / `50523906906` passed repository sanity, TypeScript and the full test suite; security scan #22 / `50523906895` passed.

- Extended the existing disposable-PostgreSQL migration integration test; no new service, parallel demo, or OpenAI API call was introduced.
- The test persists a versioned synthetic passport, obtains the latest snapshot through `PostgresPropertyPassportStore`, and invokes the existing `generateNewBuildVariantsFromLatestPassport` pipeline with a deterministic `CopywriterModel`.
- All three required angles are persisted through the existing `PostgresContentStudioStore`; the test reads them back and checks angle identity.
- One variant is edited and re-reviewed through the existing `createReviewedVariants` pipeline, then stored as an immutable successor with `editedFromVersionId`.
- A version-specific manager `NEEDS_CHANGES` decision is persisted and read back with the exact passport ID/version, selected lot, title, description and structured characteristics used by Avito export.
- **Safety boundary intentionally retained:** the fixture does not invent an operationally ready lead magnet or claim a publishable result. New Build Acceptance returns `NEEDS_DATA` with `ready_lead_magnet_missing`; the edited version remains `BLOCKED`, manager decision is `NEEDS_CHANGES`, and `publicationReady` remains false. This proves the workflow preserves blockers rather than manufacturing a synthetic approval. It is not real operator acceptance or proof of publication readiness.
- The canonical passport copywriter preparation currently does not populate `leadMagnetAssets` on its `CopywriterInput`. Therefore the passport-backed path cannot satisfy the lead-magnet acceptance check from passport data today. Treat the next product gap as a narrowly scoped, evidence-backed operational lead-magnet input/contract (asset identity, approval/rights, exact passport-version binding, delivery channel and confirmed SLA), not as a relaxation of Acceptance. Keep presentation generation itself out of scope unless separately approved.

**Status update — passport → lead-magnet → copywriter handoff implemented; CI verified (2026-12-19).**

- Added an authenticated lead-magnet attachment action in the existing passport workspace. It binds only an already registered artifact from the current passport DRAFT to an existing ЖК/corpus/lot subject; it does not upload, generate, or invent a new asset.
- The manager explicitly confirms usage rights and readiness to deliver. The server records manager identity/time for rights and operational approval, responsible owner, validity date, Avito-chat channel, concrete deliverable and confirmed SLA/process reference.
- Attachment appends a new immutable DRAFT passport version. It requires the exact expected version and rejects stale versions, non-DRAFT snapshots, missing/foreign artifacts, disallowed source records, invalid subject scope, duplicate attestation and expired assets.
- The existing manager passport-approval action must then approve the new snapshot separately. Only the exact APPROVED snapshot can yield a ReadyLeadMagnet; derivation checks artifact/media identity, source linkage, SHA-256, rights, approval, validity, owner, channel and SLA.
- The existing passport copywriter derives selected-lot-compatible lead magnets from that exact approved snapshot and passes them through the existing copywriter, critic and New Build Acceptance pipeline. No caller-supplied lead-magnet payload is trusted.
- Generated content versions retain the derived attestation in generator metadata; edit/re-review reconstructs it from the exact current approved passport rather than trusting client-supplied evidence. Passport version changes continue to invalidate stale approval/export eligibility.
- Regression coverage includes route/UI contract, strict approved-snapshot derivation and acceptance fixtures with complete approval provenance. CI run #4911 / 50526392311 passed repository sanity, TypeScript and the full test suite. Security scan #101 / 50526392271 passed. The final regression also verifies that operational evidence matches the exact media attestation field-for-field, including the independent approval actor/time and SLA confirmer.
- This is an operator-attested/manual-delivery workflow, not an automated Avito chat sender or proof that a buyer has received the file. Browser acceptance and live operator delivery remain deferred; no OpenAI API call was made for this work.

**Next MVP priority:** complete the deterministic lifecycle fixture with a legitimate, passport-bound lead magnet so the exact READY path is proven end-to-end in disposable PostgreSQL. Then return to the largest remaining operator-facing friction in the passport-first journey. Do not weaken Acceptance or imply actual Avito placement.

## MVP UX correction — experimentation is not a manager task (2026-12-19)

The owner clarified the responsibility boundary: A/B testing of titles, descriptions, CTAs and lead magnets belongs to the product/system, not to the listing manager. The manager should not be asked to compare marketing variants, set up experiments, assign versions, enter metrics, interpret statistical results or choose a conversion winner.

- Removed the manager-facing generated-variant comparison/ranking panel. The existing variant cards and their fact, compliance and review details remain; no new generator or scoring model was added.
- The primary manager task remains simple: confirm the object facts, review the recommended draft, correct factual issues if needed, and make the required decision on the exact immutable version.
- The system may learn from controlled tests and recommend reusable content patterns only when actual delivery, exposure and outcome evidence support the conclusion. Editorial acceptance scores are not conversion evidence.
- Until an evidence-backed recommendation exists, the system must not invent a winner. It may identify an editorially safe draft, clearly distinguished from a proven conversion winner.
- Existing title/description experiment modules are retained as implementation assets, but their current operator-managed workflow is not the target manager experience. No manager-facing learning dashboard is planned.
- CTA and lead-magnet experiments remain future work until exact component versions, deliverable readiness and trustworthy outcome attribution can be established. No new experiment engine or Avito/CRM integration is authorized by this decision.

The removal is source-level only. The title/description experiment API and persistence modules remain intact; only the manual manager UI was removed. Browser acceptance and live experiment delivery remain unverified; no conversion lift is claimed.

### Passport creation form simplification

- The first passport-creation action now asks only for the ЖК name and city. Source title, building and lot references remain available in a collapsed optional-details section; their input IDs and existing request handling are unchanged.
- This reduces first-use cognitive load without removing data capture or changing passport semantics. A focused source-level regression protects both the primary fields and the preserved optional controls.
- Browser usability and the live create/upload flow remain runtime-unverified under the no-hosting constraint.


## MVP UX refinement — one working draft, optional alternatives (2026-12-19)

**Implemented on main; CI verification pending.** Passport generation now presents the first system-ordered draft as the primary review surface. Remaining editorial variants stay available in a collapsed optional section. The manager is asked to review the working draft, not compare or rank three alternatives. This is only a default editorial workflow order; it is not a measured conversion winner, and no experiment or performance claim is implied. Existing generation, provenance, critique, acceptance, edit/re-review, versioning and export contracts are unchanged.


## System-owned variant presentation — 2026-12-19

The synthetic operator walkthrough now follows the same low-cognitive-load rule as the passport-backed workflow: one primary draft is shown by default, while additional editorial variants remain available in a collapsed optional section. Editing and re-review still target the selected scenario and angle. The API continues to generate all three variants for system-side evaluation; the UI does not ask the manager to compare or select a conversion winner. This is presentation only, not a measured performance result. Synthetic lead-magnet evidence remains test-only and cannot satisfy production readiness.
