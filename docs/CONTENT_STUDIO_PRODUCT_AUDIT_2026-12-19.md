# Content Studio product audit — historical snapshot (2026-12-19)

> **Snapshot, not a live backlog.** This audit records findings at a point in time and includes earlier gaps that may since have been addressed. Do not treat every historical P0/P1 item as open. Current priorities and status are maintained in [Project context](PROJECT_CONTEXT.md) and [Roadmap](ROADMAP.md).

## Executive conclusion

The repository contains a substantial technical foundation for a new-build AI copywriting workflow. It is not yet a proven, frictionless manager-facing product. The main gap is not another generator or another critic: it is the continuity and usability of the operator journey.

**Product objective for the next slice:** a manager can open one property passport, confirm the facts that matter, review a system-prepared grounded draft, resolve factual issues, edit only when needed, rerun the same checks, and export/copy a clearly marked draft — without switching intake flows or taking responsibility for marketing experiments.

No claim of live model quality, publication readiness, conversion lift or time savings is justified until operator acceptance with representative source-backed material.

## What already exists

1. **Passport intake and evidence workflow**
   - Create/open a passport, upload DOCX, extract document fragments, map fragments to subjects/fact keys, preserve them as candidates, review facts and evidence, maintain immutable versions and explicit applicability relations.
   - The collector can ingest registered developer sources into a draft passport; extraction does not itself verify facts.
   - Passport-backed generation loads the latest version and selected lot, and passes only eligible facts into the existing copywriting path.

2. **Existing copywriting and review pipeline**
   - `generateNewBuildVariantsFromLatestPassport` reuses `createReviewedVariants`.
   - The pipeline generates variants, runs Copy Critic and the new-build acceptance gate, and binds claims to provenance.
   - Buyer Brief is already passed into the same copywriter path.
   - The Content Studio UI can display generated variants, strategy, used facts, critique and acceptance report. Internal alternatives are generation material, not a manager A/B-testing assignment; the manager should not be asked to rank them by expected conversion.

3. **Supporting capabilities**
   - Photo Intelligence, new-build gallery planning, duplicate detection, media rights metadata, lead-magnet readiness checks, draft history and experiment infrastructure exist in varying degrees.
   - These are useful supporting capabilities, but they should not compete with the primary listing workflow in the initial operator experience.

## Product gaps found in the current implementation

### P0 — The main workflow is split across two intake paths

The UI exposes a general manual listing form routed through `POST /api/draft`, and a separate passport-backed generation flow routed through `POST /api/property-passport/draft`. The latter is the stronger path for new-builds because it uses the versioned passport and selected lot. The two paths coexist in one large page and make it unclear which is canonical.

**Decision:** for NEW_BUILD, the passport-backed flow is the canonical path. Keep the general form only for market types that do not yet have an equivalent passport workflow, or clearly label it as a limited/manual fallback. Do not build another intake or generator.

### P0 — Generation result is not yet a complete editing loop

The passport generation section renders generated text and diagnostics, but the documented workflow does not provide a complete production-grade cycle of edit → rerun the real critic/acceptance pipeline → compare before/after → save the accepted revision. The generic manual editing path creates REVIEW and explicitly does not automatically re-run all checks. A synthetic-only edit-review endpoint is not a substitute for this live passport-backed loop.

**Decision:** make edit/review/revision the next implementation slice. Every edited text must be rechecked against the same immutable passport version and selected lot. An edit invalidates the previous PASS result until re-review succeeds.

### P0 — The page is organized around accumulated features, not the manager's task

The page starts with saved objects/history and experiment panels, while the passport workspace and passport-based generation appear much further down. Photo analysis, manual title/description experiment controls, analytics and feedback panels add further cognitive load. Experiment setup and metric entry are system responsibilities, not manager tasks.

**Decision:** reorganize the existing UI around one primary path:
1. Select/create passport.
2. Review facts and missing evidence.
3. Select lot and buyer brief.
4. Generate.
5. Review and edit.
6. Recheck and accept draft.
7. Copy/export.

Move experiments, financial analytics, history details and advanced media tools behind secondary sections. Do not remove working capabilities merely to simplify the first screen.

