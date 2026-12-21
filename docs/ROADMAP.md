# Roadmap — Content Studio MVP

## Current verified checkpoint — 2026-12-21

The current `main` checkpoint includes the merged and deployed passport URL-intake engine (PR #348, merge commit `71c8fa482b2f11d26ae790804b29b145150795e1`). PR #353 remains open and unmerged on `feat/evidence-backed-buyer-intelligence`; latest verified code-bearing checkpoint is `410786200effa4522cf0d6a5367125563139e4ce`. CI run [50915753068](https://github.com/geelylearning-droid/Avito/actions/runs/50915753068) passed TypeScript, **1,419 tests (1 skipped, 0 failed)**, and repository sanity. Secret scan [50915753077](https://github.com/geelylearning-droid/Avito/actions/runs/50915753077) passed. The copywriter now treats total lot sale price exclusively as an Avito structured characteristic: it remains available for budget/entry analysis, is prohibited in title/description, and repetition is a copy-acceptance blocker. Synthetic buyer-angle checks cover distinct title/opening arguments and explicit buyer-task bridges.

The current PR head includes evidence-linked buyer hypotheses and hooks, the offline six-draft copy benchmark, P1.79 pedestrian-metric validation, JSON-LD/Microdata hierarchy extraction, independent multi-scope fact assignment, conflict quarantine, P1.81 same-origin canonical-page deduplication, and the optional end-to-end HeiGIT intake path. Fresh POI observations are persisted as source-linked CANDIDATE facts in the same immutable passport version; the existing marketing-profile builder consumes them automatically and passes the profile through the existing copywriter path. Cache reuse requires complete fresh POI observations; rejected or incomplete walking metrics trigger refresh. Provider failure/absence remains non-blocking. A regression also corrected the cached fact-key matcher and guards optional displayed characteristics in the test. The existing OpenAI adapter injects the canonical editorial reference library into its single model request; this verifies runtime prompt wiring, not live-model output quality.

The six applicable synthetic drafts and passing deterministic tests do not establish live-model persuasion or conversion. No live HeiGIT request/credential, live OpenAI request, paid API call, production migration, merge or deployment was performed for PR #353. Browser/operator acceptance, production database operations, real-material acceptance, actual Avito placement and commercial impact remain unverified. **Do not merge PR #353 without explicit owner approval**: merging to `main` auto-deploys production.

The latest source audit found no verified free, current, commercially permitted automated source for name-only ЖК-to-official-URL discovery. Keep the safe `NEEDS_SOURCE_URL` behavior until a qualifying source is verified; do not weaken the evidence-first rule. Details and source links are in the [Russian New-Build Source Registry](../skills/avito-property-passport/references/RUSSIAN_NEWBUILD_SOURCE_REGISTRY.md).

> **Requirements map:** [MVP requirements, implementation inventory and research decisions](MVP_REQUIREMENTS_MAP.md) is the working decomposition for the owner journey. It separates required outcomes from existing code, GitHub research candidates and deferred scope. Update it when a requirement or implementation status materially changes.

## Historical checkpoint — 2026-12-20

At that checkpoint, commit `1f37b7a409a3db21154a42adbae5af94d67b3c9f` passed CI run [50664451504](https://github.com/geelylearning-droid/Avito/actions/runs/50664451504) and Security scan [50664451488](https://github.com/geelylearning-droid/Avito/actions/runs/50664451488). The change separated editorial scoring from passport completeness: only available trusted facts can be required in the copy, while missing mandatory passport facts remain readiness blockers and keep incomplete fixtures at `NEEDS_DATA`. These are repository checks, not browser or business acceptance.

The current repository includes the passport-backed NEW_BUILD workflow, DOCX/RTF intake and evidence mapping, exact-lot/stage selection, Buyer Brief/JTBD context, existing AI Copywriter pipeline, editing, immutable version history and Avito export. Synthetic disposable-PostgreSQL HTTP coverage verifies generation, edit-save, lineage and recovery after an application-process restart. The latest copywriter changes explicitly pass new-build classification and structured displayed characteristics into the OpenAI request; the request-level regression verifies those fields and the mandatory presentation-CTA prompt rules. This proves request construction, not live-model output quality.

## Passport URL-intake vertical slice — 2026-12-21 (PR #348, merged and deployed)

The URL-based passport intake was merged into `main` in commit `71c8fa482b2f11d26ae790804b29b145150795e1` after explicit owner approval and deployed to Render (deployment `dep-dckhhig473hc73e4g3pg`). The tested code passed TypeScript, 1,347 tests (1 skipped), Security scan and isolated live-site smoke before merge.

Verified live collection on three project pages (two domains):
- ЖК «Облака»: 2 assigned pages, 4 CANDIDATE facts, 44 evidence excerpts.
- ЖК «Дом 48»: 2 assigned pages, 4 CANDIDATE facts, 44 evidence excerpts.
- ЖК «Эклипс»: 1 assigned page, 4 CANDIDATE facts, 44 evidence excerpts.
- Total: 5 assigned pages, 12 CANDIDATE facts, 132 evidence excerpts.

The collector quarantines neighboring projects and apartment-selection pages; it does not bypass robots restrictions. A separate disposable-PostgreSQL HTTP fixture verifies metadata-only identity resolution, safe child-page assignment, DRAFT persistence, two cache hits and zero outbound fetches. No production passport was created.

Remaining constraints are explicit: name-only lookup returns `NEEDS_SOURCE_URL` because no free, current, commercially permitted discovery source has been verified (see the source registry audit of ЕИСЖС, ЕРЗ and the federal Open Data Portal); user-supplied URLs remain SECONDARY until official-domain authority is established. Store-level ambiguous-COMMIT recovery and route-level durable-checkpoint retry are covered; a direct network-level lost-COMMIT-ack injection remains deferred. No paid API was used; the subsequent approved merge triggered the Render deployment recorded above.

**Roadmap discipline:** do not recreate manual page-by-page assignment or build a second collector. PR #348 is merged and deployed; do not reopen it without a demonstrated defect. The current offline benchmark covers the autonomous no-Brief fallback without promoting hypotheses to observed buyer research. PR #353 also aligns the synthetic demo with the production buyer-angle selector: first-home and family cases receive FACT_FIRST/LIFESTYLE only; the incomplete investor case receives FACT_FIRST/INVESTMENT, while unsupported angles are withheld with reasons. The six applicable drafts are checked for distinct first-screen proof, exact property facts and the mandatory presentation CTA. The next product-quality priority is to validate the existing prompt/critic contract against more owner-approved input material when available; live model quality remains unverified. Do not call the live OpenAI API without explicit owner approval.

The mandatory detailed ЖК presentation CTA is a fixed copywriting rule and must not depend on an attached presentation asset or readiness metadata. Missing asset metadata does not block generation, editing, saving or export. The owner selects and fulfils the presentation offer. Mortgage calculation and viewing remain secondary optional offers.

**Release state:** late MVP implementation with repository-level verification. Real browser/Android WebView usability, clipboard behavior, production database operations, live OpenAI quality, real-material operator acceptance, actual Avito placement and commercial impact remain unverified. Synthetic tests and green CI must never be described as proof of those outcomes.

The latest acceptance regression also verifies that a university-distance fixture is backed by authorized operator-confirmation evidence; the source policy was not relaxed. No live-model quality claim follows from these deterministic tests.

The next cycle must follow the permanent [Development Method](DEVELOPMENT_METHOD.md): select one demonstrated obstacle in the ready-listing journey, trace its full path, batch the smallest complete change and its regression/documentation updates, verify once proportionately, then record evidence. Do not reopen routine process optimization, fragment related work, repeat unchanged CI checks or expand future-scope features merely to create activity.

## Owner decision — synthetic-first MVP validation (2026-12-20)

Real developer documents and live property data are not required to continue MVP implementation or assess repeatable generator behavior. The primary validation corpus is internally consistent, explicitly SYNTHETIC property/passport fixtures. Expand scenario coverage only where it tests a meaningful product risk: different buyer tasks, price/area/room cohorts, layout and feature combinations, incomplete or conflicting facts, and missing optional offers. Evaluate the generated copy against the known fixture facts and editorial rubric. These tests establish deterministic pipeline behavior and bounded editorial safeguards—not real buyer truth, live model persuasion, conversion lift or publication readiness.

Public sources may be used selectively when a concrete test needs realistic document structures or public listing conventions. Record source/date/limitations and keep those observations separate from exact-lot verified facts. Do not conduct broad real-property research or wait for owner-provided materials as a prerequisite to development.

The following remain distinct later validations, not reasons to stop repository work: live OpenAI output quality, browser/operator usability, persistent production-database behavior, actual Avito placement and commercial impact. No paid API or external account access is implied.

**Last consolidated:** 2026-12-20  
**Current product:** Avito Content Studio / AI Copywriter for new-build listings.  
**Status:** substantial repository implementation; end-to-end browser/operator acceptance remains incomplete.

## 1. Product outcome and owner decision — 2026-12-19

**First user:** the agency owner, initially operating the system personally. The product may later support a designated operator or a fully automated operating mode; the first release must not be burdened with premature multi-tenant/team administration.

**First release:** the owner supplies available source information and the system prepares a commercially strong Avito listing package: structured ЖК passport, apartment characteristics, buyer context, differentiated headline, buyer-specific value proposition, persuasive description and one mandatory final CTA offering the detailed ЖК presentation. A weak headline, generic offer or missing CTA is a copy-quality defect, not an acceptable draft standard. The system derives and assembles information rather than making the owner re-enter facts. The owner decides what to publish; copy diagnostics do not become a publication-permission gate.

**North-star:** an autonomous advertising operating system that increases profit generated by every ruble of marketing spend. It should ingest and refresh property data, understand buyer demand, create and publish strong listings, manage creative and photo variants, measure the full funnel through qualified leads, meetings, deals and contribution margin, run valid experiments, and optimize creative, promotion and budget. CTR, views and raw contacts are diagnostic signals—not the business objective.

The north-star is not the first-release scope. Delivery is staged so the core produces a reliable listing before external platform mutations and autonomous financial actions are enabled.

## 2. Canonical operator journey

1. **Passport:** create or reopen one ЖК passport; ingest available DOCX/source material or enter facts.
2. **Evidence review:** confirm source, value, scope (complex/building/exact lot), freshness and applicability. Managers can add allowlisted facts manually with a provenance note; these remain CANDIDATE until separately reviewed. Unconfirmed facts are not copy material.
3. **Apartment:** select the exact lot and construction stage. Lot-specific facts must belong to that lot.
4. **Context and buyer synthesis:** the system consumes the owner's supplied context, relevant research and canonical skills; derives a best-available ICP/JTBD, buyer tasks, pains, objections and purchase scenarios; and uses the existing Buyer Brief only as optional enrichment/correction. Do not require a long manual questionnaire. Keep reported statements, observed actions, manager inferences and system hypotheses separate.
5. **Generation:** use the existing AI COPYWRITER, provenance pipeline, Copy Critic and New Build Acceptance. The system may retain editorial alternatives, but the manager sees one primary working draft by default and is not asked to compare variants or operate A/B tests.
6. **Edit/save:** edits create immutable successor content versions. Preserve the exact passport snapshot, lot and stage; saving does not rerun checks or require the latest passport snapshot.
7. **Owner decision:** the owner decides whether the current draft is suitable for publication. The product may show editorial suggestions, but must not require a separate approval workflow.
8. **Export:** provide title, description and structured characteristics for manual transfer to Avito. Export must remain available without a system-issued publication permit; placement remains manual.

## 3. Completion gates

The MVP is complete only when all of the following hold:

- One obvious passport-first NEW_BUILD route; generic draft intake is not presented as an equal alternative for new-build work.
- An existing ЖК passport can be extended with additional buildings and apartments through a version-bound manager action; the selected-lot list and readiness refresh from the new snapshot. The route and immutable PostgreSQL version behavior are covered by a synthetic HTTP integration test.
- Deterministic fixtures must cover the normal operator journey with a strong buyer-relevant headline, evidence-backed property value proposition and exactly one final CTA offering the detailed ЖК presentation—even when no presentation file is attached. Preserve versions through edits and keep source context attached. The owner prepares and delivers the presentation; asset metadata must not control whether the generator offers it.
- The primary manager journey is understandable without unnecessary navigation, repeated data entry, status overload or forced comparison of alternatives. Construction stage must be explicitly selected for each generation; the UI must never silently assume a stage, and an unknown stage must be an explicit available choice. DOCX/RTF import may suggest existing fact fields only from unambiguous extracted label/value structures; it must not infer a multi-building or multi-lot target, and all extracted facts remain candidates for review.
- Generation uses selected-lot facts plus bounded, re-extracted owner DOCX/RTF research/prior materials as context. Every selling listing must present one concrete, buyer-relevant value proposition grounded in verified facts and end with exactly one clear Avito-chat CTA offering the detailed ЖК presentation. This is the fixed primary lead magnet; the generator must not omit it or make it conditional on a file, readiness flag, approval or SLA. The owner selects and fulfils the presentation offer. Mortgage calculation and viewing are future secondary services and must never replace the presentation CTA. Buyer Brief is optional enrichment, not a prerequisite; the system should still infer the strongest defensible buyer argument from available context. The dated owner-supplied Voronezh market note is strategic context only and its figures or mortgage claims must not be reused as public facts. The context loader prioritizes the eight newest source documents and allocates its character budget fairly; files beyond the limit and truncations are surfaced for review.
- Three owner-supplied premium listing examples («Садовые кварталы», «Шагал», «Прайм Парк») are synthesized in the canonical skill reference library and injected into the live copywriter prompt as a decision model for choosing argument order by property value source. Adapt patterns to the market/platform without copying facts or wording. All three are editorial references, not performance evidence.
- Prior ad examples inform creative patterns without copying wording or facts. Conversion winners are labelled proven only when metrics are attributable to exact listing versions with valid denominators, cohort scope and dates; unmeasured examples remain editorial references/hypotheses.
- Fact provenance, scope, applicability and freshness are preserved end-to-end; no invented facts or cross-lot leakage.
- Preserve source context and immutable version history. The owner remains free to copy or download the current visible draft as DOCX, including unsaved edits; the system does not issue publication permissions.
- Structured characteristics survive edit, history restoration and export.
- CI verifies the relevant repository behavior; CI is evidence, not the product outcome.
- Browser/operator acceptance is recorded separately when an appropriate low-friction route becomes available. Do not claim it based on unit tests or synthetic fixtures.

## 4. Current implementation summary

Export is a straightforward content handoff: the owner can copy title, description and structured characteristics from the saved version without obtaining a system-issued approval. Direct edit-save creates a successor version and preserves history without rerunning automated diagnostics; structured characteristics remain bound to the same content version as the draft.

The repository now also provides an editable DOCX download generated from the exact visible listing card (including unsaved edits), alongside clipboard handoff. DOCX export is repository-tested; actual browser download behavior remains unverified.

The repository already contains substantial pieces of the canonical journey: passport creation/opening and recent-passport discovery (selecting a saved passport opens it directly); manual/DOCX/RTF fact intake; source registration and developer-site collection with explicit page mapping; provenance and applicability review; lot-specific readiness; Buyer Brief/JTBD; the existing copywriter/critic/acceptance pipeline; immutable edit-save versions; history; and Avito export.

The positive deterministic lifecycle is covered at repository level: exact passport and lot → generate the primary draft → persist provenance → edit into an immutable successor → expose title, description and structured characteristics for direct copy. Copy actions use visible editor values and do not call a publication-status or persistence preflight. Reopening historical versions now exposes the same copy actions regardless of diagnostic or approval metadata. This does not establish full browser clipboard usability, live model quality, real agency acceptance or production readiness.

For detailed historical implementation evidence, see [Content Studio acceptance evidence](CONTENT_STUDIO_ACCEPTANCE_STATUS_2026-12-19.md). For the dated product assessment, see [Product audit snapshot](CONTENT_STUDIO_PRODUCT_AUDIT_2026-12-19.md). Neither document is the live task queue.

### Context-sensitive editorial variants — P1.45

**Implemented and verified.** CI run [50641249166](https://github.com/geelylearning-droid/Avito/actions/runs/50641249166) passed TypeScript and **1,274 tests (1 skipped, 0 failed)**; repository sanity passed and security scan [50641249061](https://github.com/geelylearning-droid/Avito/actions/runs/50641249061) passed.

Passport-backed new-build generation now requests only angles that can add value for the selected lot and buyer task:
- FACT_FIRST is the stable baseline.
- LIFESTYLE is requested only when trusted facts include a functional/room-specific feature (not total area alone), including canonical passport keys such as `lot.kitchen_area`, `lot.layout` and `complex.courtyard`.
- INVESTMENT is requested only when a trusted entry-price/financial parameter exists (including `lot.price`) and the Buyer Brief explicitly describes an investment or financial-analysis task.
- Investment intent is read from the primary goal, buyer situation/trigger, financial context, decision progress, reported statements and observed actions. Concerns, preferences and hard requirements are not scanned for investor keywords; an explicit owner-occupier primary goal takes precedence. This prevents a statement such as «не хочу сдавать квартиру» from accidentally triggering an investment narrative.
- Regression coverage runs the canonical passport adapter: `lot.price` and `lot.kitchen_area` are normalized into copywriter facts, current price evidence is required, and the same facts produce an investment angle only for an investment-oriented brief.
- End-to-end synthetic passport coverage now checks the negative case: even with a current verified price, an owner-occupier Buyer Brief whose concern mentions rejecting rental activity requests only FACT_FIRST/LIFESTYLE. Extra model-returned INVESTMENT output is filtered at the shared copywriter boundary. Assertions compare the selected angle set independently of editorial ranking order.
- Generic/non-passport copywriting keeps its existing three-angle default.
- Unexpected model angles are discarded at the shared copywriter boundary; missing requested angles remain a review issue. The UI continues to show one ranked primary draft, with relevant alternatives collapsed.

This avoids spending model output on an investment narrative for an owner-occupier or a lifestyle narrative unsupported by the lot. It does not infer investment intent, create missing property evidence, or predict conversion. The deterministic synthetic benchmark may still exercise all three angles directly to test each critic path independently.

## 5. Immediate development priority

Development follows the mandatory [Development method](DEVELOPMENT_METHOD.md), including the owner-confirmed operating contract: optimize for completed operator outcomes, not code volume or arbitrary token targets. Batch relevant reads, reuse unchanged context, complete discovery before writes, assemble one coherent package, and verify proportionately. Never save time by weakening source provenance, version history, factual grounding, security or required regression coverage. Do not introduce publication-permission gates or extra manager steps.



At the start of each cycle, inspect the latest main/CI and reconcile the actual operator journey against the eight steps above. Select the single largest remaining user-visible friction or missing transition and deliver it as one cohesive scenario package. Before editing, state internally the operator outcome and evidence that will prove completion; after implementation, update the roadmap only with what the checks actually establish.

Do not continue isolated race-condition/status hardening unless it blocks the journey or protects a high-impact boundary: wrong-object data, unsupported facts or lost versions.

Do not add another generator, critic, scoring layer, workflow, dashboard or subsystem when the existing implementation can be completed.

## 6. Staged north-star capabilities and explicit gates

Owner-approved analytics extension: Content Studio now exposes the existing listing-conversion intelligence as an optional, collapsed workspace with segment filters (complex, property type, rooms, area, price per m² and total price). It reports only sufficiently supported matched associations and sample coverage; observational evidence is not causal lift. Live Avito/CRM availability and browser/operator acceptance remain unverified.

These capabilities belong to the product vision, but are not all first-release blockers:

- **Operational automation:** support a future responsible operator or unattended routine processing after the owner workflow is reliable.
- **Avito execution:** bulk publication, listing updates, photo replacement, promotion changes and pausing require confirmed official/authorized interfaces, account access, permission checks, moderation handling, idempotency, audit logs and rollback.
- **Performance analytics:** ingest trustworthy impressions, views, contacts, qualified leads, meetings, deals and contribution margin with exact listing-version attribution, cohort controls and data-completeness checks. Optimize CPQL, cost per meeting and ultimately contribution margin per marketing ruble; never optimize only for CTR or raw contact volume. Existing repository analytics are not proof of a live connected data source.
- **Experimentation:** reuse existing title/description/media experiment components; distinguish randomized tests from matched-listing and observational comparisons. Do not call an experiment causal without valid assignment and verified delivery/exposure.
- **Autonomous optimization:** only after data quality, attribution, minimum evidence, budget caps, risk limits, owner-configured autonomy and rollback are established. Promotion and budget mutations must never be inferred from weak correlations.
- **Hosting, live model calls and integrations:** no Render, paid/trial hosting, OpenAI API spend, Avito/CRM account access or external actions without explicit approval.
- **Real-world conversion lift and business impact:** require live data and mature cohorts; never infer from synthetic fixtures or CI.

These are staged product capabilities, not reasons to build disconnected scaffolding now. Keep the current work focused on the ready-listing core. Browser/live database/operator acceptance that requires unavailable runtime access remains an honest evidence gap, not a reason to ask the owner to provision infrastructure.



## Owner direction: remove publication gates — 2026-12-20

Content Studio must accelerate work, not police whether the owner may publish. Missing presentation, mortgage offer, viewing slot, acceptance score, intake readiness or manager approval must not block drafting, editing, saving or exporting Avito fields. The owner is responsible for deciding whether materials are sufficient and whether to publish.

New Build Acceptance, Copy Critic and passport intake findings remain available as editorial diagnostics and improvement suggestions. They do not act as permission checks. Export availability is independent of those reports; actual Avito placement remains a manual action by the owner. Do not add approval workflows, publication-readiness gates or preflight blockers to the operator journey.

Basic technical protections against account compromise, cross-user data exposure or data loss remain invisible product infrastructure, not publication controls.

## 7. Related authoritative documents

- [Project context — read first](PROJECT_CONTEXT.md)
- [Mandatory development method](DEVELOPMENT_METHOD.md)
- [System architecture](ARCHITECTURE.md)
- [New-build listing and gallery standard](NEWBUILD_LISTING_AND_GALLERY_STANDARD.md)
- [Property passport and developer collector](PROPERTY_PASSPORT_AND_COLLECTOR.md)
- [Property data contract](PROPERTY_DATA_CONTRACT.md)
- [Source policy](SOURCE_POLICY.md)
- [Content Studio acceptance evidence](CONTENT_STUDIO_ACCEPTANCE_STATUS_2026-12-19.md)
- [Historical product audit snapshot](CONTENT_STUDIO_PRODUCT_AUDIT_2026-12-19.md)
- [Archived pre-consolidation roadmap](archive/ROADMAP_HISTORY_2026-12-19.md)


- The passport copywriter may read existing persisted conversion observations and use only exact-segment, threshold-qualified observational hypotheses as an internal editorial tie-breaker. This does not create causal claims, manager A/B tasks, publication actions or a new learning store.
- Closed-deal / contribution-margin attribution remains separate and is not inferred from view-to-contact observations. Do not declare a validated ICP from listing conversion signals alone.


## Primary buyer offer — owner decision, 2026-12-20

For NEW_BUILD, the primary lead magnet is always the detailed ЖК presentation. Every selling text must offer it through exactly one clear, final, low-friction Avito-chat CTA, regardless of whether a presentation file or readiness metadata is attached. The generator includes the owner-selected presentation offer; preparation and delivery are outside the generator's scope. The listing's property-specific value proposition must be grounded in verified facts and tied to the buyer's likely task; generic chat invitations and empty promotional language are not acceptable. Mortgage calculations, approval and viewing are future secondary services that require real data/processes and never replace the presentation CTA. The owner decides what to publish; strong copy diagnostics are quality feedback, not a system publication-permission gate.


## Operator simplification: direct generation — 2026-12-20

The separate passport-readiness preflight panel, refresh requests and readiness endpoint are removed from the operator journey. Once the owner selects the exact apartment and construction stage (or `UNKNOWN`), generation starts directly. Do not reintroduce a pre-generation checklist or diagnostic approval step. The existing generation pipeline continues to use only verified, applicable facts; this is data grounding inside the work itself, not a manager-facing permission gate. The result surface leads with one system-selected primary draft; non-blocking intake notes are secondary and collapsed, while alternative drafts remain optional. Generation progress and completion copy describe the work, not an internal readiness check.

When a different passport is opened or a new passport is created, clear the previous generated-result cards and generation status, and reset construction stage to unselected. This prevents a stale stage or prior property's draft from carrying into the next object; the exact lot and stage must be selected in the new passport context.


### Applicability selection efficiency

The existing passport applicability workspace now filters the target picker to descendants allowed by the selected fact's hierarchy and removes targets already covered by a current relation for that same fact and target scope. Expired and not-yet-effective relations do not suppress a target. The operator sees available, already-linked and selected counts; bulk-select applies only to the remaining eligible targets and still requires an explicit rationale plus the existing versioned create action. This reduces duplicate attempts and selection effort without inferring that a fact applies to every child or creating a relation automatically.


### Applicability decision context

Before creating an applicability relation, the operator can now inspect the selected fact's exact source title, authority, evidence class, locator and captured excerpt in the same workspace. The preview resolves source/evidence by the fact's own IDs and applies the existing safe-URL policy; it does not infer a rationale or create a relation. Current linked-target counts are unique object counts, even if legacy snapshots contain overlapping relation entries.


The complex-to-lot applicability picker groups eligible apartments under their exact building labels. This makes multi-building passports easier to navigate while preserving the existing hierarchy filter, current-link exclusion, bulk selection and explicit rationale/versioned save.


Applicability fact choices now include the human-readable source subject (ЖК name, building name or apartment reference), not only the fact key and scope. The evidence preview uses the same resolved subject label. This disambiguates repeated characteristics across buildings and lots without changing their canonical IDs or applicability rules.

## Generation action requires both lot and construction stage — 2026-12-20

- The passport-backed generation button now has one shared availability rule: an active passport, an exact lot and an explicitly selected construction stage (including UNKNOWN) are all required before the action is enabled.
- If the passport contains exactly one apartment, the workspace selects that unambiguous lot automatically. With multiple apartments it leaves the choice empty; the owner must select the exact lot. Construction stage remains an explicit per-generation choice and is never inferred.
- Changing either selection recalculates availability and still invalidates any in-flight generation. Adding a new lot may select it, but no longer bypasses the construction-stage choice.
- The server-side generation handler continues to validate both values; this change aligns the UI with that existing contract and avoids a misleading enabled action.
- Focused regression coverage updated in tests/content-studio-passport-readiness.test.ts. Verified on main by CI run [50619704345](https://github.com/geelylearning-droid/Avito/actions/runs/50619704345): TypeScript and 1,245 tests passed, 1 skipped, 0 failed; repository sanity passed. Security scan [50619704413](https://github.com/geelylearning-droid/Avito/actions/runs/50619704413) passed.

### DOCX intake friction reduction — 2026-12-20

The DOCX workspace now explains its actual automation: exact label/value suggestions are preselected when there is exactly one passport subject at the required scope. The operator reviews those suggestions and manually maps only ambiguous or unrecognized rows; multi-building and multi-lot targets are never guessed. Extracted values remain CANDIDATE until reviewed. This is a wording/workflow clarity improvement; it does not change mapping or fact-review rules.


### DOCX label recognition — common developer wording — 2026-12-20

The deterministic label mapper now recognizes additional exact, unambiguous variants commonly used in editable developer documents: total apartment area expressed as “общая площадь” with square-metre units, apartment/lot price, developer legal name, residential-complex name and building name. Similar-but-not-equivalent labels such as kitchen area remain unmapped. Suggestions still require an explicit exact target where scope contains multiple subjects, and every imported value remains CANDIDATE.


### DOCX mapping — remove the redundant apply click — 2026-12-20

When the passport contains multiple buildings or apartments, selecting the exact target now immediately applies only the recognized suggestions for that subject and scope. The separate “fill mappings” button is removed. Unique-subject suggestions remain preselected on load; ambiguous targets are still never guessed, and imported facts remain candidates for review. This removes one unnecessary interaction without changing the mapping contract.


### Batch DOCX intake — 2026-12-20

The passport upload control accepts up to 10 DOCX files in one selection (each up to 5 MB) and stores them sequentially as immutable passport versions, using the latest returned version for each next upload. The most recently uploaded document opens for mapping; all uploaded documents remain selectable in the existing document picker. A failed later upload reports how many earlier documents were saved, preserving partial progress instead of hiding it. This removes repetitive file-picker cycles while retaining per-file extraction and source evidence.


### Official developer editable-document collection — 2026-12-20

The official-site collector downloads up to three discovered same-origin DOCX or RTF documents per run (5 MiB per file), validates DOCX ZIP signatures and RTF headers, and persists original bytes as passport artifacts with source URL, SHA-256, filename, media type and uploader metadata. The latest downloaded editable document is selected and its format-specific extraction runs through the shared stored-artifact endpoint. PDF and other document links remain discoverable but are not downloaded or parsed. Assignment-only follow-up runs do not redownload documents.

### Форматы документов в MVP — решение владельца, 2026-12-20

- DOCX остаётся основным редактируемым форматом входных материалов; существующий сбор с сайтов застройщиков и паспортный разбор DOCX сохраняются.
- RTF реализован в том же сквозном пути: загрузка оригинала, извлечение текста и таблиц в изолированном WebAssembly worker, явное сопоставление фрагментов с объектом и полем, сохранение исходника и кандидатов фактов с происхождением. RTF также повторно извлекается из оригинала и включается в ограниченный исследовательский контекст генерации. Парсер проверен нативными fixtures, WASM smoke-тестом и общим CI; реальная приёмка на документах застройщиков остаётся отдельной непроверенной частью.
- PDF исключён из MVP. PDF-поддержка не должна присутствовать в интерфейсе, API или паспортном разборе до отдельного решения владельца. Возвращаться к ней имеет смысл только если реальные материалы застройщиков регулярно доступны исключительно в PDF; тогда рассматривать PDF как формат извлечения источника, а не редактируемый рабочий документ.
- XLSX остаётся отложенным.


### RTF implementation — end-to-end integration — 2026-12-20

- Implemented the byte-oriented MIT `rtf-parser-tt@0.7.0` WebAssembly adapter. The isolated Node worker receives original bytes, runs with bounded memory/stack and a 10-second default timeout, and returns structured parser output; it does not fetch URLs or render embedded content.
- The authenticated passport upload accepts DOCX and RTF (up to 10 files per batch, 5 MiB each). Original bytes, filename, media type, uploader, timestamp and SHA-256 are persisted as immutable artifacts.
- The official developer-site collector discovers and downloads same-origin DOCX and RTF files, validates the appropriate file signature/header, and stores the original artifact with source URL and provenance. The latest editable artifact is selected for stored extraction.
- Stored artifact re-extraction dispatches by media type. Extracted paragraphs and table cells receive stable locators; explicit operator mappings create evidence-linked CANDIDATE facts in a new immutable DRAFT passport version. Stored binaries are not duplicated when mappings are saved.
- Coverage includes Windows-1251 bytes, Unicode/Russian text, table-cell boundaries, malformed input, binary-run skipping, original-byte persistence, stored re-extraction, explicit mapping, candidate status and DOCX regression. Full CI is green: run [50627586210](https://github.com/geelylearning-droid/Avito/actions/runs/50627586210) passed TypeScript and **1,257 tests, 1 skipped, 0 failed**; security scan [50627586160](https://github.com/geelylearning-droid/Avito/actions/runs/50627586160) passed.
- Known parser boundary: upstream table separators are normalized from tabs/newlines. Ambiguous literal tabbed paragraphs and malformed/unsupported table structures produce warnings; review the original artifact before mapping such content. This is not a guarantee of lossless handling of every RTF feature.
- PDF remains excluded from MVP; XLSX remains deferred. Browser/operator acceptance on real developer files and production database operations remain unverified; the synthetic disposable-database process restart is covered by the current integration fixture.


### DOCX three-column label/value/unit tables — 2026-12-20

The passport mapper now handles the common three-cell developer-table shape “label | value | unit” when the label exactly matches a supported field and the trailing unit is explicitly recognized for that field. The value cell alone is mappable; label and unit remain visible context, and the original unit is carried into the candidate fact. Unknown units and other multi-column rows remain manual rather than guessed. This removes a repetitive mapping step without weakening exact subject selection or candidate review. A new RTF worker regression passes extracted three-cell rows through this same mapper and verifies the exact value-cell locator, recognized area field and preserved `м2` unit; RTF does not introduce a parallel mapping implementation.

### Ambiguous passport aliases at generation — 2026-12-20

When multiple verified passport fact keys resolve to the same canonical copywriter field, identical values are deduplicated and one evidence-backed fact is passed forward. Different values for the same output field remain a factual conflict and block generation rather than allowing array order to choose the advertised characteristic. Focused regression tests cover both matching and conflicting area aliases. This avoids unnecessary interruption when duplicate aliases corroborate the same value while preventing a wrong area or other characteristic from silently reaching the listing.


### Owner-context Unicode truncation — 2026-12-20

Bounded document-context excerpts now truncate only at Unicode code-point boundaries. A UTF-16 surrogate pair is never split, so supplementary characters cannot be corrupted at the excerpt budget edge. Regression coverage verifies the exact boundary and retains the existing truncation diagnostic.

### Generation selection changes invalidate stale output — 2026-12-20

Changing the selected apartment or construction stage now invalidates any in-flight generation response, hides the prior listing so it cannot be mistaken for the new selection, clears stale loading/error status, and recalculates whether generation is available. The owner is told to generate a new draft for the changed inputs. Regression tests cover the shared handler and both selection controls. This does not alter saved historical listing versions.


### Inline DOCX paragraph label/value mapping — 2026-12-20

The existing DOCX/RTF mapping flow now recognizes an exact supported label followed by a colon in ordinary paragraphs, for example “Площадь квартиры: 42,6 м²”. The operator sees the value as the candidate and the label as context. During ingestion the adapter re-parses the immutable source excerpt and strips the label only when the selected field and scope match the exact suggestion; evidence retains the full original paragraph and the fact remains CANDIDATE. Partial labels such as “Площадь кухни” remain unmapped. This extends the existing mapper rather than adding another parser or trusting client-supplied values.


### Three-column source-status rows — 2026-12-20

The existing mapper now recognizes the synthetic three-column shape “field | value | source status”. It maps only the value cell when the field label is exact and the trailing cell begins with a known source-status marker such as “Подтверждено”, “Заявлено”, “Указан”, “Требует”, “РАСХОЖДЕНИЕ” or “Проверить”. The status is shown in the operator UI as context, never treated as a verified fact. Evidence retains the full source row, including its label and status. Unknown third-column content remains manual rather than guessed. “Название проекта” is recognized as the complex name field.


## Owner clarification — ЖК passport as product and positioning intelligence (2026-12-20)

**Owner direction updated 2026-12-21:** the default input is one ЖК name or public URL. The system must research the project itself through permitted, relevant sources; optional owner materials enrich the result but are not prerequisites. Research must be targeted to buyer decisions and listing quality, not an exhaustive crawl. It should resolve identity, collect core product facts, prioritize useful location context, examine qualitative buyer language and a few comparable projects only when needed, then synthesize a small set of ICP/JTBD, pains/objections, practical benefits, marketing hooks, positioning and lead-magnet hypotheses.

This is a distinct workstream from Listing Studio. Passport Builder outputs the factual passport plus a versioned Complex Marketing Profile (product summary, positioning, characteristic → advantage → buyer relevance mappings, relevant nearby destinations and walking times, differentiators, audience/use-case hypotheses, USP hypotheses and their supporting fact references). Listing Studio consumes that structured output with the selected lot and buyer context; it does not re-parse raw developer documents or redo project-level positioning.

Walking accessibility is its own location-enrichment task: use owner-supplied destination/time information as provided, or obtain a pedestrian-route result when location enrichment is explicitly required. Never convert straight-line distance into a claimed walking time. Do not infer missing distances or amenities.

The detailed input/output contract and quality criteria are in [ЖК Passport Builder — product intelligence contract](COMPLEX_MARKETING_PROFILE.md). The deterministic profile builder, owner-visible preview and version-bound Listing Studio hand-off are implemented. Autonomous name/URL discovery, bounded multi-source research and the full buyer/marketing synthesis remain unimplemented and are now the next Passport Builder priority. The search method is specified in [Targeted ЖК Research Protocol](../skills/avito-property-passport/references/TARGETED_JK_RESEARCH_PROTOCOL.md). The Passport Builder and Listing Studio workstreams should advance in parallel using synthetic fixtures where necessary.


### Initial deterministic ЖК marketing-profile builder — 2026-12-20

**Implemented in code; integration and quality expansion pending.** Added `buildComplexMarketingProfile()` as a separate Passport Builder application module. It consumes the canonical passport facts and produces:
- source-linked project characteristics;
- a first deterministic set of characteristic-to-advantage interpretations;
- buyer-use-case and positioning hypotheses;
- preliminary USP hypotheses explicitly qualified as hypotheses;
- an optional nearby-destination input contract that preserves owner-supplied or pedestrian-route walking metrics and never invents missing times;
- diagnostics for missing characteristics, unmapped benefits and missing pedestrian metrics.

Candidate owner-supplied facts with values remain usable as working inputs; rejected, unknown and conflicted facts are excluded. This does not independently audit or re-verify owner-supplied facts. Unmapped characteristics remain in the profile rather than being discarded. The module is pure and does not yet persist profiles, perform route lookups, generate rich model-written positioning, or feed Listing Studio. Focused deterministic tests cover these boundaries. Do not describe the overall Passport Builder as complete.


### Versioned marketing profile consumed by Listing Studio — 2026-12-20

The deterministic Complex Marketing Profile is now rebuilt from the exact immutable passport version and passed to the existing single-call copywriter. The profile includes only project-level facts, the selected lot's building facts and the selected lot's facts; other lots/buildings are excluded. It is editorial context only, while factual claims remain limited to the exact allowed facts. Regression coverage verifies version binding and cross-lot isolation. CI and Security Scan passed: [CI](https://github.com/geelylearning-droid/Avito/actions/runs/50653823736), [Security](https://github.com/geelylearning-droid/Avito/actions/runs/50653824063). No duplicate store, second model call or third-party dependency was added.

**Current boundary:** the deterministic profile and owner-visible preview exist, but they currently transform passport facts already in the system; they do not discover sources from a single ЖК name/URL or produce the full ICP/JTBD, objection and hook research. Do not duplicate the profile builder or create a second marketing database. Extend the existing intake and profile contract.


### Owner-visible Complex Marketing Profile — 2026-12-20

The Passport workspace now includes a read-only marketing-profile preview derived from the latest immutable passport snapshot. It separates source characteristics, practical buyer advantages, positioning directions, USP hypotheses, nearby destinations and diagnostics. Each characteristic exposes its source fact reference; interpretations and USP hypotheses are explicitly qualified rather than presented as proven competitive advantages. No separate profile store, second model call or paid dependency was introduced.

The preview refreshes through the shared passport-version refresh path after passport mutations, and clears the previous profile while a new version is loading so an old project's profile is not mistaken for the current one. The profile response is version-stamped and stale responses are ignored. Commit `698ac56b4a0a676e60180873628cc9714905f433` introduced the panel and endpoint; `c73fd76c7bcff478a647281aaecbf8dd96890f65` closed the refresh/stale-display gap. CI and Security Scan passed for the latter commit.

**Profile slice completed at `f50f0fe`:** the existing deterministic rules now cover the apartment-level mappings listed below, with fact-level provenance and negative/zero safeguards. Further semantic expansion is not the next priority; it requires a demonstrated missing buyer-relevant interpretation. Nearby pedestrian-route enrichment remains optional.


### Deterministic apartment-level marketing insights — 2026-12-20

The existing Complex Marketing Profile builder now derives a bounded set of buyer-relevant interpretations from explicit apartment facts that were previously retained only as characteristics: separate-bedroom area, kitchen/kitchen-living area, recognized layout patterns (kitchen-living room and isolated rooms), separate storage, and balcony/loggia/terrace presence. Every derived advantage links to the exact source fact; LOT scope remains distinct from building and complex facts. Absent, negative and zero-valued features do not create advantages. These are editorial interpretations, not proven demand or conversion claims. No new store, AI call, routing dependency or profile subsystem is introduced.


### Synthetic generator-quality benchmark review — 2026-12-20

**Status: manual review completed; first-screen prompt contract tightened; live output quality remains unverified.** The nine canned outputs from the three synthetic scenarios were reviewed against the approved rubric. The highest-impact recurring weakness was the split between basic lot orientation and buyer-specific proof: FACT_FIRST often omitted the buyer argument, while LIFESTYLE often omitted the ЖК identity/core parameters. The existing OpenAI prompt now requires these elements to work together in the first 200 description characters and requires a quantified buyer-relevant title when trusted evidence exists. A mocked-request regression protects the instruction. The full finding and limitations are recorded in `GENERATOR_QUALITY_BENCHMARK.md`.

This closes the repository-verifiable prompt-alignment slice only. The fixture texts are not live generations; no claim is made that the 9/10 editorial target is now met. No new scoring engine, model call, browser framework, lead-magnet registry or paid service was added. Browser/operator and clipboard acceptance remain deferred, not blockers for repository-first development.


**Current next action — Passport Builder research:** finish name-only discovery only through a verified, permitted source. The official ЕИСЖС API is not an anonymous/free endpoint: its current integration process requires formal onboarding/agreement and its commercial offering includes tariff/optional paid access; treat it as NOT_AVAILABLE until the agency has approved access and terms. The source registry records the official process. Do not reverse-engineer endpoints, scrape search engines, or assume public-page visibility grants crawl permission. Continue direct user-URL research through the existing bounded intake. Buyer voice is a separate evidence track: current ЦИАН and Яндекс Недвижимость terms do not authorize the automated collection/commercial reuse path required here. Prioritize authorized first-party CRM/interview imports, owner-supplied research, or a documented licensed API. Until then, buyer voice is NOT_AVAILABLE and deterministic ICP/JTBD output remains explicitly hypothetical. Keep the existing passport/profile store and copywriter hand-off; no paid APIs, live model calls, second store or parallel agent framework. Browser/operator acceptance and live-model copy quality remain separate deferred validations.

### Evidence-linked buyer intelligence in the existing Complex Marketing Profile — 2026-12-21

The existing deterministic profile now derives up to four supported ICP/JTBD hypotheses, possible buyer pains and objections, and up to five project-level marketing hooks. Every insight and hook carries the exact supporting advantage and passport fact IDs. Unsupported audiences are omitted rather than populated with generic buyer personas. All ICP/JTBD/pain/objection language is explicitly qualified as a hypothesis: it is not represented as interview evidence, demand statistics, competitor research or validated conversion insight. Hooks are assembled only from existing evidence-linked advantages. This is a deterministic first synthesis layer; source-backed qualitative buyer research, independently evidenced triggers/alternatives, lead-magnet fit and model-written synthesis remain separate follow-up work. No second profile store, extra model call, paid API or manager workflow is introduced.\n
### Exact currency required for abbreviated price evidence — 2026-12-21

Both shared semantic fact matching and investment-angle entry-price checks now require an explicit ruble marker (`₽` or `руб.`) when matching a shortened `млн` price to an exact passport amount. A quantity such as `6,45 млн пользователей` can no longer be mistaken for `6 450 000 ₽`. Regression coverage verifies both the valid currency-marked form and the invalid unrelated-unit form. This tightens evidence matching only; it does not add a publication gate or change the generator's wording policy.


### P1.63 — Mobile readability in the synthetic generator benchmark (2026-12-21)

**Implemented and verified at PR head `d2118e1836707b0ec612a67762a2870d6ff50159`.** The six existing deterministic variants had several compound opening sentences that exceeded the editorial readability target. The fixtures now separate apartment orientation, buyer-relevant layout explanation and missing-investment-input statements into shorter sentences without changing facts, first-screen arguments or the owner-selected presentation CTA. The existing synthetic benchmark now asserts average sentence length ≤15 words, no sentence over 25 words, no paragraph over 85 words, and a GOOD readability diagnostic for every applicable variant. No new evaluator or generation path was introduced.


### P1.64 — Buyer-fit proof and commercial benchmark score (2026-12-21)

**Implemented and verified at PR head `d2118e1836707b0ec612a67762a2870d6ff50159`.** The deterministic benchmark now supplies the scenario audience to the existing review pipeline and each applicable variant includes a practical, fact-linked buyer-fit sentence. The six cases are checked against the existing editorial acceptance report: total score ≥9/10 and full 2/2 scores for HOOK, JTBD and LEAD_MAGNET. Passport completeness remains separately `NEEDS_DATA`; this assertion does not change generation, save or export permissions. No new critic or scoring system was added.

### P1.65 — preserve the no-Brief first-screen fallback

The NEW_BUILD prompt now conditions buyer-priority wording on a Buyer Brief actually being supplied. Without a brief, it uses a fact-linked provisional buyer hypothesis when available; otherwise it leads with the strongest distinctive verified property fact. This preserves the one-input workflow without inventing or overfitting a buyer task.

### P1.66 — remove synthetic first-response fulfilment

Removed the demo-only first-reply simulation and its isolated unused module. The synthetic demo now ends at the listing and its CTA; it does not invent presentation contents, simulate delivery, or introduce a post-lead qualification workflow. Production lead handling was not changed.

### P1.67 — reject qualitative payback guarantees

The investment critic detects unsupported qualitative promises about guaranteed payback or secured yield even when missing rental/operating data is disclosed elsewhere. Honest statements that the return cannot yet be assessed remain allowed.

### P1.68 — issue-specific critic repair guidance

Repair instructions now match the detected issue: unsupported return promise, missing entry parameter, missing financial context or ungrounded lifestyle feature. The critic no longer sends unrelated Buyer Brief strategy guidance for every angle-related issue.

### P1.69 — preserve the mandatory presentation CTA during optional-offer repair

When an unrelated optional asset is unavailable, repair guidance removes only that optional offer and explicitly preserves the final CTA requesting the detailed ЖК presentation in Avito chat. It adds no delivery-time or automatic-send promise.

### P1.70 — canonical Buyer Brief evidence mapping and first-screen alignment

The existing Buyer Brief analyzer now recognizes the canonical apartment-level passport keys `kitchenLivingAreaM2`, `bedroomOneAreaM2` and `bedroomTwoAreaM2` for layout/room-separation needs, plus `universityDistanceM` for an explicit university-proximity preference. This prevents relevant evidence from being dropped simply because the passport uses canonical lot-specific keys rather than generic kitchen/bedroom aliases.

The family FACT_FIRST headline now leads with the 19.6 m² kitchen-living area, which is directly relevant to the shared-family-space need. The investor INVESTMENT headline combines the verified 6.45m ₽ entry price with the 900 m university distance; the copy continues to state that proximity does not prove rental demand and that missing rent/vacancy/cost data prevents a payback assessment. No demand, yield or return claim was added.

The existing six-variant synthetic benchmark verifies the first-screen and buyer-fit contract, mobile readability, and total score ≥9/10 with HOOK, JTBD and LEAD_MAGNET each 2/2. At exact PR head `d2118e1836707b0ec612a67762a2870d6ff50159`, TypeScript passed; 1,372 tests passed, 1 skipped, 0 failed; repository sanity passed; Security scan passed. CI: https://github.com/geelylearning-droid/Avito/actions/runs/50867301127. Security: https://github.com/geelylearning-droid/Avito/actions/runs/50867301257.

PR #353 remains open and unmerged. No live OpenAI call, paid API, production migration, merge or deployment was performed.

### P1.71 — explicit visible-text fields in developer-page intake

The existing page extractor now converts only narrow, explicitly labelled visible-text patterns into low-confidence passport candidates: a clearly named ЖК in an H1, a labelled ЖК address, and a labelled developer name. General marketing paragraphs remain research context and are not promoted into passport facts. H1 headings may be short so a concise explicit project name is not discarded before parsing.

Each extracted candidate remains `CANDIDATE`, is assigned only to the caller-supplied COMPLEX subject when strict subject hints are enabled, and retains the exact source block separately from its normalized field value. The collector records the evidence locator as `TEXT_EXCERPT`, not a CSS selector. A visible H1 plus a labelled city/street address can resolve project identity without requiring JSON-LD, while an unlabelled heading or generic marketing copy still cannot.

Regression coverage verifies the extractor, identity resolver, collector-to-passport candidate mapping, exact excerpt preservation and scope/provenance. At exact PR code head `f51d702d0e20850809b08bf7b70261e689a9b289`, TypeScript passed; 1,379 tests passed, 1 skipped, 0 failed; repository sanity passed; Security scan passed. CI: https://github.com/geelylearning-droid/Avito/actions/runs/50870717619. Security: https://github.com/geelylearning-droid/Avito/actions/runs/50870717710.

This is deliberately not general-purpose NLP extraction: no unlabelled claims, handover timing, amenities, price or apartment characteristics are inferred from arbitrary prose. All candidate facts remain unverified. PR #353 remains open and unmerged; no production deployment occurred.

### P1.72 — explicitly labelled building floor count

The visible-text extractor now recognizes only an explicit `Этажность` / `Количество этажей` label, optionally qualified as the building/corpus, followed by a bounded integer count. It emits `property.floors_total` with BUILDING subject hint, maps only to `building.floors_total`, and retains the exact source excerpt. The value is not assigned to COMPLEX or LOT. Official developer source authority is already permitted by the existing building characteristic policy; no authority rules were weakened.

### P1.73 — keep commissioning and key handover distinct

The visible-text extractor separately recognizes the explicit labels `Ввод в эксплуатацию` and `Передача ключей`, with a bounded year/quarter or calendar date. These map to `building.commissioning` and `building.handover` respectively, always at BUILDING scope. Generic `Срок сдачи` is intentionally not interpreted as either event. Both facts remain CANDIDATE and preserve their exact source excerpt. Regression tests verify distinct values, scope mapping and existing official-document policy.

At exact PR code head `f51d702d0e20850809b08bf7b70261e689a9b289`, TypeScript passed; 1,379 tests passed, 1 skipped, 0 failed; repository sanity passed; Security scan passed. CI: https://github.com/geelylearning-droid/Avito/actions/runs/50870717619. Security: https://github.com/geelylearning-droid/Avito/actions/runs/50870717710.

PR #353 remains open and unmerged. No merge, production migration, or deployment was performed.


### P1.74 — explicit label/value rows in developer-page tables

The existing visible-text extractor now reads only two-cell HTML table rows as a labelled candidate context (label: value). Existing strict field recognizers then decide whether the label and value are sufficiently explicit; building facts remain BUILDING-scoped, CANDIDATE and evidence-linked. Rows with three or more cells are deliberately skipped because units and source-status columns require separate interpretation; no generic table NLP or guessed mapping was added. Regression coverage verifies floor-count and key-handover extraction, exact normalized row excerpt and row locator, plus rejection of an unsupported three-column apartment-area row.


### P1.75 — explicitly paired definition-list facts in developer pages

The existing visible-text extractor now recognizes unambiguous HTML definition-list pairs (dt followed by exactly one dd) as labelled context for the same strict field recognizers used by paragraphs and two-cell tables. Candidate facts retain the exact normalized label/value excerpt and a dl term/definition locator. Multiple definitions for one term are skipped rather than choosing an alternative; generic ambiguous labels remain unclassified. Building facts continue to be BUILDING-scoped and unverified. Regression tests cover floor count, key handover, generic Срок сдачи rejection and multi-definition ambiguity.


### P1.76 — retain concise labelled building list items

The existing visible-text projection now retains short list items (minimum four characters) rather than applying the paragraph-length threshold. The same strict explicit-label recognizers remain responsible for creating passport candidates; unlabelled list content is context only. This captures compact developer-page specifications such as “Этажность: 25” without broadening field recognition or weakening subject scope. Regression coverage verifies short floor-count and key-handover list items, exact excerpts and BUILDING scope.

### P1.77 — support wrapped HTML definition-list pairs

The existing visible-text extractor now reads `dt`/`dd` pairs nested inside ordinary `div` wrappers within a `dl`. It preserves the same strict label recognizers, exact normalized source excerpts, BUILDING scope and deterministic term/definition locators. Traversal does not enter definitions or nested lists, and multiple definitions for one term remain ambiguous and are skipped. Regression coverage verifies wrapped floor-count and key-handover pairs. No general HTML flattening or broader fact inference was added.
### P1.78 — exclude hidden definition-list content

Definition-list traversal now applies the same hidden-node and non-content exclusions used by the visible-text projection before collecting `dt`/`dd` entries. This prevents CSS-hidden wrappers or hidden definitions from becoming passport candidates when the extractor handles `div`-wrapped pairs. Regression coverage uses valid HTML markup and verifies hidden floor-count content is excluded while a visible key-handover pair remains extractable. Field recognizers, source authority and BUILDING scope are unchanged.

### P1.79 — reject invalid pedestrian metrics in the marketing profile

Nearby-destination advantages now accept only finite, strictly positive walking times or distances. Zero, negative, `NaN` and infinite values are treated as missing and produce the existing missing-walking-metric diagnostic instead of becoming buyer-facing claims. If one metric is invalid but the other is valid, the valid metric is retained. The change does not add a routing provider, infer walking time, or alter owner-supplied versus pedestrian-route source policy. Regression coverage verifies invalid values, valid-distance fallback and the diagnostic.


### P1.80 — evidence-backed JSON-LD and Microdata building/lot hierarchy

The existing structured-page extractor retains JSON-LD and Microdata subject entities and explicit parent-child links for `hasPart`, `containsPlace`, `containedInPlace` and `isPartOf` / their `itemprop` equivalents. The Passport Builder resolves only an exact complex identity and valid COMPLEX → BUILDING → LOT chains; it creates buildings and numbered lots in the initial immutable DRAFT. Discovered pages are assigned only when their resolved entity IDs match the seed hierarchy. Relative JSON-LD `@id` and Microdata `itemid` values are normalized against the source page URL so identical fragments on different pages cannot collide. Strict subject hints keep facts under the correct scope; a page can map distinct BUILDING and LOT candidates independently, while multiple candidate subjects within the same scope remain ambiguous. Repeated IDs with conflicting names/scopes/references are quarantined within each structured graph and their hierarchy edges are removed; ambiguous parent links, unsupported cross-level links, unlinked entities and lots without explicit unit references remain unassigned. Disposable-PostgreSQL HTTP integration verifies the one-URL journey, persisted hierarchy and BUILDING/LOT fact scope for both formats. CI: 1,392 passed, 1 skipped, 0 failed. Representative live developer-source acceptance and cross-format canonical identity edge cases remain open.


### P1.81 — deduplicate developer pages by safe canonical identity

The collector now extracts each fetched page before deduplication and uses its declared HTML canonical URL as a deduplication key only when it resolves to the same HTTP(S) origin as the fetched page. Relative canonical paths are resolved against the fetched URL; fragments, trailing slashes and query ordering are normalized consistently. Cross-origin, credential-bearing or invalid canonical URLs fall back to the fetched URL and cannot redirect evidence identity. The actual fetched URL remains the artifact/source URL and the base for relative JSON-LD/Microdata IDs. Regression coverage verifies two distinct page URLs sharing a same-origin canonical URL are collected once and an off-origin canonical declaration is ignored.


## Next validation — live official developer pages

The existing `scripts/passport-live-smoke.ts` checks three project landing pages after a `robots.txt` preflight, validates resolved complex identity, and asserts candidate facts retain the expected source and COMPLEX scope. The `Passport live-site smoke` workflow now triggers on pushes to both `feat/passport-research-engine-v2` and `feat/evidence-backed-buyer-intelligence`, in addition to manual dispatch. The live run is the next acceptance gate; synthetic tests and CI do not substitute for it. No paid model calls, production access, merge or deployment are involved.


### Live-site smoke findings — 2026-12-21

The first automated live-site run (`50895850940`) completed collection but failed its original three-site/two-multi-page threshold. `Дом 48` and `Эклипс` each resolved official complex identity and produced four COMPLEX-scoped candidate facts; `Дом 48` had two assigned pages. The `Облака` robots preflight timed out and was skipped. Cross-project pages on the shared `semya.group` host and apartment-selection pages on `rzv.ru` were left unassigned without explicit subject evidence; repeated `choice-flat` canonical variants were deduplicated. This is useful negative-scope evidence, not proof that structured building/lot hierarchy works on real sites. The smoke now retries robots timeouts once and emits per-page structured entities/relations, cross-page identity conflicts/references, and seed hierarchy resolution. The next run will distinguish absence of published graph data from a parser or resolver defect. The workflow now runs only when collector/resolver/smoke files or its own definition change, avoiding repeated external requests for unrelated commits.


### Live structured-data acceptance — first cohort, 2026-12-21

The revised live smoke completed successfully on all three permitted official pages after retrying one transient `robots.txt` timeout: Облака, Дом 48 and Эклипс. It collected 12 COMPLEX-scoped candidate facts (four per site) across two multi-page collections. Importantly, the 25 fetched page extractions contained **zero structured subject entities and zero hierarchy relations**; all three seed-page hierarchy resolutions therefore returned zero buildings and zero lots, and no cross-page entity conflicts/references could be evaluated. This does not demonstrate a hierarchy parser defect: the selected live pages did not publish the explicit JSON-LD/Microdata graph the feature requires. The next live cohort is Z-town, ЖК «Бунин» and ЖК «Крымский квартал», selected from official developer pages to test whether richer structured graphs are available. Continue to fail closed; do not infer building/lot hierarchy from URLs, page proximity or listing text.


### Live-site smoke — second cohort source access

The first second-cohort attempt did not collect any project pages: Z-town returned HTTP 406 during robots preflight, the requested Бунин path was explicitly disallowed by `robots.txt`, and the `www.dsk.vrn.ru` hostname failed TLS certificate validation. These are source-access outcomes, not permission to bypass controls. The smoke now uses the canonical non-www DSK project URL and two other official project pages (ЖК «Лето» and ЖК «Городские сады»). `robots.txt` remains a hard gate; denied or unverifiable pages are skipped.


### D — server-side HeiGIT POI and pedestrian-route adapter, 2026-12-22

Added `src/integrations/geospatial/heigit-client.ts` as an isolated server-side integration boundary. It uses the current `api.heigit.org` endpoints: Photon forward geocoding, OpenPOIService POI search, and the OpenRouteService `foot-walking` matrix. Project lookup is constrained by country and must match the requested project/address and locality without relying on a deprecated confidence field; ambiguous or mismatched results fail closed. POI search uses a bounded radius (1,500 m default), explicit supported OSM category IDs, and a maximum of 20 returned destinations. Pedestrian distances and durations are requested together in one origin-to-many-destinations matrix call. Unreachable destinations are omitted rather than assigned straight-line or estimated walking metrics. OSM numeric type codes are normalized to node/way/relation for evidence URLs. The adapter returns provider, observation timestamp and attribution metadata.

`HEIGIT_API_KEY` and timeout are documented in `.env.example`; the key is never placed in a URL or returned in errors. The key is optional at application level and must be configured only in server-side secret storage. Tests use mocked responses and cover geocoding mismatch/ambiguity, OSM numeric IDs/categories, matrix alignment, unreachable destinations, timeout/config bounds and sanitized provider errors. **No live HeiGIT request was made, no key was added, and the adapter is not yet wired into passport persistence or copy generation.** The next step is a versioned passport POI/evidence contract and automatic marketing-profile hydration, followed by durable cache and server workflow integration. HeiGIT confirms Standard-plan commercial use is allowed within quotas, but its results are CC-BY-SA 4.0 and attribution/license terms must be respected; there is no SLA.
