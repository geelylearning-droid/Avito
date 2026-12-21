# Project context — read this first

## Current verified checkpoint — 2026-12-21

- `main` contains the merged and deployed passport URL-intake engine from PR #348, merge commit `71c8fa482b2f11d26ae790804b29b145150795e1`. Its isolated live smoke covered ЖК «Облака», ЖК «Дом 48» and ЖК «Эклипс»: 5 assigned source pages, 12 CANDIDATE facts and 132 evidence excerpts. Name-only discovery remains safely `NEEDS_SOURCE_URL`; no compliant free nationwide ЖК-to-official-site source is verified.
- PR #353 remains **open and unmerged** on `feat/evidence-backed-buyer-intelligence`; latest verified head is `8d9835bbe26b66c33d564cc6d77aabdda8923cd5`. CI run `50893785319` passed TypeScript, 1,394 tests (1 skipped, 0 failed) and repository sanity; Security scan `50893785309` passed. Do not merge or deploy without explicit owner approval; `main` auto-deploys production.
- PR #353 includes the existing evidence-linked buyer-intelligence/profile path, the synthetic six-draft buyer-angle benchmark, and P1.79 validation of nearby pedestrian metrics. P1.79 rejects zero, negative, `NaN` and infinite walking times/distances as buyer-facing advantages; a valid distance remains usable when time is invalid.
- CI run [50876965405](https://github.com/geelylearning-droid/Avito/actions/runs/50876965405): TypeScript passed; 1,386 tests passed, 1 skipped, 0 failed; repository sanity passed. Security scan [50876965366](https://github.com/geelylearning-droid/Avito/actions/runs/50876965366) passed.
- The six applicable synthetic drafts pass the existing offline editorial contract: differentiated buyer arguments, exact lot/complex/floor facts, first-screen proof, fact trace, one final detailed-presentation CTA, no unsupported financial claims, and editorial score at least 9/10 with HOOK/JTBD/LEAD_MAGNET each 2/2. This is deterministic fixture evidence only, not live-model persuasion or conversion.
- The attempted P1.80 rule requiring the latest passport snapshot before saving an edit was reverted: historical listing versions must remain editable against their exact source snapshot. The route still validates passport/lot/stage/angle lineage against the original listing and creates an immutable successor; prior acceptance is cleared for the changed text.
- No live OpenAI request, paid API, production migration, merge or deployment was performed for PR #353. Browser/operator acceptance, production database operations, live-model quality, real-material acceptance, actual Avito placement and commercial impact remain unverified.
- Development stays on PR #353 until explicit merge approval. Keep the one-input workflow, avoid new manager steps and duplicate generators/critics, and do not add a route provider unless a concrete MVP need and permitted operational source are established.

## Historical repository checkpoint — 2026-12-20

- Current verified code checkpoint: `4fbe2be2ca2232b612d25ad1d3a5147f72c0aed1` ([commit](https://github.com/geelylearning-droid/Avito/commit/4fbe2be2ca2232b612d25ad1d3a5147f72c0aed1)). CI [50662280323](https://github.com/geelylearning-droid/Avito/actions/runs/50662280323) passed TypeScript and 1,294 tests (1 skipped); Security scan [50662280352](https://github.com/geelylearning-droid/Avito/actions/runs/50662280352) passed. The synthetic demo's nine variants use one final detailed-ЖК-presentation CTA without fabricated contents, SLA or asset-readiness metadata; synthetic New Build Acceptance remains `NEEDS_DATA`. The OpenAI prompt's CTA policy was consolidated to one NEW_BUILD-only source of truth, removing duplicated rules and a contradictory bare-CTA instruction; prompt length fell by 2,230 characters. This proves request wiring, not live-model output quality.
- The same disposable-PostgreSQL HTTP integration fixture now verifies version-bound subject addition: adding a lot to an existing building, adding a new building with its first lot, persisting all immutable snapshots, and rejecting a stale expected-version request with HTTP 409 without mutating the latest version. This is synthetic route/database evidence, not browser/operator acceptance.
- The synthetic presentation-backed listing now survives an actual Content Studio server-process restart against the same disposable PostgreSQL database. The restarted process recovers the edited successor, exact passport/lot/stage lineage, presentation attestation and structured Avito characteristics. This is not production database or browser/clipboard acceptance.
- Commit `f50f0fe955abaed9506606b057d63a47b72faee0` extends the existing Complex Marketing Profile with evidence-linked apartment insights for bedroom/kitchen area, recognized layouts, storage and balcony/loggia/terrace; zero, negative and absent facts do not create advantages. CI [50660575291](https://github.com/geelylearning-droid/Avito/actions/runs/50660575291) and Security scan [50660575404](https://github.com/geelylearning-droid/Avito/actions/runs/50660575404) passed. These are editorial interpretations, not proven demand or conversion claims.
- The latest generation UI fix keeps the action disabled until a passport, exact lot and construction stage (including explicit UNKNOWN) are selected; lot/stage changes and generation completion share the same availability rule. Changing the selected lot or stage invalidates pending generation responses, hides output for the previous selection and clears stale loading/error status. The primary draft card foregrounds editable copy and export actions; strategic reasoning is available but collapsed by default. Conflicting verified passport aliases that resolve to the same copywriter field block ambiguous output; identical values are deduplicated. Owner-document context truncation now preserves Unicode code-point boundaries. RTF three-cell label/value/unit rows are covered through the shared passport mapper, preserving the explicit unit and exact value-cell locator.
- DOCX suggestions cover existing passport fields for area, rooms, price, currency, apartment name/description, city, address, developer, complex/building description and address, and postal code. DOCX field recognition and mapping-item construction live in separate modules; RTF is handled by the isolated WASM extractor and shares the same passport artifact/mapping workflow with tests for exact labels, normalization, ambiguous labels, empty cells and ordinary text blocks. Batch application requires an explicitly selected passport subject and applies only matching-scope suggestions. The label, recognized unit and recognized source-status cells are context only; only the value cell can be mapped. Suggestions apply to exact inline paragraph label/value pairs, populated two-cell label/value rows and three-cell label/value/unit or label/value/source-status rows only when the label and trailing context are recognized. Inline labels are stripped from candidate values only after the server rechecks the exact field and scope; evidence retains the complete paragraph or table row. Source-status text is displayed but never treated as verification. Unknown trailing context and other multi-column rows remain unmapped; generic area/price/room labels require exact matches, and ambiguous building/lot targets remain explicit.
- Avito export is direct and owner-controlled: saved versions remain exportable after passport changes, and no compliance/readiness badge or approval state gates copy. Clipboard copy uses the modern Clipboard API with a legacy textarea fallback; real browser/Android WebView behavior remains unverified. Editorial notes are optional and collapsed; actual Avito placement remains manual.
- Passport-backed new-build generation requests only relevant editorial angles: FACT_FIRST always; LIFESTYLE only with trusted functional/layout evidence; INVESTMENT only with a trusted entry parameter and explicit investment Buyer Brief. Canonical passport feature keys pass the copywriter allowlist; generic copywriting retains the three-angle default. An end-to-end synthetic passport regression confirms an owner-occupier concern mentioning rent does not request INVESTMENT despite a current verified price, and unexpected model angles are filtered. One ranked primary draft remains foregrounded, alternatives stay collapsed.
- The passport workspace does not expose a separate manager approval action or confirmation panel. Immutable version history and data-integrity checks remain; the legacy approval endpoint is retained only for compatibility and is not part of the operator journey.
- The owner-selected presentation flow works from a DRAFT passport. Attaching the exact artifact and a concise buyer-benefit description is sufficient; no separate passport approval, rights-confirmation form, owner assignment or delivery SLA is required.
- Missing offers and optional media metadata are advisory, not generation/export gates. The detailed ЖК presentation CTA is mandatory regardless of attached asset metadata; a missing asset never blocks generation, editing, saving or export.
- Current stage: **late MVP implementation / repository verification**. Browser/operator acceptance, production database operations and real-material operator acceptance remain unverified. A synthetic disposable-PostgreSQL application-process restart is now verified in CI.
- Continue one coherent user-visible improvement at a time. The three-scenario synthetic benchmark has been manually reviewed against the approved rubric. Its highest-impact prompt gap was that first-screen lot orientation and buyer-specific proof could be split across separate angles; the existing OpenAI prompt now requires the exact ЖК, core unit parameters and a verified Buyer Brief feature to work together in the first 200 description characters, with a quantified buyer-relevant title when evidence exists. This is prompt-contract alignment only: canned fixtures and mocked requests do not establish live-model output quality. Browser/operator and clipboard acceptance remain deferred because the owner has no local workstation and paid/expiring hosting is excluded. Do not ask the owner to provision services or perform technical acceptance. Do not reopen approval gates, add another generator/critic, or expand CRM, publication automation, financial analytics or hosting.

## MVP evaluation-data policy — owner decision 2026-12-20

Real developer documents and live property data are **not prerequisites** for MVP development or repeatable generator-quality evaluation. Use internally consistent, explicitly SYNTHETIC property/passport fixtures as the primary test corpus. Vary property type, room count, price/area bands, layouts, construction stages, fact completeness/conflicts and buyer tasks so regressions are reproducible. Measure copy quality against the supplied facts and scenario rubric; synthetic fixtures are never production evidence, buyer research or proof of conversion.

Use public sources only when they materially improve a specific test need (for example, realistic document structure or publicly documented listing conventions). Label source, date and limitations; do not silently treat public discovery data as current verified lot inventory. Do not spend time collecting real properties merely to keep MVP work moving, and do not ask the owner for real materials to unblock repository-level development.

Live OpenAI generation quality, browser usability, live database persistence, actual Avito placement and conversion impact remain separate later validations. They must be reported honestly, but they do not prevent continued work on synthetic, repository-verifiable scenarios.

**Purpose:** This is the short operational briefing for continuing work on the Avito Content Studio project. Read this first at the start of a development cycle. It is intentionally concise and contains only current decisions, state and next priorities.

## Owner decision — one-input targeted ЖК research (2026-12-21)

The default new-build workflow begins with one ЖК name or public URL. Content Studio must research the project itself through permitted, relevant sources; optional owner documents enrich the result but are not prerequisites. Search must be buyer- and listing-led, not an exhaustive crawl.

The output is two linked layers: (1) a source-grounded factual passport; (2) a marketing profile with a small number of evidence-linked ICP/JTBD hypotheses, pains/objections, practical buyer benefits, hooks, positioning and lead-magnet fit. The full intended chain is **ЖК query → passport + marketing profile → ready listing → authorized publication**. Publication remains a later capability and is not implied by the passport research slice.

The research method is specified in `skills/avito-property-passport/references/TARGETED_JK_RESEARCH_PROTOCOL.md` and wired into the existing `skills/avito-property-passport/SKILL.md`. This is a specification milestone, not proof that the application already performs autonomous web discovery. Current developer-site collection still requires a pre-existing passport/source and explicit page assignments. The next implementation priority is to close that gap using existing safe fetch, immutable passport storage and profile hand-off. Do not add paid APIs, live model calls, a second profile store or a parallel agent framework.

## Product objective and owner decision — 2026-12-19

**First user:** the agency owner, working hands-on. The next operating model may add a person responsible for this process or move toward full automation; do not assume a multi-tenant SaaS or a large team workflow is required for the first release.

**First release outcome:** the owner supplies one ЖК name or public project URL (with optional supporting materials) and receives a fact-grounded, ready-to-publish Avito listing package: ЖК passport, exact lot characteristics, buyer/audience analysis, headline, description, CTA and a substantiated lead-magnet proposal. The system should do the collection, structuring, analysis and drafting itself wherever evidence and available integrations allow. Unknown facts and uncertain audience insights must remain visibly uncertain rather than being invented. "Ready" means content and structured fields are ready for placement; it does not mean the system has already published externally.

**North-star product:** an autonomous real-estate advertising operating system. It ingests source materials, builds and refreshes property passports, analyzes ICP/JTBD/pains and lead magnets, creates and manages listings at scale, publishes them through authorized platform capabilities, measures the full conversion funnel, runs valid experiments, learns which creative and media work, and optimizes listings, photos, promotion and budget—including pausing or scaling campaigns when evidence and guardrails permit.

The north-star is deliberately broader than the first release. Build it as staged, connected capabilities around the existing product core; do not collapse all future integrations and execution into the initial MVP.

## Canonical operator journey

1. Enter one ЖК name or public URL; the system discovers relevant permitted sources and creates/updates the passport and marketing profile. Optional source files enrich the result.
2. Inspect only material exceptions while the system preserves facts, provenance, scope, freshness and applicability.
3. Select the exact apartment and construction stage.
4. System synthesizes ICP/JTBD, buyer tasks, pains, objections and purchase scenarios from all supplied context and the canonical marketing skills. Buyer Brief is optional enrichment/correction, not a mandatory questionnaire.
5. Generate through the existing copywriter. The system selects one primary working draft; alternatives remain optional. Copy Critic and New Build Acceptance may provide editorial diagnostics, but they do not decide whether the owner may use the draft.
6. Edit when useful; saving creates an immutable successor version with the same passport/lot/stage lineage. Saving does not rerun automated checks or require the current passport snapshot.
7. Export title, description and structured characteristics for manual Avito placement. Export does not require manager approval, an acceptance score or a publication permit.
8. The owner decides what to publish and performs placement manually.

## Current implementation state

**Repository state: substantial implementation; complete browser/operator acceptance is not established.**

Implemented in the repository:
- Passport create/open, recent passport discovery, DOCX/RTF fact intake and source/provenance handling. The manager can add further buildings and apartments to an existing DRAFT passport; each addition creates a successor passport version.
- Fact review and applicability across complex/building/lot scopes. Managers can add allowlisted facts manually with an explicit provenance note; new observations remain CANDIDATE until separately reviewed.
- Developer-site collection with registered source, bounded same-origin crawl, explicit page-to-subject mapping and CANDIDATE facts; no automatic fact verification. This is a collector foundation, not yet the one-input autonomous research flow.
- Selected-lot readiness and Buyer Brief/JTBD evidence separation.
- Existing copywriter pipeline with Copy Critic and New Build Acceptance.
- Editing, immutable content versions, history and Avito-ready export. Manager decisions may be recorded as optional metadata, but are not part of the required operator journey.
- System-owned alternatives; one primary draft is the default manager experience.
- Focused CI and disposable PostgreSQL integration coverage for selected repository workflows.
- A collapsed, optional listing-analytics workspace is available in Content Studio. It calls the existing conversion-intelligence API, filters by complex/type/rooms/area/price per m²/total price, and displays only sufficiently supported matched associations; it is not a causal winner-ranking or live-data guarantee.
- The analytics workspace now includes per-listing descriptive diagnostics for impressions→views and views→contacts. A listing is compared with at least four peers matched by property type, complex, rooms, area band and relative price bands; rates require at least 100 impressions or 30 views. Traffic volume is displayed but not treated as a performance diagnosis because exposure duration/promotion differs. CRM qualification, viewing, reservation, deal and margin stages are not inferred by this view.

Do not infer that all these capabilities have passed a real browser journey or live agency acceptance. CI proves only the checks actually executed.

## Canonical editorial reference

The owner supplied three independent premium listing examples («Садовые кварталы», «Шагал», «Прайм Парк»). Their cross-reference synthesis is preserved in `skills/avito-real-estate-copywriting/references/PREMIUM_LISTING_DESCRIPTION_REFERENCE.md` and is required editorial guidance for classifying a property's value source, choosing evidence and argument order, translating layout into grounded use, separating lot/complex/location, stating limitations and offering an accountable next step. Reuse the method, never their facts or copy. These are editorial references, not conversion evidence. The «Садовые кварталы» source contains a 100/101 m² discrepancy, retained as a source-quality warning. New-build Avito copy must adapt the method to verified passport facts and a mobile-first CTA.

## Owner-supplied local market context

The dated Voronezh market research and its limitations are recorded in `docs/research/VORONEZH_MARKET_CONTEXT.md`. A compact version is injected into the live copywriter prompt as strategic context only; it is never property evidence or public listing copy. Treat the 10–18 million RUB segment as conditional on the selected lot's verified parameters, not a universal persona.

## Context synthesis contract

The system must use the full relevant context supplied by the owner; it must not reduce the task to passport facts alone or discard useful research because it is not a property characteristic.

Use the existing knowledge layers together, without conflating their authority:
- Owner-supplied source material, research, object context and explicit instructions are task context; preserve source and scope.
- Canonical copywriting, new-build, CTA, lead-magnet, headline and JTBD skills provide methods, constraints and decision heuristics; a skill is not proof of market demand.
- The versioned passport supplies the only admissible property claims and their provenance/scope/freshness.
- Prior ads and examples can teach structure, argument order, clarity and creative patterns. Do not copy their wording or transfer their facts to another object.
- A previous ad is a proven conversion winner only when performance is attributable to its exact active version and supported by valid denominators, cohort scope, dates and outcome evidence. Otherwise treat it as an editorial reference or hypothesis, not proof.
- Existing experiment and conversion-learning records may inform future creative decisions only at their actual evidence level and tested scope.

Uploaded DOCX and RTF owner materials are re-extracted from exact stored artifact bytes during passport-backed generation and forwarded as bounded, source-labelled strategic context. They may inform buyer hypotheses, market framing, objections and editorial patterns, but are explicitly non-authoritative for property claims; only allowlisted passport facts can substantiate those claims. Generated content retains artifact/source/hash references, not a duplicate of document text. The runtime includes at most eight newest DOCX/RTF artifacts and shares its 32,000-character budget across those sources so one large document cannot silently starve the rest; omitted/truncated files generate review diagnostics.

The system should synthesize a best-available ICP/JTBD/buyer analysis itself. The owner may enrich or correct it with specific buyer evidence, but must not be forced to complete a long Buyer Brief before receiving a useful draft. Keep reported buyer statements, observed actions, manager inferences and system hypotheses separate. Ask the owner only for missing information that materially blocks a safe or useful result.

## Non-negotiable product and safety rules

- No invented property facts. Unknown or unsupported information stays missing/NEEDS_DATA.
- Never transfer apartment-specific facts to the ЖК or another apartment.
- Every fact must retain provenance, scope, freshness and applicability.
- Preserve the exact passport snapshot, lot, construction stage and source-version lineage on every saved draft; historical versions remain editable and exportable.
- Edits create immutable successor versions without mandatory re-review or acceptance checks.
- Copy Critic and New Build Acceptance are optional editorial diagnostics, not permission states.
- Export is available for the current visible text and saved versions; no manager approval, freshness or publication permit is required.
- The owner decides whether and when to publish. The system owns internal creative generation and any future experiments.
- No live OpenAI/API spend, paid hosting, Render, Avito/CRM account access, autonomous publication or owner-side technical setup without explicit authorization.

## Product sequence and current priority

1. **Passport Builder A2 — complete structured subject identity:** JSON-LD and Microdata now support explicit complex → building → lot relationships. The one-input intake creates linked building/lot subjects, requires explicit unit identifiers, and assigns discovered pages only when their normalized entity IDs match; facts persist under the correct BUILDING/LOT scope. Cross-format/canonical identity edge cases and representative live-source acceptance remain open. Preserve the evidence-first contract; do not infer links from page position, URL wording or proximity. Name-only intake remains `NEEDS_SOURCE_URL` until a current, commercially permitted discovery source is verified; do not add a paid API or scrape search-engine internals.
2. **Ready-listing core (substantial implementation in repository; browser/operator acceptance outstanding):** system uses the passport, selected lot and buyer context → existing copywriter creates the listing package → owner can edit, save and export it. Editorial diagnostics are optional suggestions, not a release gate.
3. **Operational automation:** add an operator only if needed; make routine intake, passport refresh, listing preparation and quality checks repeatable without transferring technical work to the owner.
4. **Platform execution:** connect authorized Avito capabilities for bulk creation, publication, updates and moderation-aware lifecycle management. Keep approval, permissions, audit trail and rollback for external mutations.
5. **Performance learning:** integrate trustworthy listing-level funnel and qualified-lead outcomes; unify existing title/description/photo experiment capabilities; distinguish observation, matched comparisons and randomized experiments.
6. **Autonomous optimization:** recommend and, within explicit limits, execute creative/media changes, promotion allocation, scaling and pausing. Financially material actions require budget caps, evidence thresholds, audit logs, rollback and configurable autonomy.

**Current repository priority:** validate the completed JSON-LD/Microdata hierarchy against representative permitted developer sources, especially canonical IDs and mixed-scope pages; disposable-PostgreSQL HTTP tests now cover both formats and independently map building and lot facts from one page. Then continue closing requirement J through the passport-first journey: exact lot/stage → generation → edit/save/history → export. The current package scripts and development dependencies contain no browser automation harness; existing UI regressions inspect inline source and HTTP tests exercise server routes, so neither proves browser interaction or clipboard behavior. First assess the smallest credible browser-acceptance route without introducing paid hosting, owner-side setup or a second test framework unnecessarily. Existing analytics/experiment code is prior implementation to inspect and reuse—not permission to claim live data, causal proof or autonomous execution. Do not add parallel subsystems.

Before selecting the next task:
1. Read the current [Roadmap](ROADMAP.md).
2. Check the latest main commit and CI state.
3. Inspect the relevant UI-to-export path and identify the actual unfinished operator transition.
4. Choose one scenario and complete it as one coherent delivery.

## Evidence still deferred

- Full browser-driven manager acceptance.
- Live persistent PostgreSQL deployment/restart acceptance outside disposable CI.
- Live OpenAI output quality and real listing acceptance.
- Authorized collection against representative real developer websites.
- Actual Avito placement, conversion lift and business impact.

These are not reasons to ask the owner to provision infrastructure or to stop repository-verifiable work. State them honestly and continue with available work.

## Documentation authority

When documents conflict, use this precedence:
1. Explicit owner decisions in the current project context.
2. [Mandatory Development Method](DEVELOPMENT_METHOD.md) for how work is done.
3. [Roadmap](ROADMAP.md) for current product scope, priority and completion gates.
4. [Architecture](ARCHITECTURE.md) for system boundaries and domain rules.
5. Domain standards/contracts linked from the roadmap and architecture.
6. Acceptance status and audit documents as evidence/history, not as the source of current priorities.
7. Archived roadmaps and legacy UI descriptions are historical only.

Do not read chronological history or all documentation by default. Open a specialist document only when the chosen task depends on it.


### Historical conversion context in generation

Passport-backed generation can now consume the existing persisted listing-conversion observations. Context is supplied only for an exact match on property type, room count, area band and residential complex, and only after the existing conservative observational-hypothesis thresholds pass. The model receives no individual listing identities; it receives only aggregated hypothesis metadata. This is not causal evidence and never becomes a property fact or public claim. Missing data, unknown property type or weak samples leave generation unchanged.
