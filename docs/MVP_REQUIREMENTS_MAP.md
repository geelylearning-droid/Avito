# Content Studio MVP — requirements and implementation map

**Status:** active working decomposition for the owner journey; PR #353 remains open and unmerged.  
**Verified main checkpoint:** `71c8fa482b2f11d26ae790804b29b145150795e1` (PR #348 merged and deployed). **Latest verified PR #353 code checkpoint:** `410786200effa4522cf0d6a5367125563139e4ce`; TypeScript, 1,419 tests (1 skipped, 0 failed), repository sanity and secret scan (`50915753068` / `50915753077`) passed. The total lot sale price remains in Avito's structured price field, not the ad title or description; copy acceptance blocks price repetition while preserving structured price for buyer-budget analysis. The new-build copy acceptance now explicitly rejects CTAs that route the buyer to WhatsApp, Telegram, Viber or Signal; requesting the owner-managed presentation must stay within the Avito chat. The optional server-side HeiGIT flow now geocodes a project, discovers nearby POIs, calculates pedestrian-route metrics, and persists each observation with source/evidence lineage into the same immutable passport version. The existing marketing-profile builder automatically consumes fresh MAP_PROVIDER observations as evidence-linked candidate inputs; the existing single copywriter call receives the resulting profile. Cache reuse now requires a complete fresh POI observation; rejected/missing walking metrics trigger refresh instead of a false cache hit. All provider HTTP behavior is mocked in tests; no live provider request or credential was used. The stable permitted live-site smoke (`50897829508`) resolved all three baseline identities and produced 12 COMPLEX-scoped facts; across baseline runs, 22–25 fetched pages contained zero structured subject entities or hierarchy relations. Name-only discovery remains safely `NEEDS_SOURCE_URL`; a second source cohort was blocked by robots/TLS and was not bypassed. PR #353 remains unmerged until explicit owner approval because `main` auto-deploys. Editorial acceptance penalizes omissions only for trusted required facts actually available to the generator; missing mandatory passport facts remain separate readiness blockers and incomplete fixtures remain `NEEDS_DATA`.  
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
| A. Input and artifacts | Owner supplies project materials or one public project URL without retyping facts or mapping every page | DOCX/RTF extractors and artifact storage; one-input URL intake creates a DRAFT; JSON-LD and Microdata explicit complex→building→lot links create subjects; matching discovered pages are assigned by normalized entity ID; name-only discovery unavailable | Partial — both structured hierarchy paths are end-to-end in fixtures; representative live-source acceptance remains incomplete | A permitted URL or licensed name resolver creates a useful versioned passport; explicit hierarchy and page identity are preserved across structured formats; ambiguity remains an exception |
| B. ЖК passport | Structured, versioned project/building/lot facts with provenance and scope | `property-passport` domain, PostgreSQL store, fact review/applicability, subject addition, immutable snapshots | Implemented (repository) | Owner can create/reopen/extend passport; no fact scope leakage; snapshot lineage survives restart fixture |
| C. Complex Marketing Profile | Convert supplied facts into product understanding, advantages, positioning and USP hypotheses | Version-bound deterministic profile is visible in Passport workspace and passed to the existing single-call copywriter; apartment-level interpretations retain source references; fresh passport POI/route facts are consumed automatically | Implemented (repository; semantic breadth intentionally bounded) | Existing preview/handoff plus tested mappings and source-linked POI interpretations; keep candidate status distinct from verified public facts. Further expansion only for a demonstrated gap |
| D. Location/accessibility | Include relevant nearby parks, schools, kindergartens, healthcare, shops and transport with real pedestrian metrics | Optional HeiGIT server integration geocodes the ЖК, discovers POIs, calculates foot-walking matrix metrics, stores source/evidence facts in the same passport version and feeds the existing marketing-profile builder; complete fresh cache is reused | Implemented (repository; live provider/browser acceptance unverified) | Keep all map observations as CANDIDATE until owner review; provider absence/failure must not block passport intake; no straight-line-to-walk-time conversion; live credentials/provider calls remain unconfigured and unverified |
| E. Buyer/JTBD synthesis | Infer a small, evidence-labelled set of buyer tasks, pains, objections and relevant arguments | Buyer Brief/JTBD types and copywriter context exist; PR #353 extends the existing marketing profile with passport-linked hypotheses and hooks | Partial — first deterministic hypothesis layer proposed in unmerged PR #353 | Useful buyer reasoning is generated without mandatory long form; hypotheses separated from observed statements; linked only to admissible property facts; observed buyer voice still requires authorized CRM/interview/owner-supplied/licensed data |
| F. Listing generation | One commercially persuasive, fact-grounded new-build listing | Passport adapter, AI Copywriter, content pipeline, context-aware angle selection, editorial references | Implemented (repository); live model quality unverified | Representative fixtures produce a specific title/opening, one coherent buyer argument, no invented facts and one mandatory presentation CTA |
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
3. **The deterministic synthetic demo now follows the owner-managed presentation contract.** Its nine variants offer one final Avito-chat CTA for the detailed ЖК presentation, without fabricated presentation contents, delivery timing or fake asset-readiness metadata. Synthetic New Build Acceptance correctly remains `NEEDS_DATA`.
4. **The OpenAI prompt now has one canonical NEW_BUILD CTA policy.** Specialist skills reference it instead of restating it; the conflicting bare-CTA rule and the overly broad all-selling-listings scope are removed. Regression coverage requires one policy and keeps resale/rental outside the new-build-only CTA rule.
5. **Browser/operator acceptance remains unverified but deferred, not blocking.** The owner has no local workstation and does not want paid or expiring hosting; do not ask for technical setup or add a browser framework merely to close this evidence gap.
6. **No need to expand analytics, CRM, publication automation or promotion to complete the first listing workflow.**

## 7. Priority order

Priority is based on user-visible output quality and dependencies:

1. **A2 — Validate evidence-backed hierarchy against representative developer sources.** JSON-LD and Microdata complex→building→lot subject creation and page-to-subject fact scoping are implemented and covered by disposable-PostgreSQL HTTP integration. Pages containing one matched building and one matched lot now assign each scope independently; multiple matches within the same scope remain unassigned. Repeated structured IDs with conflicting identity data are quarantined before relationship resolution. Next verify real-world canonical identity references without weakening fail-closed behavior. Do not infer hierarchy from proximity or page labels. Keep name-only discovery deferred until a permitted source is verified.
2. **C/D — Passport Builder intelligence and nearby infrastructure handoff are implemented in the repository.** Do not add another route provider or manual manager step; only fix a demonstrated data-lineage/cache defect or verify a permitted live-provider scenario when authorized.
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
The E/F generator-quality cycle has been exercised by the existing three-scenario, six-applicable-draft synthetic benchmark. At PR head `e1c5e1998cf3961b460859e08bb5163bcd13cb1d`, the suite verifies differentiated buyer arguments, title/first-screen proof, exact complex/lot/floor facts, used-fact lineage, one final detailed-presentation CTA, no unsupported financial claims, PASS for applicable angles, and at least 9/10 editorial score with HOOK/JTBD/LEAD_MAGNET each 2/2. This is deterministic fixture evidence, not live OpenAI quality or conversion evidence.

The next demonstrated C/D defect was invalid pedestrian metrics entering the Complex Marketing Profile. P1.79 now accepts only finite, strictly positive walking times/distances, falls back to a valid distance when time is invalid, and emits the existing missing-metric diagnostic. It does not add a route provider or infer travel time.

**Latest C/D completion:** the optional server-side HeiGIT path now runs inside passport intake when `HEIGIT_API_KEY` is configured. It performs strict project geocoding in the requested city/country, bounded POI discovery (1.5 km default, at most 20 destinations), and one batched `foot-walking` distance/duration matrix. It rejects ambiguous geocoding, ignores unnamed/unmapped POIs, and omits destinations for which no pedestrian route is returned. Each observation is persisted as source-linked `CANDIDATE` facts in the same immutable passport version; `buildComplexMarketingProfile` automatically consumes fresh observations and passes the profile through the existing copywriter path. Complete fresh POI observations are cached; incomplete/rejected metric sets trigger refresh. Provider absence/failure does not block passport intake. Mocked HTTP and application tests cover enrichment, cache reuse, rejected-metric refresh and provider failure. No live provider request or credential was used. Do not add another routing provider, manager input or a new handoff layer.

A2 live hierarchy acceptance is deferred. The permitted baseline cohort (Облака, Дом 48, Эклипс) resolved all three identities and produced 12 COMPLEX-scoped facts; across repeated runs 22–25 pages contained zero structured subject entities or relations. The second cohort was blocked by robots/TLS and was not bypassed. This is source availability, not a demonstrated parser defect. Keep fail-closed behavior; resume only when a permitted official page publishes explicit structured hierarchy.
