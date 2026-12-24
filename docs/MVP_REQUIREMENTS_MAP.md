# Content Studio MVP — requirements and implementation map

## Current implementation status — 2026-12-24

This checkpoint supersedes the older initial-status statements below where they conflict. The authoritative phase sequence and safety boundaries are in [ROADMAP.md](ROADMAP.md).

| Capability | Current candidate evidence | Status / limitation |
|---|---|---|
| Inventory intake + durable batch generation | [PR #379](https://github.com/geelylearning-droid/Avito/pull/379), HEAD `a41afbebaece2c7c80e980b249132328591afaea`; CSV/XLSX intake, stable lot IDs, source evidence, selective changed-lot regeneration, 1–500-lot durable generation, per-lot checkpoints/recovery, existing copywriter and owner-selected lead-magnet handoff. CI [51406872233](https://github.com/geelylearning-droid/Avito/actions/runs/51406872233) and Security [51406872213](https://github.com/geelylearning-droid/Avito/actions/runs/51406872213) passed. | Implemented in an open Draft integration candidate; not merged/deployed. 500-lot end-to-end acceptance remains required. |
| Avito MCP / Autoload schema | [PR #380](https://github.com/geelylearning-droid/Avito/pull/380), HEAD `b5468e2a5a2425b0e4618c74a5d507967e67df3e`; pinned read-only MCP runtime, category/schema reads, field/dependency validation and local XML construction. CI [51409052328](https://github.com/geelylearning-droid/Avito/actions/runs/51409052328) passed. | Implemented in an open Draft PR stacked on #379; read-only only. No account mutation or upload. |
| Batch XML preview | [PR #392](https://github.com/geelylearning-droid/Avito/pull/392), HEAD `0f5426da3070f58f423e68e5714ce52cfac3e038`; batch preview from persisted primary drafts, exact approved passport version, per-lot readiness/compliance and freshness checks, safe XML and batch recovery. CI [51551989476](https://github.com/geelylearning-droid/Avito/actions/runs/51551989476) passed: 1,648 passed, 1 skipped. Includes 500-record preview coverage and integrated real-HTTP CSV import → passport approval → selective batch generation → restart persistence → preview acceptance. | Implemented in an open Draft PR stacked on #380. CSV-origin preview correctly withholds XML while imported operator-confirmed attributes are not VERIFIED. Preview remains local/read-only and explicitly `published: false`; not official provider validation, hosted feed or publication. |
| Stable HTTPS feed | No implementation verified. | Not implemented; requires a separately approved hosting/infrastructure decision. |
| Authorized Autoload upload and reconciliation | Upload remains blocked; no owner account/tariff/OAuth eligibility or live contract acceptance is established. Separate Draft PR [#365](https://github.com/geelylearning-droid/Avito/pull/365) contains a fail-closed v4 status adapter and per-item response parsing, but it is not integrated into the #379 → #380 → #392 chain and remains disabled. | Not implemented / access-gated. Reuse #365 after contract review; confirm OAuth mode/scopes and account eligibility, then implement feed-level upload approval and item reconciliation. Explicit owner authorization is still required before live account calls or publication. |

**Current next action:** do not repeat the already-passing CSV-to-batch acceptance or create a parallel publication subsystem. The next blocker is the exact official Avito new-build XML category template/schema and a provider-backed validation result. The public Avito template catalogue, category format page and XML checker were inaccessible in the current research environment; template 67066 is unverified. Obtain the official template or a sanitized authorized category-schema response, pin it and update the existing serializer. After schema acceptance, implement the immutable feed artifact and decide on an approved stable HTTPS host. Then reuse/reconcile the fail-closed status adapter from #365 and complete OAuth/account acceptance before any live upload. Keep CRM, Conversations and advanced analytics/A-B testing deferred.

---

## Owner decision — 300–500-lot bulk workflow (2026-12-22)

**This decision supersedes conflicting first-release scope statements elsewhere in this document.** The product target is one workflow that prepares 300–500 distinct apartment listings and ultimately publishes them through the owner's authorized Avito account. Manual copy/export is a temporary fallback when platform access is unavailable, not the terminal product outcome.

### Updated release boundary

Required product capabilities, delivered in dependency order:
1. Existing versioned ЖК passport and apartment/lot model.
2. Existing single-lot copywriter reused for durable 1–500-lot generation; each lot remains factually isolated.
3. Inventory CSV/XLSX intake with stable source identifiers, source-row provenance, field mapping, row-level validation and actionable errors.
4. Per-lot generation status, resumable checkpoints, idempotent retries and quality diagnostics; no silent omission of failed lots.
5. Deterministic, versioned Avito XML/feed artifact validated against the applicable official real-estate category contract.
6. Stable HTTPS feed hosting and item-level status reconciliation.
7. Authorized Autoload publication through the agency's own eligible account, only after real account, tariff, category permissions, OAuth scopes and operation contracts are verified.

### Access-gated delivery

Offline implementation must continue without Avito credentials. Until authorized access exists, the system may prepare and validate the feed artifact and report PREPARED / NOT_SUBMITTED / NOT_PUBLISHED. It must not simulate successful submission, bypass authentication, borrow credentials or use browser automation as an unofficial publication API. XML validity does not prove moderation acceptance or publication.

### Current evidence and status

- Durable batch generation and inventory intake are integrated in [PR #379](https://github.com/geelylearning-droid/Avito/pull/379); current head and CI status are tracked in [ROADMAP.md](ROADMAP.md). PR #369 and PR #371 are predecessor work consolidated into this candidate; #379 is not merged or deployed.
- Earlier batch PRs #364 and #368 and roadmap PR #366 were closed unmerged after their changes were consolidated or superseded.
- CSV/XLSX apartment inventory intake from predecessor [PR #371](https://github.com/geelylearning-droid/Avito/pull/371) is included in the #379 integration candidate: up to 500 apartments per file, stable external lot identity, original artifact SHA-256, source/cell evidence, row-level errors, repeat-import identity resolution, idempotent identical-file handling and selective changed-lot regeneration. XLSX formulas are never executed; cached values are separately evidenced. First visible sheet only; other sheets are reported. See the current #379 checkpoint above. DOCX/RTF passport intake is not a substitute for XLSX apartment inventory import.
- Local XML v3 construction and category/schema-driven validation are implemented in #380; batch-level read-only preview from persisted drafts is implemented in #392. This does not establish live provider acceptance. Verify the official real-estate feed contract before any upload; see [AVITO_REALTY_XML_FEED_CONTRACT.md](audits/AVITO_REALTY_XML_FEED_CONTRACT.md).
- Feed hosting and authorized publication are not implemented. No Avito agency-account/API authorization has been verified.

### Acceptance gates

- Synthetic 1-, 3- and 500-lot runs complete through the existing copywriter without cross-lot fact leakage.
- Batch restart and retries do not duplicate completed content versions; every lot has a visible terminal or in-progress state.
- CSV/XLSX inventory import preserves stable IDs and source provenance and reports row-specific errors; XLSX formulas are not executed and cached values remain candidates requiring freshness review.
- XML output is deterministic, escaped, schema/business-rule validated, uses stable publication IDs and reachable photo URLs.
- Each feed snapshot is immutable and served through a stable, access-controlled HTTPS URL.
- Item-level platform outcomes are persisted separately from local feed preparation; no batch-level success is presented as proof every listing was published.
- Live Autoload acceptance is a separate access-gated criterion requiring the owner's actual agency account and explicit authorization.

---

**Status:** working baseline for decomposition and targeted research.  
**Verified code checkpoint:** `1f37b7a409a3db21154a42adbae5af94d67b3c9f` (CI run [50664451504](https://github.com/geelylearning-droid/Avito/actions/runs/50664451504): repository sanity, TypeScript and full test job passed; Security scan [50664451488](https://github.com/geelylearning-droid/Avito/actions/runs/50664451488) passed); confirm the live main head at the start of each cycle. Editorial acceptance now penalizes omissions only for trusted required facts actually available to the generator; missing mandatory passport facts remain separate readiness blockers and incomplete fixtures remain `NEEDS_DATA`.  
**Purpose:** identify the minimum complete owner journey, map it to existing implementation, and commission GitHub research only where it can change an implementation decision.

## 1. Product outcome

The first release is a working owner-operated workflow for new-build listings:

1. Owner supplies ЖК materials and corrections.
2. Passport Builder structures them into a reusable, versioned ЖК passport.
3. Passport Builder produces a separate Complex Marketing Profile: product understanding, characteristic-to-benefit mappings, nearby infrastructure/accessibility, positioning and evidence-linked USP hypotheses.
4. Owner selects the exact apartment/lot and construction stage.
5. Listing Studio combines the versioned passport/profile, exact lot facts, owner context, buyer/JTBD reasoning and the editorial knowledge library.
6. The system generates one strong, ready-to-use Avito listing with a concrete value proposition and exactly one final CTA inviting the buyer to request the exact owner-selected deliverable attached to the current passport version in Avito chat.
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
- Strong grounded value proposition and owner-selected lead-magnet CTA bound to the current passport version; missing selection keeps the draft NOT_READY but does not block editing/export.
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
| C. Complex Marketing Profile | Convert supplied facts into product understanding, advantages, positioning and USP hypotheses | Version-bound deterministic profile is visible in Passport workspace and passed to the existing single-call copywriter; apartment-level interpretations retain source references | Implemented (repository; semantic breadth intentionally bounded) | Existing preview/handoff plus tested layout, room-area, storage and balcony/loggia/terrace mappings; every interpretation links to source facts and excludes absent/non-positive values. Further expansion only for a demonstrated gap; route enrichment remains optional |
| D. Location/accessibility | Include relevant nearby parks, schools, kindergartens, healthcare, shops and transport with real pedestrian metrics | Builder accepts nearby destinations and route basis; no route lookup/persistence/UI integration demonstrated | Partial | Owner-provided walking data is structured as supplied; any calculated metric comes from a pedestrian route; no straight-line-to-walk-time conversion |
| E. Buyer/JTBD synthesis | Infer a small, evidence-labelled set of buyer tasks, pains, objections and relevant arguments | Buyer Brief/JTBD types and copywriter context exist; canonical skills and market context exist | Partial | Useful buyer reasoning is generated without mandatory long form; hypotheses separated from observed statements; linked only to admissible property facts |
| F. Listing generation | One commercially persuasive, fact-grounded new-build listing | Passport adapter, AI Copywriter, content pipeline, context-aware angle selection, editorial references | Implemented (repository); live model quality unverified | Representative fixtures produce a specific title/opening, one coherent buyer argument, no invented facts and one CTA for the exact owner-selected lead magnet |
| G. Editorial quality | Catch weak, generic, repetitive, contradictory or unsupported copy without blocking owner use | Copy Critic, New Build Acceptance, editorial skill/reference library | Implemented as diagnostics | Quality rubric catches material defects; diagnostics remain advisory and never gate editing/export |
| H. Edit and version | Owner edits and saves without losing exact source/lot/stage context | Content Studio store, immutable content versions, edit-save/history | Implemented (repository) | Edited successor retains passport/lot/stage and structured characteristics; historical versions remain available |
| I. Export | Transfer title, description and structured characteristics to Avito; download an editable DOCX package | Version-bound copy actions plus server-generated DOCX from the visible editor fields | Implemented (repository); browser download behavior unverified | Owner can copy fields or download DOCX from current and historical versions, including visible unsaved edits; no approval/readiness permit |
| J. Unified user journey | Clear passport-first flow from intake to ready listing and export | Single Content Studio server with inline HTML UI and routes; HTTP/workflow tests exist, but no browser automation harness is installed | Unverified (deferred, not a repository blocker) | A low-friction owner-friendly browser review when an appropriate route becomes available; no owner setup, paid hosting or new browser dependency as a prerequisite |
| K. Security and persistence | Protect data, credentials, authorization and immutable lineage | Basic auth, PostgreSQL stores, migrations, security scan, disposable PostgreSQL integration fixtures | Repository checks exist; production operations unverified | Relevant auth/isolation and data-integrity checks pass; no secret exposure; production/browser claims remain separately labelled |

### Export behavior — DOCX

The current and reopened listing cards offer a server-generated editable DOCX download. The file is assembled from the title, description and structured characteristics visible in that exact card. Unsaved editor changes are included in the download; exporting does not silently create or modify a content version. Clipboard export remains available. PDF and XLSX are outside the MVP.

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
| A. Document intake | Are any unsupported owner formats materially required for first use? | DOCX/RTF extractors, artifact store, mapping suggestions | PDF/PPT/image extraction only if a real MVP input case is missing; XLSX inventory intake is now implemented | Do not add another parser if DOCX/RTF + manual input cover the MVP |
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
3. **The deterministic synthetic demo now follows the owner-managed presentation contract.** Its nine variants offer one final Avito-chat CTA for the detailed ЖК presentation, without fabricated presentation contents, delivery timing or fake asset-readiness metadata. Synthetic New Build Acceptance correctly remains `NEEDS_DATA`.
4. **The OpenAI prompt now has one canonical NEW_BUILD CTA policy.** Specialist skills reference it instead of restating it; the conflicting bare-CTA rule and the overly broad all-selling-listings scope are removed. Regression coverage requires one policy and keeps resale/rental outside the new-build-only CTA rule.
5. **Browser/operator acceptance remains unverified but deferred, not blocking.** The owner has no local workstation and does not want paid or expiring hosting; do not ask for technical setup or add a browser framework merely to close this evidence gap.
6. **No need to expand analytics, CRM, publication automation or promotion to complete the first listing workflow.**

## 7. Priority order

Priority is based on user-visible output quality and dependencies:

1. **E/F — Audit the existing generator against the synthetic quality benchmark.** Check headline/hook specificity, buyer-specific value, JTBD, fact integrity, editorial clarity and the owner-selected lead-magnet CTA. Fix only the highest-impact demonstrated weakness using the existing pipeline.
2. **C/D — Advance Passport Builder product intelligence** only where a demonstrated buyer-relevant gap exists; keep nearby walking metrics source-backed and avoid unnecessary routing infrastructure.
3. **J — Browser/operator acceptance is deferred, not a blocker** for repository-first development. Do not require owner setup, paid hosting or a new browser framework.
4. **K/H/I — Close only material security, persistence, version and export defects demonstrated by repository evidence.**
5. **Real-material acceptance** is a later validation once a low-friction path and representative inputs are available; synthetic fixtures remain sufficient for ongoing repository work.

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
The deterministic apartment-level profile slice is complete and verified in `f50f0fe955abaed9506606b057d63a47b72faee0`. The synthetic presentation CTA contract is aligned, and the OpenAI prompt now expresses it through one canonical NEW_BUILD policy. The prompt consolidation is verified at `4fbe2be2ca2232b612d25ad1d3a5147f72c0aed1`; CI passed 1,294 tests with 1 skipped, and Security scan passed. The prompt is 2,230 characters shorter than before this cleanup; mocked-request tests verify one policy, no contradictory bare-CTA instruction and no all-listings scope.

**Current next action — E/F (generator quality):** run the existing three-scenario synthetic benchmark against the approved rubric. Identify the first material weakness in headline/hook, buyer-specific argument, JTBD, factual integrity or readability; improve it through the existing pipeline and add a focused regression. Do not add a second scoring engine, browser framework, live model call or new lead-magnet subsystem.