### P1 — Persistence and model execution are environment-dependent

- Passport creation, passport-backed generation and durable history require PostgreSQL.
- Generation requires a server-side OpenAI API key.
- The current project has not completed browser/operator acceptance in a configured environment.
- Live OpenAI output has not been evaluated in this project turn.

**Decision:** distinguish a configured operator environment from a deterministic local demo. Do not call the product end-to-end operational until the manager can complete the journey in the actual configured environment. No live API request or paid model usage is authorized by this audit.

### P1 — Input coverage is intentionally incomplete

The current documented document path supports DOCX; PDF/OCR and XLSX extraction are not implemented. Uploaded media is processed in the current session and is not a durable media archive.

**Decision:** do not expand ingestion formats yet. First make the DOCX/manual fact-review path reliable and usable. Add formats only when they remove a demonstrated blocker in the operator workflow.

### P1 — Supporting features need stricter placement

Lead magnets, CTA and media planning should influence the listing only when their evidence and operational readiness are real. Synthetic fixtures and boolean declarations are not proof that a deliverable exists or can be sent. The existing operational lead-magnet contract is a useful control, but it should not become a second asset registry or distract from the core copy workflow.

**Decision:** show a CTA/lead magnet only when the existing evidence contract proves the asset, rights, owner, validity and Avito-chat delivery readiness. Otherwise generate a compliant CTA without promising a nonexistent artifact.

## Product priority reset

### Build now

1. Canonical passport-backed NEW_BUILD flow.
2. One clear manager-facing page and primary navigation.
3. Fact review/readiness summary that explains exactly why generation is blocked.
4. Generate three genuinely distinct variants through the existing pipeline.
5. Edit → re-review → save revision against the same passport version.
6. Clear final states: draft, needs review, blocked, accepted by operator. A software PASS is not publication approval.
7. Copy/export the accepted listing fields in a format ready for manual transfer to Avito.

### Keep, but do not expand now

- Passport provenance and applicability.
- Existing copywriting skills, Buyer Brief, Copy Critic and acceptance.
- Photo Intelligence and gallery planning, available as a secondary step.
- Existing persistence and draft history.
- Security and approval guardrails.

### Freeze for this product slice

- New ROMI/financial analytics modules.
- New CRM/Avito integrations and autonomous publication.
- New experiment engines or manager-facing experiment dashboards.
- Manager-led A/B-test setup, variant assignment, manual metric entry, statistical interpretation or conversion-winner selection.
- New lead-magnet registries, presentation generation or media storage systems.
- New abstractions that do not close a named operator workflow gap.

Existing capabilities remain in the repository; this is a sequencing decision, not a deletion plan.

## Acceptance criteria for the next product milestone

A manager must be able to complete the following with one representative, source-backed new-build lot:

- Open the correct passport and select the intended lot.
- See verified facts, candidate facts, conflicts and missing critical data without confusing their statuses.
- Understand why generation is available or blocked.
- Generate grounded candidate copy using only facts allowed for that lot and its explicit applicability relations.
- Present a clear system-prepared draft for manager review without requiring the manager to compare or rank marketing variants. Any editorial recommendation must be distinguished from measured conversion performance.
- See each material claim's provenance and meaningful critique findings.
- Edit a title or description and rerun the actual critic and acceptance gate.
- See the edited revision marked REVIEW until it passes the recheck.
- Save and reopen the resulting revision without losing its passport/version/lot linkage.
- Copy/export the title, structured characteristics and description separately.
- Understand that accepted content is still a draft and requires the responsible employee's publication approval.
- Complete the manager task without opening experiment setup, metric-entry or variant-ranking interfaces.

Measure the real task time and the number of manual corrections during operator acceptance. Do not substitute unit-test count or synthetic fixture score for these outcomes.

## Next implementation sequence

1. Audit and simplify the existing Content Studio screen without changing domain logic.
2. Connect passport generation output to an editable, persisted revision and a real re-review action.
3. Ensure review always references the exact passport version and selected lot used for generation.
4. Add a final copy/export view that separates structured characteristics from free description and prevents accidental characteristic duplication.
5. Conduct browser/operator acceptance with a synthetic fixture first, then repeat with user-supplied verified material when available.

