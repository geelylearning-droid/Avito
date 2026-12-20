| C. Complex Marketing Profile | Convert supplied facts into product understanding, advantages, positioning and USP hypotheses | Version-bound deterministic profile is visible in Passport workspace and passed to the existing single-call copywriter; apartment-level interpretations retain source references | Implemented (repository; semantic breadth intentionally bounded) | Existing preview/handoff plus tested layout, room-area, storage and balcony/loggia/terrace mappings; every interpretation links to source facts and excludes absent/non-positive values. Further expansion only for a demonstrated gap; route enrichment remains optional |# Content Studio MVP — requirements and implementation map

**Status:** working baseline for decomposition and targeted research.  
**Repository checkpoint:** reconciled against main parent `afc978791a30cc2542f6e27406a9d0a97e8045b1`; confirm the live main head at the start of each cycle.  
**Purpose:** identify the minimum complete owner journey, map it to existing implementation, and commission GitHub research only where it can change an implementation decision.

## 1. Product outcome

The first release is a working owner-operated workflow for new-build listings:

1. Owner supplies ЖК materials and corrections.
2. Passport Builder structures them into a reusable, versioned ЖК passport.
3. Passport Builder produces a separate Complex Marketing Profile: product understanding, characteristic-to-benefit mappings, nearby infrastructure/accessibility, positioning and evidence-linked USP hypotheses.
4. Owner selects the exact apartment/lot and construction stage.
5. Listing Studio combines the versioned passport/profile, exact lot facts, owner context, buyer/JTBD reasoning and the editorial knowledge library.
6. The system generates one strong, ready-to-use Avito listing with a concrete value proposition and exactly one final CTA inviting the buyer to request the detailed ЖК presentation in Avito chat.
7. Owner can edit, save an immutable successor, reopen history and export title, description and structured characteristics for manual Avito placement.

"Ready" means the content package is ready for owner review and manual placement. It does not mean automatic publication or proven commercial conversion.

## 2. Scope boundaries

### Required for MVP
- Owner-operated single-user workflow; no premature team/tenant administration.
- DOCX/RTF and structured/manual input already supported by the repository.
- Versioned passport with source/evidence references and correct COMPLEX / BUILDING / LOT scope.
- Distinct Complex Marketing Profile derived from passport information.
- Exact lot and explicit construction-stage selection.
- Automatic best-available buyer/JTBD synthesis; Buyer Brief remains optional enrichment, not a mandatory questionnaire.
- One primary generated listing, using the existing copywriter and editorial reference library.
- Strong grounded value proposition and mandatory detailed-presentation CTA; no presentation-file/approval/SLA gate.
- Editing, immutable version history and direct export.
- Security, source lineage, no cross-lot leakage and protection against data loss.

### Explicitly outside the first-release gate
- Avito auto-publication or bulk mutation.
- CRM integration and full funnel attribution.
- Autonomous A/B testing, creative optimization, promotion/budget execution.
- Advanced analytics dashboards and autonomous agents.
- Paid hosting, Render, live API spend or external account access without explicit authorization.
- Real-world conversion uplift claims.

Existing code in these areas is not a reason to expand the MVP. Preserve it; do not extend it until the core workflow is accepted.

## 3. Workstream decomposition and initial status

Status meanings:
- **Implemented (repository):** code and focused tests exist; does not imply browser/operator acceptance.
- **Partial:** a useful component exists, but the required end-to-end capability is incomplete.
- **Unverified:** code may exist, but the necessary user-facing or runtime acceptance has not been demonstrated.
- **Deferred:** deliberately not an MVP blocker.

