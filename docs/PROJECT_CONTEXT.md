## Current verified checkpoint — 2026-12-24

**Authority:** this section supersedes older dated snapshots below. GitHub is authoritative for live PR state; refresh heads and CI before each new implementation cycle. Open PRs are candidates, not merged or shipped code.

### Active MVP integration chain

| PR | Branch | Current head | Base | Latest verified workflow |
|---|---|---|---|---|
| [#379](https://github.com/geelylearning-droid/Avito/pull/379) | `integration/content-studio-mvp-2026-12-22` | `a41afbebaece2c7c80e980b249132328591afaea` | `main` at `83f231f0fad8ca10ce502d927576864344b5dbd5` | CI [51406872233](https://github.com/geelylearning-droid/Avito/actions/runs/51406872233) success; Security [51406872213](https://github.com/geelylearning-droid/Avito/actions/runs/51406872213) success |
| [#380](https://github.com/geelylearning-droid/Avito/pull/380) | `integration/mcp-runtime-vas-cutover-2026-12-23` | `b5468e2a5a2425b0e4618c74a5d507967e67df3e` | #379 branch at `a41afbebaece2c7c80e980b249132328591afaea` | CI [51409052328](https://github.com/geelylearning-droid/Avito/actions/runs/51409052328) success |
| [#392](https://github.com/geelylearning-droid/Avito/pull/392) | `feature/avito-autoload-batch-preview-2026-12-23` | `3351c10837a6f38746e46cedcd2c6e28e947ae33` | #380 branch at `b5468e2a5a2425b0e4618c74a5d507967e67df3e` | CI [51536682614](https://github.com/geelylearning-droid/Avito/actions/runs/51536682614) success; 1,648 passed, 1 skipped, 0 failed |

**Previous documentation checkpoint:** [PR #397](https://github.com/geelylearning-droid/Avito/pull/397) head `cee923003b0b2355dec19dc075e6b33258d9887d` passed CI [51451917275](https://github.com/geelylearning-droid/Avito/actions/runs/51451917275): TypeScript, offline MCP sidecar health check, repository sanity and 1,561 tests passed; 1 skipped, 0 failed. The current documentation branch has since been refreshed with the latest #392 acceptance result. A prior CI attempt hit the intermittent Conversations webhook integration test; rerun passed without changing the frozen Conversations code.

All three PRs are open Draft candidates, not merged and not deployed. Green CI proves only the checks run; browser/operator acceptance, live database behavior, live model quality, Avito authorization and actual publication remain unverified.

### Scope and architecture decisions

- Keep #379 → #380 → #392 as the sole active integration path for the current bulk MVP. Do not start a competing publication architecture from #228.
- #379 includes inventory intake, passport/lot and copywriting handoff, durable batch generation, and also Conversations migrations `0068–0072`. Conversations is frozen as a feature stream; preserve existing code and migrations, but do not extend it or make CRM depend on it. Do not remove/revert existing schema in this documentation update.
- #380 is retained only for the read-only MCP runtime and Autoload/category-schema foundation needed by feed preparation. Avoid expanding unrelated VAS/statistics scope.
- #392 provides deterministic batch XML preview. Preview is not feed hosting, upload, or publication.
- #369 and #371 are historical/source PRs whose relevant work is represented in the #379 integration line; do not re-port their changes without proving a missing delta.
- #352/#353/#361 are overlapping buyer-intelligence/profile candidates, not parallel active MVP work. #228 is a competing architecture candidate. #365/#375 are supporting Autoload research/adapters; reuse only where the current chain demonstrably lacks a required capability.
- Conversations PRs #381–#386 remain frozen; CRM, automated replies/messaging, advanced analytics/CPQL, A/B testing, autonomous promotion/budget optimization, and new discovery-source expansion remain deferred.

### Latest implementation evidence

The latest #392 HEAD `3351c10837a6f38746e46cedcd2c6e28e947ae33` passed CI [51536682614](https://github.com/geelylearning-droid/Avito/actions/runs/51536682614): TypeScript, repository sanity and offline MCP sidecar health check passed; 1,648 tests passed, 1 skipped, 0 failed. A mixed HTTP batch-preview acceptance case now proves that when lot 2 is deliberately downgraded to REVIEW, lot 1 is still validated independently, only lot 2 is reported, and no partial XML is returned. The PostgreSQL-backed HTTP acceptance test now also restarts the Content Studio process and verifies the completed batch's exact passport version, zero pending/running/blocked/failed counts, both per-lot results and persisted generated draft IDs after restart. The bounded retry implementation is in #392: `PARTIAL`/`FAILED` runs with retryable failed lots are recovered by the existing background scan; each lot is capped at three attempts, and successful/blocked checkpoints are preserved. The preceding #392 checkpoint `b85bef3699ec0428fb7eb5401a376061d5af8443` passed CI [51448339106](https://github.com/geelylearning-droid/Avito/actions/runs/51448339106): TypeScript and repository sanity passed; 1,648 tests passed, 1 skipped, 0 failed. The XML serializer now enforces the XML 1.0 allowed code-point range (including rejecting U+FFFE/U+FFFF and lone surrogates while preserving valid supplementary-plane characters). The lot mapper excludes a LOT-scoped fact with an explicit `subjectId` belonging to another lot and reports `LOT_FACT_SUBJECT_MISMATCH`; this closes a concrete cross-lot fact-leakage path and is covered by a regression test. The passport-to-intake adapter now also emits `PASSPORT_FACT_VALUE_UNSUPPORTED` for unsupported normalized values on direct selected-lot facts and explicitly applicable building/complex facts; a focused regression covers both inherited scopes. The existing `tests/property-passport-migration-chain.integration.test.ts` exercises real HTTP batch start/status/results routes against disposable PostgreSQL, approved immutable passport pinning, duplicate-lot handling, per-lot fact isolation, persisted draft retrieval and a real application-process restart. The XML preview HTTP endpoint is now covered for both fail-closed REVIEW drafts (no XML returned) and a successful XML response using explicitly seeded synthetic PASSED/READY review records persisted against the generated versions, with an offline MCP category-schema fixture. This proves the HTTP serializer path and gate behavior only; it does not prove genuine editorial approval, live Avito category metadata/validator acceptance, or publication. Browser/WebView acceptance also remains unverified.

### Immediate product acceptance target

Prove one deterministic offline path using synthetic fixtures:
1. import a representative inventory file and preserve source evidence/stable lot identity;
2. create/use the correct approved immutable passport and exact lot/building lineage;
3. generate a listing using the existing copywriter, buyer context and owner-selected lead magnet/CTA;
4. persist drafts and per-lot outcomes with idempotent restart recovery; failed lots now receive bounded automatic retries (maximum three attempts per lot);
5. create a deterministic, fail-closed XML preview tied to the exact passport and draft versions;
6. include one invalid lot and prove it is isolated without corrupting successful lots; retry safely.

Do not claim end-to-end acceptance until the same integrated path is exercised. The passport copywriter already emits a REVIEW diagnostic (`passport_fact_key_not_mapped`) for verified passport facts outside its supported fact dictionary. The XML mapper separately maps known canonical lot keys and explicit `avito.*` keys, and warns when an explicit target tag is absent from the selected category. However, the full handoff is not yet proven loss-aware: narrative facts intentionally used in Description must be distinguished from facts that should become structured XML fields, and the persisted copywriter `usedFactKeys`/diagnostics must be reconciled with feed mapping before claiming no silent loss. Do not add a blanket warning for every unmapped `complex.*` or `lot.*` fact; that would misclassify legitimate narrative-only facts. Next, define and test this narrow traceability contract, then run the full synthetic HTTP operator scenario with one deliberately mismatched/invalid lot and prove successful-lot isolation. The official XML contract (root/envelope, category-specific required fields/enums, image representation, IDs and update/removal semantics) remains a separate external verification gate; current XML output is provisional and must not be uploaded or described as Avito-accepted. Do not use live OpenAI, live Avito, browser automation, paid services, Render, CRM, or deployment to close repository-level gaps.

### Repository operating controls

- No new branches or PRs during this inventory/reconciliation phase.
- No merge, close, delete, rebase, force-push, push to `main`, deployment, production migration, live Avito action, paid resource, or CRM integration without the required explicit authorization.
- Continue only in an already-authorized existing branch when its live head/base are refreshed and the change is safe. Use expected-head protection for branch updates.
- Preserve superseded and frozen PRs as historical evidence; do not tidy them by destructive action.
- At cycle start, refresh the three active PR heads/bases and CI once, then work from this checkpoint and the canonical Roadmap/Requirements Map. Do not repeat broad audits unless new evidence changes a decision.

---

# Project context — read this first

## Active checkpoint — 2026-12-22

- **Current main HEAD (documentation-only commits after the last code-bearing baseline):** 83f231f0fad8ca10ce502d927576864344b5dbd5.
- **Last verified code-bearing main baseline:** 71c8fa482b2f11d26ae790804b29b145150795e1.
- **main CI:** [51084673850](https://github.com/geelylearning-droid/Avito/actions/runs/51084673850) passed on current main HEAD 83f231f.
- **main Security:** [51084674028](https://github.com/geelylearning-droid/Avito/actions/runs/51084674028) passed on current main HEAD 83f231f.
- **Batch-generation candidate:** [PR #369](https://github.com/geelylearning-droid/Avito/pull/369), code-bearing commit 635ff34b44475cfc7fc8a2268021f652add38ef9, draft/open/not merged. CI [51085796722](https://github.com/geelylearning-droid/Avito/actions/runs/51085796722) and Security [51085796711](https://github.com/geelylearning-droid/Avito/actions/runs/51085796711) passed (1,382 passed, 1 skipped). It includes exact historical passport-version recovery, duplicate-lot checkpoint ordering and credential-safe startup behavior. No Avito publication call.
- **Inventory-intake candidate:** [PR #371](https://github.com/geelylearning-droid/Avito/pull/371), verified head `7db7d7a1d294b149f8b90705f00b689be9e1dd70`, draft/open/not merged. CI [51104914916](https://github.com/geelylearning-droid/Avito/actions/runs/51104914916) passed (1,368 passed, 1 skipped, 0 failed); Security [51104914993](https://github.com/geelylearning-droid/Avito/actions/runs/51104914993) passed. CSV/XLSX up to 500 apartments per file, stable external IDs, immutable source artifact/evidence, row-level errors, formula/cached-value separation and idempotent repeat import. XLSX imports the first visible sheet only; others are reported. Not merged or deployed.
- **Bulk product goal:** one workflow prepares 300–500 distinct apartments and ultimately publishes through an authorized Avito route. See the current stage gates and PR register in [ROADMAP.md](ROADMAP.md).
- **PR cleanup:** #364 and #368 were closed unmerged after comparing their changed files with #369; #366 was closed unmerged after its roadmap decision was consolidated into docs/ROADMAP.md. Do not reopen parallel batch-generation branches.
- **Next product package:** obtain and pin the official new-build real-estate XML template and verify exact category fields/enums, photo rules, stable-ID/update/removal semantics and the validator contract. The research gap and secondary-only evidence are recorded in [AVITO_REALTY_XML_FEED_CONTRACT.md](audits/AVITO_REALTY_XML_FEED_CONTRACT.md). Additional integrator evidence says Russian new-build flats need an Avito directory mapping (`NewDevelopmentId`) and usable contact/address/image data; this is a readiness warning, not an accepted Avito schema. Official template/checker pages remain inaccessible to this runtime; do not write a speculative serializer or invent directory IDs. Reuse PR #365's fail-closed Autoload adapter research. Developer-supplied lot facts remain distinct from proof of agency ownership or portfolio completeness; no duplicate source-of-truth store.
- **After batch generation:** inventory CSV/XLSX intake → official category-specific XML contract and deterministic feed → stable HTTPS hosting → authorized Autoload and item-level reconciliation.
- **External blocker:** no verified Avito agency-account/API authorization yet. Continue offline implementation; never bypass authentication or claim publication.
- **No merge/deploy:** require explicit owner authorization. No production migration, paid service/model call or live Avito request without authorization.
- **Render guard:** service Avito tracks main with auto-deploy on commit; commit 83f231f is live. Do not push to main or trigger another deployment until owner authorization. avito-content-studio-clean auto-deploy is off.

## PR control rules

- main and its commit/CI are the shipped-code source of truth.
- A PR head and its CI are candidate-code evidence only; never describe an open PR as merged or deployed.
- Before creating work, inspect all open PRs touching the same capability. Maintain one primary implementation path.
- Record exact PR number, branch, head SHA, base SHA, CI and Security run IDs; update them only from live GitHub state.
- Close a superseded PR only after verifying its changes are fully represented in the primary PR or main.
- Roadmap states product direction and completion gates; GitHub records code reality; this checkpoint records the exact continuation point.

## Canonical project documents

- [ROADMAP.md](ROADMAP.md) — product sequence, acceptance gates, current PR register and next action.
- [DEVELOPMENT_METHOD.md](DEVELOPMENT_METHOD.md) — mandatory execution method and anti-waste controls.
- [MVP_REQUIREMENTS_MAP.md](MVP_REQUIREMENTS_MAP.md) — requirement-to-implementation inventory.
- [ARCHITECTURE.md](ARCHITECTURE.md) — system boundaries and domain rules.

Do not create a parallel operation registry or another development-method document. No AGENTS.md, OPERATION_REGISTRY.md or docs/OPERATION_REGISTRY.md currently exists in the checked repository; use the canonical documents above unless a concrete gap justifies a new artifact.

## Historical records

The sections below preserve earlier decisions and implementation evidence. Their dates and branch states are historical; when they conflict with the active checkpoint or roadmap, use the active checkpoint, then the current Roadmap and mandatory Development Method.

## MVP evaluation-data policy — owner decision 2026-12-20

Real developer documents and live property data are **not prerequisites** for MVP development or repeatable generator-quality evaluation. Use internally consistent, explicitly SYNTHETIC property/passport fixtures as the primary test corpus. Vary property type, room count, price/area bands, layouts, construction stages, fact completeness/conflicts and buyer tasks so regressions are reproducible. Measure copy quality against the supplied facts and scenario rubric; synthetic fixtures are never production evidence, buyer research or proof of conversion.

Use public sources only when they materially improve a specific test need (for example, realistic document structure or publicly documented listing conventions). Label source, date and limitations; do not silently treat public discovery data as current verified lot inventory. Do not spend time collecting real properties merely to keep MVP work moving, and do not ask the owner for real materials to unblock repository-level development.

Live OpenAI generation quality, browser usability, live database persistence, actual Avito placement and conversion impact remain separate later validations. They must be reported honestly, but they do not prevent continued work on synthetic, repository-verifiable scenarios.

**Purpose:** This is the short operational briefing for continuing work on the Avito Content Studio project. Read this first at the start of a development cycle. It is intentionally concise and contains only current decisions, state and next priorities.

## Owner decision — one-input targeted ЖК research (2026-12-21)

The default new-build workflow begins with one ЖК name or public URL. Content Studio must research the project itself through permitted, relevant sources; optional owner documents enrich the result but are not prerequisites. Search must be buyer- and listing-led, not an exhaustive crawl.

The output is two linked layers: (1) a source-grounded factual passport; (2) a marketing profile with a small number of evidence-linked ICP/JTBD hypotheses, pains/objections, practical buyer benefits, hooks, positioning and lead-magnet fit. The full intended chain is **ЖК query → passport + marketing profile → ready listing → authorized publication**. Publication remains a later capability and is not implied by the passport research slice.

The research method is specified in `skills/avito-property-passport/references/TARGETED_JK_RESEARCH_PROTOCOL.md` and wired into the existing `skills/avito-property-passport/SKILL.md`. This is a specification milestone, not proof that the application already performs autonomous web discovery. Current developer-site collection still requires a pre-existing passport/source and explicit page assignments. The immediate implementation priority is E/F generator quality using the existing synthetic benchmark and copywriter pipeline; after that, close the one-input research gap using existing safe fetch, immutable passport storage and profile hand-off. Do not add paid APIs, live model calls, a second profile store or a parallel agent framework.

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

1. **Passport Builder research (next after the immediate E/F quality gate):** owner enters one ЖК name or public URL → system discovers relevant permitted sources → builds the factual passport and marketing profile (ICP/JTBD hypotheses, buyer pains/objections, evidence-linked advantages and hooks) → saves a useful versioned result. The current research protocol is specified; runtime one-input discovery and end-to-end acceptance remain incomplete.
2. **Ready-listing core (substantial implementation in repository; browser/operator acceptance outstanding):** system uses the passport, selected lot and buyer context → existing copywriter creates the listing package → owner can edit, save and export it. Editorial diagnostics are optional suggestions, not a release gate.
3. **Operational automation:** add an operator only if needed; make routine intake, passport refresh, listing preparation and quality checks repeatable without transferring technical work to the owner.
4. **Platform execution:** connect authorized Avito capabilities for bulk creation, publication, updates and moderation-aware lifecycle management. Keep approval, permissions, audit trail and rollback for external mutations.
5. **Performance learning:** integrate trustworthy listing-level funnel and qualified-lead outcomes; unify existing title/description/photo experiment capabilities; distinguish observation, matched comparisons and randomized experiments.
6. **Autonomous optimization:** recommend and, within explicit limits, execute creative/media changes, promotion allocation, scaling and pausing. Financially material actions require budget caps, evidence thresholds, audit logs, rollback and configurable autonomy.

**Current repository priority:** complete the immediate E/F generator-quality benchmark slice first. Then implement the one-input targeted ЖК research path described above and continue closing requirement J through the passport-first journey: exact lot/stage → generation → edit/save/history → export. The current package scripts and development dependencies contain no browser automation harness; existing UI regressions inspect inline source and HTTP tests exercise server routes, so neither proves browser interaction or clipboard behavior. First assess the smallest credible browser-acceptance route without introducing paid hosting, owner-side setup or a second test framework unnecessarily. Existing analytics/experiment code is prior implementation to inspect and reuse—not permission to claim live data, causal proof or autonomous execution. Do not add parallel subsystems.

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