**Definition of done:** the manager can complete and accept a usable draft in one coherent workflow. More analytics, automation or test coverage is not a substitute.


## Implementation progress — 2026-12-19

- The passport workspace was moved to the first screen immediately below the Content Studio header. A short three-step navigation now links to passport intake, fact review and passport-backed generation. The general listing form is explicitly presented as an alternative path, not the primary new-build workflow.
- Removed the manager-facing title/description experiment consoles, JSON candidate/metric entry and generated-variant comparison panel from the UI. Existing experiment APIs and stores remain in the codebase for future system-managed orchestration; they are not a manager workflow.
- Reduced first-screen clutter in the passport workspace: recent passports remain the primary reopen path, manual ID lookup is collapsed, and lead-magnet setup is collapsed as an optional action rather than a required stage.
- Passport-generated variants are now editable in place. The edit action submits the original version ID, exact passport version, selected lot and editorial angle.
- The generation response now exposes verified structured characteristics separately from free text. The result view provides independent copy controls for structured characteristics, title and description, so managers do not have to reconstruct the Avito fields from one combined text block.
- The new `POST /api/property-passport/review-edit` path verifies the immutable passport version and source draft linkage, rebuilds the same verified-fact input, reruns the existing `createReviewedVariants` pipeline (Copy Critic + New Build Acceptance) without making a second model-generation request, and saves the result as a new content version. The prior version remains intact; publication is never triggered.
- Initial passport-generated drafts now retain selected lot and construction-stage metadata needed for subsequent review. Existing drafts without the newer selected-lot metadata remain reviewable when their property ID and passport/version linkage match.
- This is implementation progress, not operator acceptance. The new path still requires a configured database and a browser-level acceptance pass. No live OpenAI request was made.
- GitHub Actions did not report a run for these direct main-branch commits. The linked GitHub integration creates commits with a token that does not trigger Actions; therefore typecheck/test status for these commits is **not verified**. Do not interpret absence of a run as success.

### Remaining next steps

1. Complete browser/operator acceptance in a configured environment: create/open a passport, confirm facts, generate from a selected lot, edit/re-review, reopen the saved revision, and record a manager decision.
2. Verify migration 0059 on the actual Content Studio database and confirm that the history and operator-decision states survive a server restart.
3. Record only observed usability or workflow blockers; do not expand into analytics, CRM, bulk publishing, or speculative modules.


## Version reopening and operator acceptance — implementation

- Saved passport-backed versions can be reopened in the passport editor only when their original passport version is still the current version and the linked lot still exists. The editor restores the selected lot and construction stage; edits are rechecked through the existing pipeline and saved as a new immutable content version.
- Each saved version now exposes three distinct states: editorial compliance, New Build Acceptance, and human operator decision. Selecting a primary version or recording that it was applied to an Avito listing is not treated as human approval.
- The New Build Acceptance report is persisted in the content version's generator metadata for both initial passport generation and passport re-review. A generic history edit invalidates the stored acceptance report because it has not rerun the critic.
- Human decisions are append-only records in `content_operator_reviews`. Approval is rejected server-side unless editorial compliance is `PASSED` and New Build Acceptance is `READY` with no hard blockers. `REJECTED` and `NEEDS_CHANGES` decisions remain available for any version.
- Migration required: `migrations/0059_content_operator_reviews.sql`. Existing deployments must apply it before loading history or saving operator decisions.
- This remains an implementation change, not browser/operator acceptance. No live OpenAI request or publication was performed.


## Operator review usability refinement

- Replaced sequential browser `prompt()` dialogs for manager decisions with an inline review form inside the selected history card. The form shows the chosen decision, collects a reason and reviewer label together, validates the same minimum lengths as the API, and can be cancelled before saving.
- The reviewer label is explicitly described as an entered label, not identity verification. The server-side append-only record and approval gates are unchanged.
- The embedded browser script was syntax-parsed after the change. This is a narrow static check only; it does not count as a browser acceptance run.
- Remaining acceptance is still real browser use against a configured PostgreSQL-backed Content Studio. No live OpenAI request, external service deployment, or Avito publication was performed.


## Operating-policy addendum — no owner-side environment (2026-12-19)