| ID | Required outcome | Existing implementation evidence | Initial status | MVP completion evidence |
|---|---|---|---|---|
| A. Input and artifacts | Owner can supply relevant project materials without retyping everything | DOCX/RTF extractors, artifact storage, passport intake/mapping; manual fact entry | Implemented (repository) | Representative synthetic DOCX/RTF and manual inputs reach the correct passport subjects; ambiguous mappings stay explicit |
| B. ЖК passport | Structured, versioned project/building/lot facts with provenance and scope | `property-passport` domain, PostgreSQL store, fact review/applicability, subject addition, immutable snapshots | Implemented (repository) | Owner can create/reopen/extend passport; no fact scope leakage; snapshot lineage survives restart fixture |
| C. Complex Marketing Profile | Convert supplied facts into product understanding, advantages, positioning and USP hypotheses | Version-bound deterministic profile is visible in Passport workspace and passed to the existing single-call copywriter; characteristics retain source references | Partial | Owner-visible preview and exact-snapshot handoff exist; expand useful characteristic-to-advantage mappings on representative fixtures while preserving scope and evidence; route enrichment remains optional |
| D. Location/accessibility | Include relevant nearby parks, schools, kindergartens, healthcare, shops and transport with real pedestrian metrics | Builder accepts nearby destinations and route basis; no route lookup/persistence/UI integration demonstrated | Partial | Owner-provided walking data is structured as supplied; any calculated metric comes from a pedestrian route; no straight-line-to-walk-time conversion |
| E. Buyer/JTBD synthesis | Infer a small, evidence-labelled set of buyer tasks, pains, objections and relevant arguments | Buyer Brief/JTBD types and copywriter context exist; canonical skills and market context exist | Partial | Useful buyer reasoning is generated without mandatory long form; hypotheses separated from observed statements; linked only to admissible property facts |
| F. Listing generation | One commercially persuasive, fact-grounded new-build listing | Passport adapter, AI Copywriter, content pipeline, context-aware angle selection, editorial references | Implemented (repository); live model quality unverified | Representative fixtures produce a specific title/opening, one coherent buyer argument, no invented facts and one mandatory presentation CTA |
| G. Editorial quality | Catch weak, generic, repetitive, contradictory or unsupported copy without blocking owner use | Copy Critic, New Build Acceptance, editorial skill/reference library | Implemented as diagnostics | Quality rubric catches material defects; diagnostics remain advisory and never gate editing/export |
| H. Edit and version | Owner edits and saves without losing exact source/lot/stage context | Content Studio store, immutable content versions, edit-save/history | Implemented (repository) | Edited successor retains passport/lot/stage and structured characteristics; historical versions remain available |
| I. Export | Transfer title, description and structured characteristics to Avito | Separate copy/export actions and version-bound structured characteristics | Implemented (repository); browser clipboard unverified | Owner can reliably copy all fields from current and historical versions; no approval/readiness permit |
| J. Unified user journey | Clear passport-first flow from intake to ready listing and export | Single Content Studio server with inline HTML UI and routes; many workflow tests | Unverified end-to-end | Browser/operator can complete canonical path without developer help, repeated data entry or confusing alternative flows |
| K. Security and persistence | Protect data, credentials, authorization and immutable lineage | Basic auth, PostgreSQL stores, migrations, security scan, disposable PostgreSQL integration fixtures | Repository checks exist; production operations unverified | Relevant auth/isolation and data-integrity checks pass; no secret exposure; production/browser claims remain separately labelled |

## 4. Architecture boundary

Two processes are separate and should advance in parallel:

### Process 1 — Passport Builder
Input: owner-supplied project materials, structured facts, corrections and (when needed) nearby destination/route information.

Output:
- structured ЖК passport;
- separate versioned Complex Marketing Profile;
- characteristics → practical advantages → buyer relevance;
- nearby infrastructure and pedestrian accessibility;
- positioning directions and evidence-linked USP hypotheses;
- source references, assumptions and unknowns.

Owner-supplied facts are the working source of truth. Do not re-audit them by default. Keep factual input, interpretation, buyer relevance and USP hypothesis distinct. Passport Builder does not write final Avito copy.

### Process 2 — Listing Studio
Input: versioned passport + Complex Marketing Profile, exact lot facts, explicit construction stage, relevant owner context, buyer evidence/optional Buyer Brief and editorial knowledge.

Output: one ready-to-use Avito listing, with exact lot scope, grounded arguments, strong CTA and structured export fields.

Listing Studio must not re-parse raw developer documents or recreate project positioning. Editorial examples are methods, never factual evidence for a new property.

Stable handoff: immutable passport version plus matching Complex Marketing Profile version.

## 5. Targeted research register — candidates, not commitments

Research is commissioned only after the requirement and acceptance criterion are clear. Search existing project code first; then inspect a small number of credible GitHub candidates. A repository is not selected because it is popular.

