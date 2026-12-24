# Roadmap — Content Studio MVP

## Authoritative MVP execution plan — 2026-12-24

> This is the current execution plan and supersedes older dated status/next-action statements below. Older sections are retained as implementation history; verify their SHAs and PR states before relying on them.

### Product outcome

Deliver one repeatable workflow that prepares **300–500 distinct apartment listings** with minimal manual work:

`inventory CSV/XLSX → existing ЖК passport and exact lot facts → owner-approved passport snapshot → durable per-lot generation → per-lot quality/readiness → deterministic category-specific Avito XML → stable feed artifact → authorized Autoload → per-item reconciliation`.

The ЖК passport and listing generation remain separate stages with a versioned handoff. The existing single-lot copywriter, editorial references, passport model, inventory importer and batch engine must be reused. Every listing must preserve apartment-level fact isolation and the owner's explicitly selected lead magnet with its exact title/value in one strong final CTA. Missing or ambiguous facts/offers must never be invented.

### Live implementation checkpoint

| PR | Role in the MVP chain | Verified state on 2026-12-24 |
|---|---|---|
| [#379](https://github.com/geelylearning-droid/Avito/pull/379) | CSV/XLSX inventory intake, existing passport/lot model, durable 1–500-lot generation, per-lot checkpoints/recovery, copywriting orchestration and owner-selected lead-magnet handoff | Draft/open; HEAD `a41afbebaece2c7c80e980b249132328591afaea`; CI [51406872233](https://github.com/geelylearning-droid/Avito/actions/runs/51406872233) and Security [51406872213](https://github.com/geelylearning-droid/Avito/actions/runs/51406872213) passed. CI jobs: typecheck/tests and repository sanity. Not merged/deployed. |
| [#380](https://github.com/geelylearning-droid/Avito/pull/380) | Pinned read-only Avito MCP runtime, Autoload category/schema reads and fail-closed category-aware XML preview building, inventory/read-sync capability | Draft/open; HEAD `b65b5e1c50f49928e34936f9a823848d5278f575`; CI [51559950293](https://github.com/geelylearning-droid/Avito/actions/runs/51559950293) passed. Base is #379 integration branch. Not merged/deployed. |
| [#392](https://github.com/geelylearning-droid/Avito/pull/392) | Batch-level read-only XML preview, per-lot readiness/compliance, category validation, durable batch recovery, passport-backed edit/re-review | Draft/open; HEAD `bc0222ceb41074f897c751bd6eea49e6f8e21bdf`; CI [51578916834](https://github.com/geelylearning-droid/Avito/actions/runs/51578916834) passed: **1,672 passed, 1 skipped, 0 failed**. In addition to CSV-to-preview acceptance, now covers real HTTP generation → immutable manual edit → explicit re-review against the exact approved passport, verifying owner-selected CTA title/value and persistence without mutating edited text. Base remains the earlier #380 SHA `b5468e2`; current #380 HEAD is `b65b5e1`, so reconcile the stacked base before any integration. Not merged/deployed. |

All three PRs are candidates in a stacked integration chain, not shipped product. Do not describe a capability as available on main or in production until the relevant changes are approved and integrated.

### What is implemented in the candidate chain

- CSV/XLSX apartment inventory intake up to 500 rows, stable external lot identity, source artifact/evidence, row-level validation, repeat-import handling and selective regeneration of changed lots.
- Durable 1–500-lot batch generation using the existing copywriter, with per-lot persisted checkpoints, idempotency/recovery and lease protection.
- Versioned passport approval and binding of each batch to the exact approved passport snapshot.
- Owner-selected lead magnet bound to the applicable passport/lot snapshot; no implicit presentation fallback or fabricated offer.
- Read-only Avito MCP runtime and Autoload category/schema retrieval; category-dependent field validation and local XML construction.
- Batch XML preview from persisted primary drafts, with fail-closed handling for incomplete/failed lots, stale or unverified price/availability, unsafe XML characters and invalid category metadata.
- Integrated CSV-to-preview HTTP acceptance using the real upload, approval, batch-generation and preview routes; verifies exact source artifact persistence, identical-file idempotency, selective changed-lot regeneration, stale-fact review and process-restart persistence. Its incomplete preview deliberately withholds XML when CSV-imported operator-confirmed attributes have not reached VERIFIED status.
- XML preview explicitly reports `published: false`. It is not an upload, hosted feed or evidence of Avito acceptance.

### Remaining delivery stages and exit gates

**Stage 1 — Prove the inventory-to-batch chain.**  
Current evidence includes the integrated one-changed-lot CSV → approved passport → durable generation → restart → fail-closed preview path, a separate two-lot complete-preview path, and separate 500-row import, 500-lot generation/checkpoint, 500-record XML-preview, retry and restart-recovery coverage. Do not duplicate those tests. The remaining cross-stage gap is a compact mixed-outcome batch (one successful lot and one failed/retried lot) only if it exercises behavior not already covered by the existing batch-store recovery tests. Preserve per-lot identity and terminal status; never report success while a lot is unresolved.

**Exit:** every input row is accounted for; every lot has a durable, explainable state; generated content remains bound to its exact lot and approved passport version.

**Stage 2 — Prove per-lot content quality and readiness.**  
Use the existing generator, Copy Critic and New Build Acceptance. Verify headline/first-screen specificity, grounded buyer/JTBD argument, accurate structured apartment facts, no invented claims, correct broker identity where configured, and exactly one final CTA using the owner-selected deliverable's exact title and buyer value. Editorial diagnostics remain advisory for editing; XML export readiness is a separate strict gate.

**Exit:** each lot is independently READY or has actionable blockers; one weak/failed lot does not erase successful drafts. The #392 HTTP regression also verifies that an explicitly re-reviewed manual edit reconstructs the owner-selected lead magnet from the exact approved passport and checks the exact CTA title/value.

**Stage 3 — Prove deterministic batch XML.**  
Use the exact selected real-estate category schema and the existing mapper/builder. Verify required/dependent fields, allowed dictionary values, stable feed IDs, correct lot-specific photo URLs/rights, escaping/CDATA, XML 1.0 safety, deterministic output and exact approved passport/version binding. Confirm all-or-nothing preview semantics and useful per-lot validation errors. A passing local test is not provider acceptance.

**Exit:** repeated preview of the same immutable inputs produces the same valid XML; incomplete or stale lots block export without mutating their source data.

**Stage 4 — Feed artifact and stable HTTPS delivery.**  
Not implemented. First produce an immutable, downloadable feed artifact and define its version/identity contract. A stable access-controlled HTTPS endpoint requires a separate infrastructure/provider decision. Until that decision is explicitly approved, do not create hosting, databases, workers, cloud services or paid resources; do not use Render.

**Exit:** immutable feed version can be retrieved consistently from an authorized stable URL, with access control and operational evidence.

**Stage 5 — Authorized Autoload submission and reconciliation.**  
Not enabled. The current MCP path is read-only; upload is intentionally blocked because the provider operation can publish/activate eligible ads. Before any live operation, verify the owner's own agency account, tariff, category eligibility, OAuth scopes, exact upload semantics and item-status/report contracts. Obtain separate explicit owner approval before account calls, upload or publication. Persist accepted/rejected/updated/deleted outcomes per item and never infer publication from feed creation or batch success.

**Exit:** provider-confirmed item-level outcomes are reconciled against stable local lot/feed IDs, with retry rules that cannot duplicate or unintentionally republish ads.

### Immediate next action

The current #392 candidate is at HEAD `bc0222ceb41074f897c751bd6eea49e6f8e21bdf`; CI [51578916834](https://github.com/geelylearning-droid/Avito/actions/runs/51578916834) passed repository sanity, TypeScript, offline MCP sidecar health and **1,672 tests (1 skipped, 0 failed)**. The added PostgreSQL-backed HTTP regression covers approved passport → listing generation → immutable manual edit → explicit re-review. It proves that re-review reconstructs the owner-selected presentation from the exact approved passport, checks its exact title and configured buyer value in the final CTA, persists diagnostics against the edited version and does not rewrite the owner's text.

The earlier CSV-to-batch acceptance remains green and intentionally withholds XML when imported facts are not VERIFIED. Do not repeat that suite or add more synthetic end-to-end flows without a demonstrated cross-stage defect.

The next actual delivery blocker remains **the exact official Avito new-build category XML contract**. The official template catalogue, category format page and validator were inaccessible in the prior research; template `67066` remains an unverified lead. Do not change the serializer based on third-party examples. Obtain the exact official template or a sanitized authorized category-schema response, pin its source/hash, then adapt the existing mapper/builder and validate a synthetic feed. The category/catalog diagnostic is already implemented as a read-only user-triggered path; it must only be run with authorized server credentials and explicit approval for those real read-only Avito requests. Only after schema acceptance proceed to the immutable feed artifact and delivery design. Reuse the separate Draft PR #365 Autoload v4 status adapter rather than writing another client; upload remains disabled until account/OAuth acceptance and explicit owner authorization. No new infrastructure, Render, live account calls, upload or publication in this step.

### Frozen / excluded while the core chain is being proven

CRM integration and identity bridge; Avito Conversations ingestion/webhooks/sync; conversation intelligence, auto-replies and lead routing; advanced CPQL dashboards, A/B testing and autonomous creative/budget optimization; non-essential VAS/statistics expansion; new enrichment/discovery sources. Preserve existing work, but do not advance these streams unless a concrete security/data-loss issue blocks the MVP. Do not close frozen PRs or delete their branches as cleanup.

### Non-negotiable execution boundaries

No Render, new infrastructure, paid cloud/model resources, production migrations, deployments, merge to `main), live Avito account calls, feed upload/publication, outbound messages or CRM dependency without the relevant separate owner approval. No browser automation without explicit permission. Offline MCP initialize/tool discovery and deterministic fixtures are not live Avito account operations. Green CI is not browser/operator acceptance or proof of commercial impact.

---

> **Requirements map:** [MVP requirements, implementation inventory and research decisions](MVP_REQUIREMENTS_MAP.md) is the working decomposition for the owner journey. It separates required outcomes from existing code, GitHub research candidates and deferred scope. Update it when a requirement or implementation status materially changes.
## Owner direction — reuse Avito MCP as the integration reference

The owner directed that [elchin92/avito-mcp](https://github.com/elchin92/avito-mcp) be treated as the primary reference for Avito platform capabilities, rather than designing duplicate API wrappers from scratch. Its MIT-licensed source has 148 MCP tools (138 Swagger-backed API operations plus 10 local/meta tools) across buyer messaging, listings, analytics, promotion, Autoload, account operations and adjacent APIs.

The architecture audit and adoption plan are in [Avito MCP reuse audit](AVITO_MCP_REUSE_AUDIT.md). Preferred first route: evaluate the published MCP package as an internal stdio sidecar behind a typed application gateway; fallback only if necessary is to adapt/vendor the relevant MIT modules. Keep Content Studio's real-estate workflows, analytics/CPQL algorithms, buyer-response logic, L3 approval, budget controls and durable business records in our application layer. The MCP project is an API/tool layer, not an autonomous CRM or promotion agent.

First adoption slice is offline/read-only: prove the gateway with fake MCP fixtures/demo, then connect listing inventory/statistics, Autoload schema/report reads and buyer-chat reads. No live Avito API calls, mutation, publishing, OpenAI API calls, merge or deployment without explicit owner approval. Do not treat the existence of an MCP tool as proof that the agency account has the corresponding permission.

## Active Avito MCP integration checkpoint — 2026-12-23

**Unified inventory + statistics read sync:** implemented in [PR #380](https://github.com/geelylearning-droid/Avito/pull/380), branch `integration/mcp-runtime-vas-cutover-2026-12-23`. The candidate adds `npm run avito:read-sync`, a single read-only MCP runtime coordinating existing inventory snapshot and statistics sync pipelines. Inventory and stats retain their existing persistence; no duplicate store or migration was introduced. Stage failures are isolated, optional tool absence skips only the affected stage, and an account-scoped PostgreSQL session advisory lock prevents overlapping runs.

**Read-only status:** `GET /api/avito/read-sync/status` and a collapsed Content Studio panel show the latest inventory and stats attempts, freshness, pagination completeness, requested/received/saved counts and exact-window metric totals. Missing metric values remain unknown/null, not zero. Failed inventory reads now persist a sanitized `FAILED` run record without saving partial observations. This is operational observability only; it does not feed synthetic or live metrics into content-version analysis and makes no causal claims.

Latest verified code HEAD: `785473bf9054f5416f1a4f3b4af08806e4e43abb`. CI [#7209](https://github.com/geelylearning-droid/Avito/actions/runs/51335702559) passed on that exact SHA: repository sanity, TypeScript and full tests (1,595 passed, 1 skipped, 0 failed). PR remains Draft/open, mergeable, not merged or deployed.



**E/F JTBD scoring correction:** the existing New Build Acceptance diagnostic now accepts the Buyer Brief's own audience context without requiring a duplicated `content.audience` value. When Buyer Brief is absent, it can score JTBD only from a provisional strategy-map hypothesis that references a trusted fact also declared as supporting evidence and expressed in both the first-screen hook and practical-use explanation. An ungrounded hypothesis remains REVIEW/failed; missing production evidence still blocks READY. Regression tests cover both paths. This improves the autonomous copy workflow without adding a generator, score engine, data model or live model call.

**Next gate:** keep performance learning expansion behind source-backed real-LOT/passport-to-listing operator acceptance. Reuse existing metric windows, content assignments and conversion intelligence; do not build a parallel analytics engine or canonical listing store. No live Avito account calls, publication/upload, outbound messages, paid operations, CRM dependency, production migrations or deployment without separate authorization.


## Active execution checkpoint — 2026-12-22

**Last verified code-bearing main baseline (before documentation-only checkpoint commits):** 71c8fa482b2f11d26ae790804b29b145150795e1. Its CI [50798753037](https://github.com/geelylearning-droid/Avito/actions/runs/50798753037) and Security scan [50798752983](https://github.com/geelylearning-droid/Avito/actions/runs/50798752983) both completed successfully on this exact SHA. This is the latest verified main checkpoint; it is not the latest feature implementation.

**Current bulk-generation implementation:** [PR #369](https://github.com/geelylearning-droid/Avito/pull/369), last verified code-bearing commit 635ff34b44475cfc7fc8a2268021f652add38ef9, draft/open, mergeable against current main. CI [51085796722](https://github.com/geelylearning-droid/Avito/actions/runs/51085796722) and Security scan [51085796711](https://github.com/geelylearning-droid/Avito/actions/runs/51085796711) passed on that exact code-bearing commit. Its suite: 1,382 passed, 1 skipped, 0 failed. It integrates the 1–500-lot route/UI, PostgreSQL checkpoints, restart recovery, lease fencing, atomic content/checkpoint persistence and advisory cross-batch duplicate diagnostics. **Not merged, not deployed, and no Avito publication call is implemented.**

**Bulk-publication target (owner decision, 2026-12-22):** prepare and ultimately publish 300–500 distinct apartment listings in one workflow. The target pipeline is inventory intake → existing passport/lot model → existing single-lot copywriter → durable batch generation → per-lot QA → deterministic category-valid Avito XML → stable HTTPS feed → authorized Autoload → persisted per-lot reconciliation. Manual copy/export is a no-access fallback, not the terminal product target.

### Active PR register

| PR | Purpose | Current disposition |
|---|---|---|
| [#369](https://github.com/geelylearning-droid/Avito/pull/369) | Consolidated durable batch generation route/UI and PostgreSQL recovery | Primary batch-generation implementation; draft/open, not merged |
| [#379](https://github.com/geelylearning-droid/Avito/pull/379) | Integration candidate for inventory intake, durable batch generation, copywriting quality/orchestration, persisted responsible-agent profile and owner-selected lead-magnet handoff | Draft/open, latest verified head `a6b4560`; CI 1,445 passed, 1 skipped, 0 failed; Security scan passed; no live runner, not merged/deployed |
| [#371](https://github.com/geelylearning-droid/Avito/pull/371) | Authenticated CSV/XLSX apartment inventory intake into the existing passport/lot model | Merged into #379 integration branch as `221112e`; not merged to main or deployed; representative operator-workbook acceptance remains outstanding |
| [#364](https://github.com/geelylearning-droid/Avito/pull/364) | Earlier bounded batch orchestrator | Closed unmerged after its implementation was verified in #369 |
| [#368](https://github.com/geelylearning-droid/Avito/pull/368) | Earlier durable checkpoint store, stacked on #364 | Closed unmerged; store/migrations/tests are represented and extended in #369 |
| [#366](https://github.com/geelylearning-droid/Avito/pull/366) | Earlier bulk-publication roadmap addendum | Closed unmerged; owner decision and staged pipeline are now in this canonical roadmap |
| [#365](https://github.com/geelylearning-droid/Avito/pull/365) | Fail-closed Autoload v4 read/status adapter | Separate, non-executable; account/OAuth contract not accepted |
| [#353](https://github.com/geelylearning-droid/Avito/pull/353) and [#352](https://github.com/geelylearning-droid/Avito/pull/352) | Evidence-linked buyer intelligence/profile synthesis | Overlapping profile work; not the current bulk workflow blocker |
| [#361](https://github.com/geelylearning-droid/Avito/pull/361) | Reference patterns and broker persona | Stacked on #353; not mergeable yet; defer until dependency resolved |

PR #369's CI and Security scan are verified at code-bearing commit 635ff34. The PR remains draft/open and unmerged; it is not shipped. The branch is mergeable against current main, with no behind commits at the last comparison. PR #371 added CSV/XLSX apartment inventory intake and was merged into the #379 integration branch as merge commit `221112eb6f321f81ebbd1fcc83e208006d986825` on 2026-12-22. This did not merge to main or deploy. Its verified implementation head `7db7d7a1d294b149f8b90705f00b689be9e1dd70` passed CI [51104914916](https://github.com/geelylearning-droid/Avito/actions/runs/51104914916) (1,368 passed, 1 skipped, 0 failed) and Security [51104914993](https://github.com/geelylearning-droid/Avito/actions/runs/51104914993). XLSX uses an isolated, bounded OOXML parser, formula/cached-value separation and exact worksheet cell evidence. It imports the first visible sheet and warns about other sheets. Representative operator-workbook acceptance remains outstanding. The full changed-file comparison confirmed that #369 includes the #364 orchestrator and the #368 PostgreSQL store, migrations and integration tests; the branch-only CI trigger from #368 was not needed because #369's own CI ran. #364 and #368 are closed unmerged. Do not merge or deploy without explicit owner approval.

### Product delivery gates

1. **Batch generation:** 1/3/500-lot synthetic batches, no cross-lot leakage, idempotent retry, restart recovery, per-lot outcome and actionable errors. PR #369 contains the current candidate implementation; not yet in main.
2. **Inventory intake:** CSV/XLSX candidate implementation is in PR #371: up to 500 apartments per file, stable external lot keys, original-file SHA-256, source/cell evidence, row-level validation, repeat-import identity resolution and idempotent identical-file handling. XLSX formula cells use cached values only; formulas are never executed. First visible worksheet only, with other sheets reported. CI/Security passed on verified head `7db7d7a1` (1,368 passed, 1 skipped, 0 failed). Not merged or deployed; representative operator-workbook acceptance remains outstanding.
3. **Avito feed:** read-only dynamic category discovery and category-field retrieval are now implemented against the documented Autoload user-docs endpoints; XML-only tags, labels, input/data types, allowed values and dependency metadata are parsed and retained. This is schema retrieval plumbing, not XML generation or complete dependency-aware validation. Exact real-estate category selection, account eligibility, live response verification, deterministic XML, stable publication IDs and photo URL resolution remain outstanding. See [Autoload category schema audit](audits/AVITO_AUTOLOAD_CATEGORY_SCHEMA.md).
4. **Feed hosting:** stable HTTPS URL, immutable snapshots, access control and operational monitoring. Not implemented.
5. **Authorized Autoload:** verify actual agency account, tariff, category eligibility, OAuth scopes and operation security before enabling mutations. No access currently established; no bypasses.
6. **Reconciliation:** persist item-level accepted/rejected/updated/deleted outcomes and source Avito IDs. PR #365 is read-only and fail-closed, not live-authorized.
7. **Performance optimization:** analytics, qualified-lead/CPQL measurement and controlled creative experiments only after reliable item and funnel data exist.

**Immediate next action — offline copy-quality/reference-fidelity audit; live model testing remains disabled:** the one-input public-URL Passport Builder is implemented in the current integration branch. Name-only discovery remains intentionally unavailable because no free, commercially permitted ЖК-level discovery source has been established; do not scrape search engines or undocumented endpoints. DOCX/RTF exact-label mapping is also already implemented: only exact recognized labels are suggested, scope/subject must be explicit, the UI preselects only a unique subject, and unknown or ambiguous labels remain unmapped. Do not duplicate this work or add fuzzy matching. PDF remains deferred.

The owner-selected lead-magnet path is implemented end to end: explicit primary selection, no implicit fallback, exact non-superseded generation-snapshot binding, one unambiguous selected asset, and a final Avito-chat CTA containing its configured title and buyer value. Missing, stale, unavailable or ambiguous selections keep acceptance NOT_READY while drafts remain editable/exportable. The broker profile is persisted and passed through single-lot and batch generation and editorial critique; missing broker data must never be fabricated. Prime Park remains the finished-interior narrative reference; Sadovye Kvartaly remains the concise unfinished-apartment reference. River Quarter is a deterministic buyer-scenario benchmark, not live model output.

**Runtime reference-fidelity and deterministic critique audit — 2026-12-22:** traced master spec → conditional skill registry → compiled editorial reference library → assembled runtime prompt → critique/acceptance. The Prime Park layered sequence, Sadovye concise unfinished-apartment method, broker paragraph and exact owner-selected CTA are present in the actual runtime request; the relevant skills are selected for NEW_BUILD. The runtime copy prompt no longer targets a fixed sentence length or word count; deterministic readability diagnostics no longer penalize average sentence length and only flag unusually long sentences as review guidance, never as a reason to delete buyer-relevant layers. Removed the stale runtime statement that acceptance blocks batch generation; batch status follows the generation result and retains generated drafts with NOT_READY acceptance. The passport-to-copywriter path now passes named nearby destinations into the Complex Marketing Profile and verifies that the profile reaches the actual mocked model request. The copy critic emits non-blocking REVIEW diagnostics when supported complex/building or location layers are omitted, while leaving unsupported layers optional. The JTBD check accepts concrete everyday-use explanations without a boilerplate audience label; River Quarter's room-use scenario is covered by a regression. The owner-selected lead-magnet resolver preserves explicit scope inheritance (lot override over complex default), rejects ambiguity at the winning scope and refuses to fabricate a missing material title. The operator UI opens repair guidance when critic findings exist, shows the suggested fix beside the draft and keeps save/export independent of editorial diagnostics. An offline single-lot integration fixture covers versioned passport → selected lot → mock generator → selected owner offer and broker → marketing profile → critique/acceptance. Batch CSV export now maps persisted checkpoints, primary content versions and passport entities through a shared tested adapter; the fixture exports generated drafts with READY, NOT_READY and editorial-BLOCKED statuses as metadata, while excluding worker-blocked and missing drafts. The HTTP route uses the same adapter. Exact verified head `a6b45604c33c83e367670a5704ff8b5a15be1180`: TypeScript passed; 1,445 tests passed, 1 skipped, 0 failed; repository sanity and Security scan passed. This remains source/prompt verification, not live model-output proof. **Next slice:** move to deterministic XML/inventory intake: map external rows to existing passport facts and lot identifiers, preserve source provenance and unknown fields, and quarantine ambiguous rows rather than inventing BUILDING/LOT identities or parent relationships. Do not call OpenAI API or add a live workflow. No merge, production migration, deployment or live model request without owner approval.

**Render deployment safety:** the Render service named `Avito` (`https://avito-hxzg.onrender.com`) tracks main with automatic deploy on commit. The documentation-only main commit `83f231f0fad8ca10ce502d927576864344b5dbd5` is live. Do not push further commits to main or trigger deployments until the owner explicitly approves the deployment control change. The `avito-content-studio-clean` service has auto-deploy disabled.

**Hard boundaries:** no Avito authentication/API bypass, borrowed credentials, unofficial browser automation as a publication API, paid services/model calls, production migration, merge, or deployment without the required owner authorization. XML validity is not proof of Avito acceptance or publication. Green CI is not proof of browser usability, live model quality, moderation success or commercial impact.

---
## Historical checkpoint — 2026-12-20

Current verified code checkpoint: `1f37b7a409a3db21154a42adbae5af94d67b3c9f` ([commit](https://github.com/geelylearning-droid/Avito/commit/1f37b7a409a3db21154a42adbae5af94d67b3c9f)). CI run [50664451504](https://github.com/geelylearning-droid/Avito/actions/runs/50664451504) passed repository sanity, TypeScript and the full test job; Security scan [50664451488](https://github.com/geelylearning-droid/Avito/actions/runs/50664451488) passed. The verified change separates editorial scoring from passport completeness: only available trusted facts can be required in the copy, while missing mandatory passport facts remain readiness blockers and keep incomplete fixtures at `NEEDS_DATA`. These are repository checks, not browser or business acceptance.

The current repository includes the passport-backed NEW_BUILD workflow, DOCX/RTF intake and evidence mapping, exact-lot/stage selection, Buyer Brief/JTBD context, existing AI Copywriter pipeline, editing, immutable version history and Avito export. Synthetic disposable-PostgreSQL HTTP coverage verifies generation, edit-save, lineage and recovery after an application-process restart. The latest copywriter changes explicitly pass new-build classification and structured displayed characteristics into the OpenAI request; the request-level regression verifies those fields and the owner-selected lead-magnet CTA prompt rules. This proves request construction, not live-model output quality.

## Passport URL-intake vertical slice — 2026-12-21 (PR #348, Draft)

The URL-based passport intake is implemented in [PR #348](https://github.com/geelylearning-droid/Avito/pull/348) but is **not yet in main**. Its latest tested code head `df44432e6dbdd64baddd6120e55511e34aa9335b` passed TypeScript, 1,347 tests (1 skipped), Security scan and isolated live-site smoke.

Verified live collection on three project pages (two domains):
- ЖК «Облака»: 2 assigned pages, 4 CANDIDATE facts, 44 evidence excerpts.
- ЖК «Дом 48»: 2 assigned pages, 4 CANDIDATE facts, 44 evidence excerpts.
- ЖК «Эклипс»: 1 assigned page, 4 CANDIDATE facts, 44 evidence excerpts.
- Total: 5 assigned pages, 12 CANDIDATE facts, 132 evidence excerpts.

The collector quarantines neighboring projects and apartment-selection pages; it does not bypass robots restrictions. A separate disposable-PostgreSQL HTTP fixture verifies metadata-only identity resolution, safe child-page assignment, DRAFT persistence, two cache hits and zero outbound fetches. No production passport was created.

Remaining constraints are explicit: name-only lookup returns `NEEDS_SOURCE_URL` until a free, commercially permitted discovery source is verified; production intake continues to label user-supplied URLs SECONDARY until authority is established; migration 0060 has not been applied to production. Store-level ambiguous-COMMIT recovery and route-level durable-checkpoint retry are covered; a direct network-level lost-COMMIT-ack injection remains deferred. No Render deployment or paid API was used.

**Roadmap discipline:** do not recreate manual page-by-page assignment or build a second collector. Keep PR #348 isolated until reviewed. After this slice is merged or deliberately deferred, the next P0 is to use the existing passport-backed copywriter and synthetic quality benchmark to improve the finished NEW_BUILD listing outcome; do not call the live OpenAI API without explicit owner approval.

The owner selects one primary lead magnet for the exact NEW_BUILD lot in the current passport version. The final description contains exactly one Avito-chat CTA naming that deliverable and explaining only its supplied buyer value. Presentation is a preferred option, not a system default. If no asset is selected or the asset does not match the current passport version, do not invent an offer or use a generic CTA; keep the draft editable/exportable but NOT_READY.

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

**First release:** the owner supplies available source information and selects one primary deliverable for the exact lot in the current passport version. The system prepares a commercially strong Avito listing package: structured ЖК passport, apartment characteristics, buyer context, differentiated headline, buyer-specific value proposition, persuasive description and one final CTA naming the selected deliverable and its configured buyer value. A detailed ЖК presentation is a preferred option, not a default. If no valid deliverable is selected, the draft remains editable/exportable but acceptance is NOT_READY; the system must not invent an offer or substitute a generic chat invitation. The system derives and assembles information rather than making the owner re-enter facts. The owner retains the final publishing decision. Acceptance and Copy Critic are editorial diagnostics; neither may block saving, editing or exporting a generated draft.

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
- Deterministic fixtures must cover the normal operator journey with a strong buyer-relevant headline, evidence-backed property value proposition and exactly one final Avito-chat CTA offering the exact owner-selected lead magnet for the selected lot. Preserve versions through edits and keep source context attached. The asset must match the current passport version; if no asset is selected, acceptance is NOT_READY and the generator must not invent a substitute.
- The primary manager journey is understandable without unnecessary navigation, repeated data entry, status overload or forced comparison of alternatives. Construction stage must be explicitly selected for each generation; the UI must never silently assume a stage, and an unknown stage must be an explicit available choice. Export includes every successfully generated primary draft with non-empty title and description, regardless of editorial acceptance or compliance status; those statuses remain visible as metadata. DOCX/RTF import may suggest existing fact fields only from unambiguous extracted label/value structures; it must not infer a multi-building or multi-lot target, and all extracted facts remain candidates for review.
- Generation uses selected-lot facts plus bounded, re-extracted owner DOCX/RTF research/prior materials as context. Every selling listing must present one concrete, buyer-relevant value proposition grounded in verified facts and end with exactly one clear Avito-chat CTA offering the exact owner-selected primary lead magnet attached to the current passport version. Presentation is preferred but not a system default. Do not invent contents, delivery timing or guarantees. If no offer is configured, keep the draft editable/exportable but NOT_READY; do not replace the missing offer with a generic chat invitation. Buyer Brief is optional enrichment, not a prerequisite; the system should still infer the strongest defensible buyer argument from available context. The dated owner-supplied Voronezh market note is strategic context only and its figures or mortgage claims must not be reused as public facts. The context loader prioritizes the eight newest source documents and allocates its character budget fairly; files beyond the limit and truncations are surfaced for review.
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

Development follows the mandatory [Development method](DEVELOPMENT_METHOD.md), including the owner-confirmed operating contract: optimize for completed operator outcomes, not code volume or arbitrary token targets. Batch relevant reads, reuse unchanged context, complete discovery before writes, assemble one coherent package, and verify proportionately. Never save time by weakening source provenance, version history, factual grounding, security or required regression coverage. Do not introduce separate manager approval screens or extra manual gates. Existing deterministic acceptance may set publication readiness to NOT_READY when a required owner-selected deliverable is absent, ambiguous or not bound to the generation snapshot; it must not block draft generation, saving, editing or manual export.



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

New Build Acceptance, Copy Critic and passport intake findings remain available as editorial diagnostics and improvement suggestions. They do not act as permission checks. Export availability is independent of those reports: every successfully generated primary draft with a non-empty title and description is exportable, while its editorial status is carried into the export for the owner's information. Only technical failures, absent persisted text or a blocked generation result are excluded. Actual Avito placement remains a manual action by the owner. Do not add approval workflows, publication-readiness gates or preflight blockers to the operator journey.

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

For NEW_BUILD, the owner selects one primary lead magnet for the exact lot in the passport. The preferred option is the detailed ЖК presentation, but the system must not silently default to or substitute it for another owner-selected asset. The final text contains exactly one clear, final Avito-chat CTA naming the exact configured deliverable and explaining only its supplied buyer value. The selected asset must match the current passport version. If no offer is configured, do not invent an offer or replace it with a generic chat CTA; the draft remains editable/exportable but NOT_READY. Mortgage calculations, approval, catalogues and viewing require real data and fulfilment processes.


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
- XLSX для квартирного реестра реализован как draft-кандидат в PR #371; PDF по-прежнему исключён из MVP.


### RTF implementation — end-to-end integration — 2026-12-20

- Implemented the byte-oriented MIT `rtf-parser-tt@0.7.0` WebAssembly adapter. The isolated Node worker receives original bytes, runs with bounded memory/stack and a 10-second default timeout, and returns structured parser output; it does not fetch URLs or render embedded content.
- The authenticated passport upload accepts DOCX and RTF (up to 10 files per batch, 5 MiB each). Original bytes, filename, media type, uploader, timestamp and SHA-256 are persisted as immutable artifacts.
- The official developer-site collector discovers and downloads same-origin DOCX and RTF files, validates the appropriate file signature/header, and stores the original artifact with source URL and provenance. The latest editable artifact is selected for stored extraction.
- Stored artifact re-extraction dispatches by media type. Extracted paragraphs and table cells receive stable locators; explicit operator mappings create evidence-linked CANDIDATE facts in a new immutable DRAFT passport version. Stored binaries are not duplicated when mappings are saved.
- Coverage includes Windows-1251 bytes, Unicode/Russian text, table-cell boundaries, malformed input, binary-run skipping, original-byte persistence, stored re-extraction, explicit mapping, candidate status and DOCX regression. Full CI is green: run [50627586210](https://github.com/geelylearning-droid/Avito/actions/runs/50627586210) passed TypeScript and **1,257 tests, 1 skipped, 0 failed**; security scan [50627586160](https://github.com/geelylearning-droid/Avito/actions/runs/50627586160) passed.
- Known parser boundary: upstream table separators are normalized from tabs/newlines. Ambiguous literal tabbed paragraphs and malformed/unsupported table structures produce warnings; review the original artifact before mapping such content. This is not a guarantee of lossless handling of every RTF feature.
- PDF remains excluded from MVP. CSV/XLSX inventory intake from PR #371 is now included in the #379 integration branch; it is not on main or deployed. Representative developer workbook acceptance remains outstanding. Browser/operator acceptance on real developer files and production database operations remain unverified; the synthetic disposable-database process restart is covered by the current integration fixture.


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

**Nearby-destination handoff is now integrated:** explicitly applicable, verified passport facts using the supported `complex.park`, `complex.school`, `complex.kindergarten`, `complex.hospital`, `complex.pharmacy`, `complex.grocery`, `complex.shopping`, `complex.public_transport` and related keys are converted into named nearby-destination context for the existing profile builder. The route metric is used as walking time only when the owner-supplied value explicitly says `пешком` or `ходьбы`; unspecified travel times remain diagnostics and do not become location advantages. The same profile object is verified in the actual mocked copywriter request. This does not add route discovery or automatic map lookup.


### Owner-visible Complex Marketing Profile — 2026-12-20

The Passport workspace now includes a read-only marketing-profile preview derived from the latest immutable passport snapshot. It separates source characteristics, practical buyer advantages, positioning directions, USP hypotheses, nearby destinations and diagnostics. Each characteristic exposes its source fact reference; interpretations and USP hypotheses are explicitly qualified rather than presented as proven competitive advantages. No separate profile store, second model call or paid dependency was introduced.

The preview refreshes through the shared passport-version refresh path after passport mutations, and clears the previous profile while a new version is loading so an old project's profile is not mistaken for the current one. The profile response is version-stamped and stale responses are ignored. Commit `698ac56b4a0a676e60180873628cc9714905f433` introduced the panel and endpoint; `c73fd76c7bcff478a647281aaecbf8dd96890f65` closed the refresh/stale-display gap. CI and Security Scan passed for the latter commit.

**Profile slice completed at `f50f0fe`:** the existing deterministic rules now cover the apartment-level mappings listed below, with fact-level provenance and negative/zero safeguards. Further semantic expansion is not the next priority; it requires a demonstrated missing buyer-relevant interpretation. Nearby pedestrian-route enrichment remains optional.


### Deterministic apartment-level marketing insights — 2026-12-20

The existing Complex Marketing Profile builder now derives a bounded set of buyer-relevant interpretations from explicit apartment facts that were previously retained only as characteristics: separate-bedroom area, kitchen/kitchen-living area, recognized layout patterns (kitchen-living room and isolated rooms), separate storage, and balcony/loggia/terrace presence. Every derived advantage links to the exact source fact; LOT scope remains distinct from building and complex facts. Absent, negative and zero-valued features do not create advantages. These are editorial interpretations, not proven demand or conversion claims. No new store, AI call, routing dependency or profile subsystem is introduced.


### Synthetic generator-quality benchmark review — 2026-12-20

**Status: historical synthetic review; its original first-screen contract was superseded on 2026-12-22.** The nine canned outputs from the three synthetic scenarios identified a split between basic lot orientation and buyer-specific proof. The first correction over-constrained the opening by requiring multiple basic parameters. Owner review of live reference examples exposed that as counterproductive. The current contract prioritizes the exact ЖК plus one strongest verified buyer-relevant differentiator; area, room count and floor are included only when they add decision value. See the 2026-12-22 owner correction in `GENERATOR_QUALITY_BENCHMARK.md`.

This closes the repository-verifiable prompt-alignment slice only. The fixture texts are not live generations; no claim is made that the 9/10 editorial target is now met. No new scoring engine, model call, browser framework, lead-magnet registry or paid service was added. Browser/operator and clipboard acceptance remain deferred, not blockers for repository-first development.


**Downstream publication research — Avito real-estate XML contract:** findings are recorded in [AVITO_REALTY_XML_FEED_CONTRACT.md](audits/AVITO_REALTY_XML_FEED_CONTRACT.md). A third-party OpenAPI mirror documents read-only category metadata endpoints (`/autoload/v1/user-docs/tree` and `/autoload/v1/user-docs/node/{node_slug}/fields`) with category-specific tags, field types, required/dependency rules, values and catalog links. No live response or category-docs OAuth scope has been verified; the official template and checker pages remain inaccessible to this research runtime. After the immediate generator-quality and one-input Passport Builder priorities, and once agency API authorization is available, retrieve and pin the exact new-build sale category tree/fields/catalogs, then compare them with the official template and validator before writing a serializer. Reuse the fail-closed Autoload research in PR #365. No invented fields, live submission, merge, production migration or deployment.


### Avito conversations — independent infrastructure before CRM

Owner decision: CRM is still being developed and is deliberately deferred. Complete the Avito conversation infrastructure independently so the future CRM can attach through a stable identity-link contract without changing the Avito read/sync layer.

Current integration-branch implementation includes purpose-built PostgreSQL conversation/message storage (migrations 0068–0070), AES-256-GCM encryption for provider IDs and message content, HMAC-scoped idempotency, exact listing association, per-account sync leases, durable sync-run counters, and an offline-testable read-only sync coordinator. No CRM table, `personKey`, lead event or inferred buyer identity is required.

**Webhook foundation added on 2026-12-23:** the verified Avito envelope is normalized into a keyed, encrypted PostgreSQL inbox; the inbox store supports idempotent accept, `SKIP LOCKED` batch claims, expiring leases, acknowledgement, bounded exponential retry and dead-letter state. An offline worker processes decrypted payloads through an injected handler. The HTTP ingress is mounted before operator Basic Auth, uses the documented secret-in-path authentication (no signature header), bounded request parsing and durable-commit-before-ack. It remains inert until its secrets are explicitly configured; Avito subscription registration is not wired or enabled. The secret-bearing path must be redacted from reverse-proxy access logs before activation.

**Conversation-specific event handler added on 2026-12-23:** the durable inbox worker can now invoke a handler that validates account/chat identity, fetches only the addressed chat through the read-only Messenger API, verifies that the webhook message is visible, and reuses the same encrypted conversation/message persistence as polling. Exact item IDs can resolve to internal listings through an injected resolver. CRM identity is still deliberately absent.

**Queue reliability and supervision added on 2026-12-23:** the inbox worker renews each active event lease, caps claims to configured concurrency, and preserves retry/dead-letter behavior. `AvitoWebhookConversationWorker` composes it with the exact-chat handler. `AvitoWebhookConversationScheduler` adds explicit-start single-flight polling, bounded batches, status and graceful shutdown.

**Dedicated background runtime added on 2026-12-23:** `scripts/avito-webhook-worker.ts` is a separate process entrypoint (`npm run avito:webhook-worker`), not part of the web server. It validates the existing PostgreSQL schema, starts the pinned Avito MCP sidecar in read-only mode, checks that the Messenger history tool is exposed, and supervises the sidecar. It shuts down gracefully on SIGTERM/SIGINT and exits non-zero if the sidecar dies so the hosting platform can restart it. The entrypoint fails closed unless `AVITO_CONVERSATION_WORKER_ENABLED=true`; no worker process was started and no live Avito account reads were made. Deployment variables and the two-service topology are documented in `AVITO_WEBHOOK_WORKER.md`. Startup health and batch logs expose only bounded operational metadata.

Next gates, in order:
1. Add durable inbox retention/deletion and encryption-key rotation/re-encryption procedures before long-term production storage.
2. Build inbox/query HTTP APIs and operator UI over the existing storage read port and controlled decryption service; never expose raw provider IDs or decrypted bodies in logs.
3. Only after CRM is ready, implement its explicit identity mapping contract through the future identity-link port. No CRM coupling is allowed before then.

Overlap-based incremental polling is implemented; the provider's 1000-offset history cap remains explicitly PARTIAL. No live Avito account call, CRM operation, outbound message, OpenAI API request, deployment or publication is part of this infrastructure milestone.

No live Avito account call, CRM operation, outbound message, OpenAI API request, deployment or publication is part of this infrastructure milestone.


**Encryption-key rotation groundwork — 2026-12-23:** runtime crypto configuration now accepts an active AES-256-GCM key plus a versioned historical keyring (AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS). The bounded conversation reader selects the exact key version recorded on each encrypted message and fails closed if that version is unavailable. Tests cover old/new key decryption and malformed, duplicate, weak or reused key entries. This is multi-version decryption support only: automated re-encryption/backfill, chat/message identifier envelope rotation, retention policy and deletion jobs remain unimplemented. Never retire an old key until all ciphertext using its version has been re-encrypted and a database audit confirms zero remaining rows.


## Avito conversations infrastructure checkpoint — 2026-12-23

The durable, account-scoped webhook inbox, encrypted conversation/message persistence, idempotent incremental history sync, advisory-lock serialization, lease fencing, crash-recovery coverage and dedicated read-only worker are implemented in the #379 integration branch. Latest verified CI on `cca9fbe5425d721b0e50eead123ac08f9baf705c`: 1,546 passed, 1 skipped, 0 failed; typecheck, offline MCP sidecar health, repository sanity and secret scan passed. This is branch validation only; no live Avito account, production database or Render worker has been exercised.

Encryption keyring support currently validates active and retained historical keys and the message reader can decrypt a page using the matching `keyVersion`. **This is not yet end-to-end rotation:** the dedicated webhook worker writes with the active key, but there is no automated re-encryption/backfill, no identifier-envelope rotation, and no verified application/CRM read endpoint that supplies the keyring to the reader. Do not remove historical keys until a separately implemented and verified backfill plus database audit proves no stored rows use them. Keep the HMAC key stable; it is part of conversation/message identity and inbox deduplication.

The current web service only accepts and durably queues webhook deliveries; the worker reads history after a queued event. The stored-message reader remains an application primitive, not a buyer-facing API. Before CRM integration, add a narrowly scoped, account-authorized read port and a stable identity-link port; do not infer Avito participants as CRM contacts. Retention/deletion policy and operational key management remain explicit delivery gates rather than guessed defaults.

## Conversation read API checkpoint — 2026-12-23

The previous "add inbox/query HTTP APIs" gate is now partially closed. The integration branch exposes authenticated, read-only account-scoped endpoints in the Content Studio server:

- `GET /api/avito/conversations` returns bounded conversation summaries for the configured `AVITO_USER_ID`.
- `GET /api/avito/conversations/:conversationId/messages` resolves the conversation with both account ID and internal conversation ID before reading messages, then decrypts message content inside the application boundary using the active/historical keyring.
- API responses omit raw provider chat/message IDs, participant identities and HMAC reference hashes. Reads do not mark chats as read and make no Avito network calls.
- Added query-service tests for cross-account isolation, historical key selection, missing-key failure and pagination; PostgreSQL store tests verify account ID is part of the lookup predicate.
- The endpoints use the existing Content Studio Basic Auth gate. Production/public server startup already requires a strong `CONTENT_STUDIO_ACCESS_PASSWORD`; API activation additionally requires `DATABASE_URL`, positive `AVITO_USER_ID` and conversation encryption keys.

Latest verified head: `a3347be626e3244b093619200f9db3476b0e04ff`. CI: 1,554 passed, 1 skipped, 0 failed; typecheck, offline MCP sidecar health, repository sanity and secret scan passed.

This closes the backend read API slice, **not the operator chat UI**. Next work should add a minimal read-only operator interface over these endpoints, then define owner-approved retention/deletion and operational key rotation before any production activation. Do not invent a retention period. CRM remains deferred; no identity inference, message sending, mark-read operation, live Avito call, OpenAI API request, merge or deployment.


### Read-only conversation operator surface — 2026-12-23

The conversation read API now has a minimal operator page at `/conversations`, linked from the main Content Studio header. It lists persisted dialogs, opens messages in chronological order with bounded pagination, and labels history completeness. Rendering uses DOM text nodes rather than inserting message content as HTML. The page is intentionally read-only: no sending, mark-read, deletion, CRM identity matching or promotion actions.

This is a functional first read surface, not a complete Messenger experience. The backend remains independently account-scoped and the UI consumes only its safe read contract. The next gates remain owner-approved retention/deletion policy, a verified key re-encryption process before retiring historical keys, and later explicit CRM identity linking once CRM is ready.


## Verified continuation checkpoint — 2026-12-23 (supersedes earlier conversation-infrastructure status notes)

Exact code head: `c4bbffcf53f254b85b84a44469083364bf0f238f` ([commit](https://github.com/geelylearning-droid/Avito/commit/c4bbffcf53f254b85b84a44469083364bf0f238f)). CI run [51307727314](https://github.com/geelylearning-droid/Avito/actions/runs/51307727314) completed successfully: TypeScript passed; 1,556 tests total, 1,555 passed, 0 failed, 1 skipped; repository sanity and Avito MCP offline sidecar health passed. Full-history secret scan [51307727318](https://github.com/geelylearning-droid/Avito/actions/runs/51307727318) passed. This is offline branch verification only.

The conversation operator read surface is implemented at `/conversations`. The two account-scoped read endpoints are protected by the existing Content Studio Basic Auth gate. The message endpoint supplies the active and historical encryption keyring to the bounded reader, decrypts only after account-scoped conversation lookup, and fails closed if a required historical key is absent. The page renders message content as text and provides bounded chronological pagination plus a history-completeness warning. It remains read-only: no send, mark-read, delete, CRM match or Avito network call.

This corrects two stale statements in the earlier checkpoints above: (1) the stored-message reader is no longer merely an unexposed application primitive; it is used by the authenticated read API and operator page; (2) the earlier claim that no application endpoint supplies the historical keyring is superseded by the verified message-route wiring. Multi-version decryption is available, but automated re-encryption/backfill and identifier-envelope rotation are still not implemented. Do not retire historical keys.

Remaining production-readiness gates are deliberately limited to decisions or work that cannot be safely guessed:
1. Owner-approved retention/deletion policy and corresponding tested deletion workflow. No retention period or deletion scope is to be invented.
2. A verified key-usage inventory and re-encryption/backfill procedure before any historical key retirement.
3. Production activation only after explicit authorization and operational verification. The worker remains disabled and has not been started; no webhook subscription has been registered.
4. CRM identity linking only after the CRM contract is ready; identity remains UNRESOLVED and no participant-to-contact inference is allowed.

No OpenAI API request, live Avito account call, message send, mark-read, publication, production migration, Render deployment, merge or PR approval was performed for this checkpoint. PR #379 remains Draft/open.


### Conversation workspace hardening checkpoint — 2026-12-23

Latest branch head `4564c2d7a46c00e79e7846b49eb67b4290814d7c` passes CI and security scan: 1,556 passed, 1 skipped, 0 failed. Typecheck, offline MCP sidecar health, repository sanity and secret scan all passed.

The loopback HTTP smoke test verifies the page is served, and the Basic Auth integration test verifies both the workspace and API reject unauthenticated requests when credentials are configured. Browser-script checks cover safe text-node rendering (no `innerHTML`) and chronological rendering of newest-first API pages. Conversation list/read endpoints now return generic fail-closed storage/decryption errors rather than exposing internal exception details.

No retention duration or deletion behavior has been selected. Do not implement an automatic purge until the owner defines the retention rule, scope, legal/operational exceptions, and recovery requirements. Before production activation, separately verify a real PostgreSQL deployment, operational key backup/rotation, and the authorized retention/deletion process. No live Avito, OpenAI, CRM, merge or deployment actions were performed.


## Avito conversation retention — decision draft (2026-12-23)

- Added [AVITO_CONVERSATION_RETENTION_POLICY.md](AVITO_CONVERSATION_RETENTION_POLICY.md) as a decision draft. No retention durations or clock-start events are invented or enabled.
- It separates conversation metadata, message bodies/identifiers, webhook inbox states, sync diagnostics, audit records and backup copies into distinct lifecycle classes.
- Pending/retry events, active leases, unresolved dead letters, legal/privacy holds and restore reconciliation are explicit deletion safeguards.
- Actual cleanup remains out of scope until owner-approved periods, provider retry/replay horizons, privacy/legal review, deletion-ledger/restore behavior, dry-run evidence and a separately approved execution path are in place.
- No TTL, purge endpoint, cleanup worker, deletion ledger, legal-hold store, automated re-encryption or key destruction was added. Existing encryption-key inventory remains read-only.


## Encryption key inventory checkpoint — 2026-12-23

Added `npm run avito:encryption-key-audit` and its aggregate query port. It runs inside a PostgreSQL `READ ONLY` transaction and counts key-version usage across conversation ID envelopes, message ID envelopes, encrypted message bodies and webhook inbox payloads. The query does not select ciphertext, provider IDs, account IDs, message bodies or key material. Missing version metadata is reported as `<missing>`; the command cannot decrypt, re-encrypt, delete data or authorize retirement.

Exact code head `8c28115b9a1686e034d8b29e9705c8132245d028): TypeScript passed; 1,558 tests total, 1,557 passed, 0 failed, 1 skipped; repository sanity, Avito MCP offline sidecar health and full-history secret scan passed. This validates the offline audit implementation only; the audit command was not run against a database. No key retirement, data mutation, OpenAI API request, live Avito account call, merge or deployment occurred.


### Read-only retention age review (2026-12-23)

- Added `npm run avito:retention-review`; requires four explicit caller-supplied UTC cutoffs and runs in a PostgreSQL `READ ONLY` transaction.
- Reports aggregate age matches for messages, conversations, processed webhook events and completed sync runs, plus counts of pending/retry/processing/dead-letter webhook work and running syncs.
- Age matches are explicitly **not deletion candidates**. Legal holds, backup/restore obligations and provider replay horizons are not represented by the current schema; output always sets `deletionAllowed: false`.
- No data mutation, decryption, scheduler or purge path was added.


## Avito deletion ledger and restore safety — architecture draft (2026-12-23)

The independent-ledger and restore-reconciliation architecture is specified in [AVITO_DELETION_LEDGER_RESTORE_DESIGN.md](AVITO_DELETION_LEDGER_RESTORE_DESIGN.md). A tombstone ledger inside the conversation PostgreSQL database is explicitly insufficient because an older database restore can roll it back with the deleted records. The future ledger must be independently durable, append-only, authenticated and sequence-verifiable. Restore must remain quarantined until ledger verification and reconciliation pass; webhook replay and sync must not resurrect tombstoned data.

**Status:** design only. No external provider selected, no ledger store/key/restore gate/tombstone enforcement/deletion worker implemented, no retention values approved. Do not claim deletion or restore protection is operational.

**Runtime gate integration points verified:** the dedicated worker must be gated in `scripts/avito-webhook-worker.ts` before MCP sidecar/inbox scheduler startup; webhook ingress and conversation APIs must be gated in `scripts/content-studio-server.ts` before event acceptance or decrypted reads. General passport/copywriting/analytics service availability should remain independent where safe. The exact rollout and fail-closed contract are in the design document. These gates are not implemented yet.