The owner has no computer or local development environment and does not want paid or expiring hosting. This is a hard operating constraint, not a temporary setup task.

- Render and other paid/trial hosting are not prerequisites and must not be reintroduced unless the owner explicitly changes this decision.
- Do not ask the owner to run local commands, provision PostgreSQL, configure secrets, or perform technical acceptance.
- The implementation items above that are already present in the repository remain code-level implementation; browser usability, durable PostgreSQL persistence, live OpenAI output and real listing acceptance remain explicitly unverified and deferred.
- Continue with work that can be delivered and checked in the repository and its existing GitHub Actions: simplify the manager journey, improve deterministic synthetic examples without weakening factual gates, improve copy/export, strengthen fact-to-claim traceability, and fix concrete defects.
- Do not treat deferred runtime verification as a reason to stop product development or as the next action assigned to the owner.
- Existing direct-main commits do not automatically imply CI success. Use a CI run when available and report its actual state; never infer success from the absence of a run.


## Pre-generation passport readiness — implementation

- Added a read-only readiness endpoint that loads the latest passport version and reuses the same `preparePassportNewBuildCopywriterInput` preflight as generation.
- The manager-facing panel refreshes when the selected apartment or construction stage changes. It shows the exact passport version, selected lot, count of trusted facts passed to the copywriter, intake status, blocking issues and review warnings.
- A hard-blocked lot disables the generation action before an OpenAI request can be made. REVIEW warnings remain visible but do not silently become blockers.
- The endpoint does not initialize or call the model and does not incur API usage. The generation endpoint still repeats the mandatory server-side checks; the panel is explanatory, not an authorization bypass.
- Repository implementation only; browser rendering and PostgreSQL runtime behavior remain unverified under the current no-hosting constraint.


## Version-specific edit, review and export continuity — repository verification update (2026-12-19)

- The passport-backed edit/re-review path now preserves the exact source passport snapshot, lot and construction stage for both newly generated cards and versions reopened from history.
- Reopened versions restore their own structured characteristics, export status and manager-decision state. Separate copy actions are available for title, description and characteristics, plus copy-all.
- Unsaved title/description edits cannot be copied as reviewed output; the saved baseline advances only after successful re-review and a new content version is created. Manager approval is always version-specific and never inherited by a successor.
- GitHub Actions run `50508318895` passed repository sanity, TypeScript and the full test suite for the history/edit/export continuity changes. Run `50508611023` also passed both CI jobs after the history characteristics copy action was added.
- These are repository-level guarantees. Browser interaction, clipboard behavior, durable PostgreSQL round-trip/restart and operator acceptance remain unverified and deferred; no live OpenAI request or Avito publication was performed.


## Status reconciliation — 2026-12-19

The earlier P0 findings above describe the state at the time of the initial audit and are not all still open. The canonical passport-first NEW_BUILD flow, passport-backed edit/re-review with immutable source context, history restoration, version-specific manager decision, and separate/copy-all Avito export controls have since been implemented. Repository-level verification for source-context restoration and export continuity passed in CI runs `50508318895` and `50508611023`; the latest documentation reconciliation passed `50509806253`.

The remaining definition-of-done gap is real operator acceptance in a configured environment: browser usability, PostgreSQL persistence across restart, and a manager completing the representative listing journey with source-backed material. No local or hosted runtime is available under the current operating constraints. Do not treat the absence of that runtime as a reason to expand scope or claim end-to-end acceptance.


## Roadmap reconciliation — Content Studio MVP 1.0 is the active objective (2026-12-19)

The active release target is the manager-facing NEW_BUILD Content Studio MVP, not the wider agency analytics / ROMI roadmap. The authoritative scope, completion gates and next-priority rule are now in `docs/ROADMAP.md` under **Current development priority — Content Studio MVP 1.0**. Older P0–P4 economic workstream language in this audit is historical context and does not override that release priority.

The core product capabilities already exist in the repository: passport create/open and DOCX/manual fact intake; scoped fact review/applicability; selected-lot readiness; Buyer Brief/JTBD; three-angle generation through the existing AI COPYWRITER; Copy Critic and New Build Acceptance; passport-bound edit/re-review; immutable version history; version-scoped manager decisions; and Avito-ready title/description/structured-characteristics export. Several of the latest changes were narrow state-isolation safeguards. They improve correctness but are not themselves meaningful MVP progress and must not become an open-ended workstream.

