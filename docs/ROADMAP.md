# Roadmap — Content Studio MVP

> **Requirements map:** [MVP requirements, implementation inventory and research decisions](MVP_REQUIREMENTS_MAP.md) is the working decomposition for the owner journey. It separates required outcomes from existing code, GitHub research candidates and deferred scope. Update it when a requirement or implementation status materially changes.
## Current verified checkpoint — 2026-12-20

Last fully verified code baseline: `6b2a178795dc9650b95f5901395e65531d2f6587` ([commit](https://github.com/geelylearning-droid/Avito/commit/6b2a178795dc9650b95f5901395e65531d2f6587)). CI run [50644860177](https://github.com/geelylearning-droid/Avito/actions/runs/50644860177) passed repository sanity, TypeScript and **1,274 tests passed, 1 skipped, 0 failed**. Security scan [50644860243](https://github.com/geelylearning-droid/Avito/actions/runs/50644860243) passed. RTF WebAssembly native fixtures and Node WASM smoke tests passed in [50625520304](https://github.com/geelylearning-droid/Avito/actions/runs/50625520304).

The generation availability fix is verified: the UI requires an active passport, exact lot and explicit construction stage; selection changes and generation completion use one shared rule.

The disposable-PostgreSQL HTTP integration fixture now continues a presentation-backed DRAFT passport through generation, direct edit-save and a real Content Studio server-process restart against the same database. A fresh process recovers the immutable successor with the exact presentation attestation, passport/lot/stage lineage and version-scoped structured characteristics used for Avito export. This verifies persistence across an application-process restart in an isolated synthetic database; it does not verify production database operations, browser/clipboard behavior, live model quality or real offer fulfilment.

The same disposable-PostgreSQL HTTP fixture now exercises the version-bound subject-addition endpoint: it adds a lot to an existing building, adds a new building and its first lot in one operation, verifies all three immutable snapshots directly in PostgreSQL, and confirms a stale expected-version request receives HTTP 409 without changing the latest version. CI run [50644860177](https://github.com/geelylearning-droid/Avito/actions/runs/50644860177) passed all 1,274 tests (1 skipped); security scan [50644860243](https://github.com/geelylearning-droid/Avito/actions/runs/50644860243) passed. This is synthetic route/database evidence, not browser/operator acceptance.

DOCX field suggestions support exact inline paragraph label/value pairs, populated two-cell label/value rows and three-cell label/value/unit or label/value/source-status rows only when the label and trailing context are recognized; unknown context, partially empty rows and other multi-column layouts are not auto-interpreted. Suggestions cover the existing passport fields for area, rooms, price, currency, apartment name/description, city, address, developer, complex/building description and address, and postal code. DOCX import is split into focused modules: `docx-passport-field-suggestion.ts` recognizes exact field labels; `docx-passport-mapping.ts` builds mapping candidates and applies recognized suggestions. Unit tests cover exact matches, Russian normalization, ambiguous partial labels, empty cells, ordinary text blocks and explicit target selection. In simple two-cell rows, the label cell is context only and has no mapping control; only the value cell can be mapped. Batch application requires the operator to choose an exact passport subject; only suggestions with the same scope are applied, and Building/Lot targets are never guessed. Generic area/price/room labels require exact matches to avoid confusing total area/price with kitchen area or price per square metre. Exact building/lot targets are never guessed.

Avito export is direct and owner-controlled: title, description, full listing and structured characteristics have separate copy actions. Clipboard actions use the modern Clipboard API with a legacy textarea/`execCommand` fallback when unavailable or denied; this is repository implementation only, and real browser/Android WebView clipboard behavior remains unverified. Saved versions remain exportable even when the source passport has since changed. The primary card foregrounds editable copy and export actions; strategy reasoning and editorial notes remain available but collapsed by default. No compliance/readiness badge or approval state is presented as an export permission. Actual Avito placement is manual and decided by the owner.

The owner-selected presentation flow works from a DRAFT passport. Attaching the exact asset and buyer-benefit description is sufficient; there is no separate passport approval, rights-confirmation form, manager assignment or delivery-SLA requirement. The manager-facing passport approval panel/action has been removed; immutable version history and data-integrity checks remain. The legacy approval API is retained for compatibility but is not exposed in the operator UI. Missing presentation or offer metadata remains advisory and never blocks drafting, editing, saving or export.

The project remains in **late MVP implementation with repository-level verification**, not accepted browser/operator release. Core passport-backed generation, editing, immutable version history and Avito export exist; real browser usability, production database operations and real-material operator acceptance remain unverified; the synthetic disposable-PostgreSQL application-process restart is now covered.

The DOCX/RTF source-to-generation path is now repository-verified end to end: original artifact persistence, format-specific re-extraction, explicit candidate mapping and bounded research context. The next development cycle should focus on the remaining ready-listing journey friction, not add another document parser or duplicate subsystem. Work follows the owner-confirmed efficiency contract in [Development method](DEVELOPMENT_METHOD.md): one demonstrated obstacle, the smallest complete change, focused risk-based coverage, one coherent package/commit and one proportionate CI verification. Do not fragment related work, poll unchanged CI, or add features merely because they are technically possible.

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
- Generation uses selected-lot facts plus bounded, re-extracted owner DOCX/RTF research/prior materials as context. Every selling listing must present one concrete, buyer-relevant value proposition grounded in verified facts and end with exactly one clear Avito-chat CTA offering the detailed ЖК presentation. This is the fixed primary lead magnet; the generator must not omit it or make it conditional on a file, readiness flag, approval or SLA. The owner prepares and delivers the presentation; do not invent its contents or delivery timing. Mortgage calculation and viewing are future secondary services and must never replace the presentation CTA. Buyer Brief is optional enrichment, not a prerequisite; the system should still infer the strongest defensible buyer argument from available context. The dated owner-supplied Voronezh market note is strategic context only and its figures or mortgage claims must not be reused as public facts. The context loader prioritizes the eight newest source documents and allocates its character budget fairly; files beyond the limit and truncations are surfaced for review.
- Three owner-supplied premium listing examples («Садовые кварталы», «Шагал», «Прайм Парк») are synthesized in the canonical skill reference library and injected into the live copywriter prompt as a decision model for choosing argument order by property value source. Adapt patterns to the market/platform without copying facts or wording. All three are editorial references, not performance evidence.
- Prior ad examples inform creative patterns without copying wording or facts. Conversion winners are labelled proven only when metrics are attributable to exact listing versions with valid denominators, cohort scope and dates; unmeasured examples remain editorial references/hypotheses.
- Fact provenance, scope, applicability and freshness are preserved end-to-end; no invented facts or cross-lot leakage.
- Preserve source context and immutable version history. The owner remains free to export the current saved draft; the system does not issue publication permissions.
- Structured characteristics survive edit, history restoration and export.
- CI verifies the relevant repository behavior; CI is evidence, not the product outcome.
- Browser/operator acceptance is recorded separately when an appropriate low-friction route becomes available. Do not claim it based on unit tests or synthetic fixtures.

## 4. Current implementation summary

Export is a straightforward content handoff: the owner can copy title, description and structured characteristics from the saved version without obtaining a system-issued approval. Direct edit-save creates a successor version and preserves history without rerunning automated diagnostics; structured characteristics remain bound to the same content version as the draft.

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

For NEW_BUILD, the primary lead magnet is always the detailed ЖК presentation. Every selling text must offer it through exactly one clear, final, low-friction Avito-chat CTA, regardless of whether a presentation file or readiness metadata is attached. The generator must not decide whether the owner has a presentation or whether it should be offered; preparation and delivery belong to the owner. Do not invent presentation contents, delivery timing or guarantees. The listing's property-specific value proposition must be grounded in verified facts and tied to the buyer's likely task; generic chat invitations and empty promotional language are not acceptable. Mortgage calculations, approval and viewing are future secondary services that require real data/processes and never replace the presentation CTA. The owner decides what to publish; strong copy diagnostics are quality feedback, not a system publication-permission gate.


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

The owner is responsible for completeness and factual correctness of supplied project information. Passport Builder must not default to re-auditing those inputs. Its core job is to structure the supplied material and transform it into a commercially useful ЖК passport: understand the product concept, translate characteristics into practical buyer advantages, map the surrounding infrastructure and pedestrian accessibility, and derive differentiated positioning / USP hypotheses for relevant audiences.

This is a distinct workstream from Listing Studio. Passport Builder outputs the factual passport plus a versioned Complex Marketing Profile (product summary, positioning, characteristic → advantage → buyer relevance mappings, relevant nearby destinations and walking times, differentiators, audience/use-case hypotheses, USP hypotheses and their supporting fact references). Listing Studio consumes that structured output with the selected lot and buyer context; it does not re-parse raw developer documents or redo project-level positioning.

Walking accessibility is its own location-enrichment task: use owner-supplied destination/time information as provided, or obtain a pedestrian-route result when location enrichment is explicitly required. Never convert straight-line distance into a claimed walking time. Do not infer missing distances or amenities.

The detailed input/output contract and quality criteria are in [ЖК Passport Builder — product intelligence contract](COMPLEX_MARKETING_PROFILE.md). This is an owner-confirmed requirement; implementation and end-to-end acceptance remain pending. The Passport Builder and Listing Studio workstreams should advance in parallel using synthetic fixtures where necessary.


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

**Next blocker:** the owner cannot yet inspect the generated marketing profile as a separate Passport Builder result. Next implement a read-only view derived from the active immutable snapshot, clearly distinguishing source facts, buyer-advantage interpretations and USP hypotheses. This does not require separate persistence or a new AI call.


### Owner-visible Complex Marketing Profile — 2026-12-20

The Passport workspace now includes a read-only marketing-profile preview derived from the latest immutable passport snapshot. It separates source characteristics, practical buyer advantages, positioning directions, USP hypotheses, nearby destinations and diagnostics. Each characteristic exposes its source fact reference; interpretations and USP hypotheses are explicitly qualified rather than presented as proven competitive advantages. No separate profile store, second model call or paid dependency was introduced.

The preview refreshes through the shared passport-version refresh path after passport mutations, and clears the previous profile while a new version is loading so an old project's profile is not mistaken for the current one. The profile response is version-stamped and stale responses are ignored. Commit `698ac56b4a0a676e60180873628cc9714905f433` introduced the panel and endpoint; `c73fd76c7bcff478a647281aaecbf8dd96890f65` closed the refresh/stale-display gap. CI and Security Scan passed for the latter commit.

**Remaining profile gap:** the current builder is deliberately deterministic and narrow. Unmapped characteristics remain visible but do not yet become richer product insights; the product summary is still basic. The next targeted improvement is to test the existing rules against representative synthetic ЖК facts and expand only clearly grounded characteristic-to-advantage transformations. Nearby pedestrian-route enrichment remains optional; do not introduce a routing service until a concrete owner workflow requires it.