| Workstream | Research question | Existing code to reuse first | Candidate research direction | Decision rule |
|---|---|---|---|---|
| A. Document intake | Are any unsupported owner formats materially required for first use? | DOCX/RTF extractors, artifact store, mapping suggestions | PDF/XLSX/PPT/image extraction only if a real MVP input case is missing; prior audits already exist | Do not add another parser if DOCX/RTF + manual input cover the MVP |
| B. Passport | Is the current schema sufficient for owner project data and immutable versioning? | Passport domain/schema, PostgreSQL store, migration chain | JSON Schema validation/versioning patterns only if a demonstrated schema gap exists | Do not introduce a second passport model or store |
| C. Marketing profile | How to enrich deterministic rules into a high-quality semantic product profile without fragmenting the model workflow? | Existing builder, passport facts, editorial skills, source traceability | Structured-output validation, prompt/evaluation patterns; compare minimal schema-first approaches | Adopt only if it improves profile quality/reliability materially and preserves one coherent pipeline |
| D. Location | What pedestrian routing component is suitable if owner-supplied metrics are absent? | Nearby-destination input contract | OSRM/Valhalla/openrouteservice or hosted alternatives; check pedestrian profile, licensing, hosting and operational cost | No route engine unless actual MVP needs route enrichment; never approximate walking time |
| E. Buyer synthesis | Can current prompt/context produce buyer reasoning from supplied context without a long questionnaire? | Existing Buyer Brief/JTBD, copywriter prompt, skills | Structured reasoning/evaluation examples only if current synthetic cases reveal a specific gap | No extra agents or multi-call orchestration without measured improvement |
| F/G. Copy and quality | Which rubric and fixtures best distinguish a ready listing from generic text? | Existing copywriter, Copy Critic, acceptance, premium reference library, synthetic fixtures | Evaluation frameworks only if they close a concrete blind spot in current deterministic tests | No second generator, critic or scoring system |
| H/I. Version/export | Is there a demonstrated missing format or lineage failure? | Existing immutable content version store and export path | No broad GitHub search; inspect exact failing behavior only | Preserve current implementation unless a regression or acceptance failure appears |
| J. UX | Can the actual user finish the journey with low cognitive load? | Existing UI and workflow tests | Browser automation/accessibility patterns only after identifying a concrete acceptance gap | Browser/operator acceptance is the proof; do not redesign by taste |
| K. Security | Are auth, data isolation and secrets protected for the chosen operating mode? | Existing auth, PostgreSQL boundaries, security scan | Reuse existing checks; targeted research only for a specific uncovered boundary | Security is non-negotiable, but do not add decorative compliance layers |

Previously identified open-source candidates (Docling, MarkItDown, Instructor, DeepEval, Langfuse, Ragas, OSRM, Valhalla and openrouteservice) remain **unselected**. Reassess only against a named requirement above. Do not restart a broad repository audit.

## 6. Initial findings and real gaps

1. **The main Listing Studio pipeline is substantially implemented.** Rewriting its generator, critic, passport or export from scratch is unjustified without a demonstrated defect.
2. **Complex Marketing Profile:** the owner-visible preview, version-bound handoff and current explicit apartment-level mappings are implemented in the repository. Do not treat the former semantic-breadth task as still open. Nearby destination enrichment remains optional.
3. **The largest remaining acceptance uncertainty is the full owner journey.** Repository/HTTP tests do not establish that the owner can complete the browser workflow smoothly or use clipboard export reliably.
4. **The largest acceptance uncertainty is the full user journey.** Repository/HTTP tests are valuable but do not establish that the owner can use the browser workflow smoothly.
5. **No need to expand analytics, CRM, publication automation or promotion to complete the first listing workflow.**

## 7. Priority order

Priority is based on dependencies and whether the work closes the owner journey:

1. **J — Complete and verify the actual owner browser journey:** passport → supplied materials → facts/profile → exact lot/stage → generate → edit/save/history → export. First inspect the existing browser-test setup and actual UI entry points; implement only the smallest proven acceptance gap.
2. **E/F — Validate the ready listing path and copy quality** against representative synthetic buyer/property scenarios. Preserve exact lot facts, a strong grounded argument and the mandatory presentation CTA; live-model quality remains unverified.
4. **K/H/I — Close only material security, persistence, version and export defects discovered in that journey.**
5. **Real-material acceptance** is a later validation once the owner chooses to provide representative inputs; synthetic fixtures remain sufficient for ongoing repository work.

## 8. Development/research control

For every task, record:
- requirement ID and operator outcome;
- current implementation and exact files/tests;
- what remains missing and why it blocks the outcome;
- targeted research question, if research can change the decision;
- candidate repository/library and relevant implementation evidence;
- license, compatibility, maintenance and operational cost;
- decision: **ADOPT / ADAPT / DEFER / REJECT**;
- exact destination module and what existing code it replaces/extends;
- smallest coherent implementation;
- acceptance evidence and remaining unverified claims.

Stop research when a decision can be made. Do not turn candidates into backlog by default. A passing test is evidence for its assertion, not proof of full operator acceptance. Reopen a closed decision only with a demonstrated defect, failed criterion, new constraint or material alternative advantage.

## 9. Current next action

The deterministic apartment-level profile slice is complete in commit `f50f0fe955abaed9506606b057d63a47b72faee0`: explicit layout, bedroom/kitchen area, storage and balcony/loggia/terrace interpretations are tested, each links to its source fact, and absent/non-positive values do not become benefits. CI and Security scan passed.

**Current next action — J (browser/operator acceptance):** inspect the existing package scripts, UI entry points and test dependencies to determine whether a browser-level test can be added without introducing a new framework. Map one synthetic passport through the real UI: open/create passport → ingest/review materials → select exact lot and explicit stage → generate → edit/save → history → copy/export. Identify the first concrete failure or missing acceptance proof. Do not redesign by taste, add a duplicate test harness, call the live model, or claim browser acceptance from HTTP/unit tests. If browser tooling is absent, record the blocker and choose the least-cost way to establish owner acceptance before adding dependencies.