**Current product status: substantial implementation, MVP operator usability not yet accepted.** The next development cycle must audit and simplify the actual manager-facing journey against the eight-step roadmap flow, identify the single largest user-visible friction or missing transition, and fix that as one coherent slice. Do not continue adding race-condition/status guards unless they close a concrete MVP blocker or prevent a high-impact data/approval/export error.

Repository CI and disposable PostgreSQL integration are useful verification. They do not prove browser usability, live model quality or real-world operator acceptance. Those remain explicitly deferred; they do not justify adding hosting or asking the owner to provision an environment.

## Saved passport discovery — operator journey

The primary passport workspace now includes a recent saved-passport selector backed by a read-only list API. Managers can reopen an existing ЖК by its name/city and latest version rather than retaining a UUID. The API reads only the latest immutable snapshot per passport and has bounded pagination; the existing ID input remains a fallback. The change is repository-level until browser and live PostgreSQL acceptance become available.

## Passport-first intake refinement

The initial create-passport action now presents only the two essential fields: ЖК name and city. Source title, building and lot references are preserved in a collapsed optional-details section, with the original field IDs and request wiring unchanged. This is a small usability reduction in the canonical NEW_BUILD path, not a change to passport validation or evidence rules. The source-level regression verifies that the optional fields remain available. Browser-level usability remains unverified.


## Latest manager-flow simplification — default to one working draft (2026-12-19)

The generation result previously expanded all three editorial variants into equal-weight cards. That forced the manager to process several alternatives even though marketing experimentation and winner selection belong to the system. The UI now puts the first system-ordered draft under **Черновик для проверки** and moves the remaining editorial alternatives into a collapsed optional section. The manager can continue by reviewing the working draft; opening or comparing the alternatives is not required. This is a presentation default only, not a conversion winner or evidence of better performance. All existing copy cards remain available, and no fact, acceptance, approval, version or export rule was relaxed. CI verification is pending.


## Developer website intake — first operator path

The passport creation flow can optionally register an official page for the specific ЖК as an `OFFICIAL_DEVELOPER` source. A collapsed workspace action runs bounded same-origin collection and saves an immutable successor DRAFT. The seed page is assigned to the ЖК; discovered pages are presented individually with the ЖК/building/lot targets that actually exist in this passport. The manager can leave uncertain pages unassigned.

Applying mappings uses a mapping-only pass: the seed is fetched only to rediscover links and is not re-persisted or re-added as facts; only explicitly selected pages contribute new artifacts and CANDIDATE facts. The server validates latest-version lineage, registered source origin and exact subject membership in the current ЖК. Mapping never verifies facts or approves the passport.

Repository implementation and focused source/fixture regressions are committed. CI run `50533212698` passed repository sanity, TypeScript and the full suite (1,182 passed, 1 skipped, 0 failed); security scan `50533212617` passed. Live PostgreSQL migration/application, browser acceptance, and a real authorized developer-site crawl remain unverified. Next: improve extraction fixtures for actual developer-site structures only after a real authorized sample is available.


## System-owned variant presentation — 2026-12-19

The synthetic operator walkthrough now follows the same low-cognitive-load rule as the passport-backed workflow: one primary draft is shown by default, while additional editorial variants remain available in a collapsed optional section. Editing and re-review still target the selected scenario and angle. The API continues to generate all three variants for system-side evaluation; the UI does not ask the manager to compare or select a conversion winner. This is presentation only, not a measured performance result. Synthetic lead-magnet evidence remains test-only and cannot satisfy production readiness.


## Passport inventory continuity — implementation update

The earlier audit's manager journey concern included the fact that a ЖК passport needed to represent more than the single optional building/lot entered at creation. The existing domain operation for adding subjects was not connected to the Content Studio interface. The operator can now extend an open DRAFT passport with another lot or building; the action is version-bound and updates the same working context. This closes the missing structural transition at repository level, not yet through real browser/operator acceptance.
