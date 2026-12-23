# Architecture — AI-авитолог
## Current MVP workflow boundary — 2026-12-20

For the active Content Studio MVP, the owner workflow is preparation, editing, saving and manual export—not a passport-approval or publication-approval process. Passport facts retain provenance, scope and applicability; these are data-integrity rules, not manager-facing publication gates. Copy Critic, New Build Acceptance and intake observations are optional editorial diagnostics. Missing presentations, mortgage offers, lead magnets or approval metadata must not block drafting, editing, saving or export. The owner decides whether to place the listing on Avito manually.

The broader Compliance, Publication Lifecycle, Guardrails and Execution domains below describe future platform capabilities. They must not be interpreted as current MVP operator steps or as permission to add approval gates to the Content Studio workflow.

## MVP delivery constraints — owner-confirmed 2026-12-20

- Optimize implementation for the shortest reliable path from source materials to a fact-grounded, editable and exportable Avito listing.
- Complete the existing passport → context synthesis → copywriter → immutable content version → export path before expanding secondary capabilities.
- Reuse existing domain services, adapters and UI flows; add abstractions or subsystems only when a demonstrated requirement cannot be met cleanly with the current design.
- Prefer one cohesive, reviewable implementation package. Test the changed behavior and affected boundaries; run full CI once after the package is assembled. Do not repeat unchanged CI checks or split related work into cosmetic commits.
- Efficiency must not weaken factual provenance, exact lot/version lineage, stale-state isolation, persistence integrity, authorization or other high-impact safeguards.
- A passing unit suite or endpoint is not proof of operator acceptance. Keep browser, live database, live-model and real-material evidence explicitly distinguished from repository-level verification.


## Permanent development-efficiency boundary — 2026-12-20

The implementation process is governed by the [mandatory Development Method](DEVELOPMENT_METHOD.md), including its permanent anti-waste controls. The operating default is stable: no daily process redesign; one evidence-backed operator obstacle per cycle; full-path diagnosis before edits; one coherent package; risk-based tests and one proportionate CI verification; concise evidence-based reporting. Process changes are triggered only by recurring failures, measured bottlenecks, material product changes or incidents. These rules reduce repeated work but never weaken provenance, security, lineage or other high-impact safeguards.



> **Current implementation boundary:** the active release is Content Studio MVP for passport-backed new-build listings. The Observe/Analyze/Decide/Act/Measure vision below describes the long-term agency platform, not the current scope or permission to build integrations/autonomous actions. For current scope and priorities, follow [Project context](PROJECT_CONTEXT.md) and [Roadmap](ROADMAP.md). For the mandatory delivery process, follow [Development method](DEVELOPMENT_METHOD.md).

## 1. Цель системы и подтверждённое продуктовое решение — 2026-12-19

AI-авитолог / Content Studio — автономная система управления Avito как performance-каналом недвижимости, а не просто генератор объявлений.

**Первый пользователь — собственник агентства, работающий в продукте лично.** Позднее он может добавить ответственного оператора или перевести рутинные процессы в полностью автоматический режим. Первая версия не должна преждевременно усложняться командными и multi-tenant сценариями.

**Первый release outcome:** из загруженных материалов система самостоятельно формирует структурированный паспорт ЖК и фактическую базу, определяет точный лот, готовит evidence-labelled ICP/JTBD/buyer analysis и выдаёт готовый к публикации комплект объявления: заголовок, описание, CTA, лид-магнит и структурированные характеристики. Менеджер не должен повторно вводить данные, которые уже присутствуют в источниках или паспорте. "Готово к публикации" не означает внешнюю публикацию.

**North-star:** замкнутый автономный контур, который создаёт объявления в масштабе, публикует и обновляет их через разрешённые интерфейсы, измеряет конверсии, проводит корректные эксперименты, учится на результатах и оптимизирует тексты, заголовки, фотографии, продвижение и бюджет. Он должен уметь масштабировать эффективные объявления и останавливать неэффективные, но только при достаточном качестве данных и заранее заданных ограничениях.

Реализация идёт поэтапно: надёжное ядро подготовки объявлений → интеграция публикации и измерений → доказательное обучение → ограниченное автономное исполнение.

Цикл:

```text
Observe → Analyze → Decide → Act → Measure → Learn → Report → Repeat
```

Целевая функция: максимизировать качественные обращения, сделки и экономический результат при контролируемых расходах, соблюдении правил Avito и минимальном ручном участии.

## 1.1. Границы автономности по этапам

- **Content autonomy:** система самостоятельно извлекает, нормализует, сопоставляет и синтезирует весь релевантный контекст владельца, применяет канонические marketing skills, анализирует ICP/JTBD/боли/возражения и готовит контент. Buyer Brief — необязательное уточнение, а не обязательная анкета. Неподтверждённые факты не становятся утверждениями; гипотезы ICP/JTBD явно маркируются и не выдаются за реальные слова или поведение покупателей.
- **Operational autonomy:** рутинные операции с паспортами и объявлениями могут выполняться без ручного повторения после подтверждения качества процесса.
- **Platform autonomy:** публикация и изменение активных объявлений разрешаются только через подтверждённые интерфейсы и явные права аккаунта; операции идемпотентны и журналируются.
- **Financial autonomy:** продвижение, бюджеты, масштабирование и остановка требуют лимитов, порогов доказательности, контроля риска, аудита и rollback. При нехватке данных система воздерживается от действия.

Автономность не означает обход модерации, прав доступа, требований платформы или согласованных финансовых ограничений.

## 2. Архитектурные принципы

1. **Facts first.** AI не имеет права превращать неизвестное значение в факт.
2. **Source of truth.** Каждое поле имеет источник и provenance.
3. **Fail closed.** Неопределённость в compliance, деньгах или mutation блокирует действие либо переводит его человеку.
4. **Read ≠ write.** Аналитика отделена от исполнительного контура.
5. **Decision ≠ execution.** Решение сначала становится формализованным объектом с evidence, confidence, risk и rollback.
6. **Paid actions are guarded.** Бюджетные действия требуют лимитов и соответствующего уровня автономности.
7. **No moderation bypass.** Отклонения исправляются допустимым способом, а не обходятся.
8. **Unknown ≠ zero.** Отсутствующая метрика не интерпретируется как ноль.
9. **Comparable first.** Performance оценивается относительно релевантных когорт.
10. **Learning requires evidence.** Корреляция после изменения не считается причинным доказательством.
11. **Platform leverage, not platform duplication.** If Avito already provides a reliable metric or capability and it is available through an official/allowed interface, ingest and reuse it instead of rebuilding the same product feature. Internal computation is justified only when it adds agency-specific economic meaning, provenance, history, validation, or decision value.
12. **Agency intelligence layer.** The product sits above Avito: Avito owns platform delivery and platform-native measurements; the agency layer joins those signals with CRM outcomes, margin, experiments and portfolio constraints to optimize ROMI.
13. **Build-value gate.** A proposed feature is implemented only when at least one is true: it adds information unavailable from Avito, joins Avito data with agency-owned outcomes, improves causal/economic decision quality, enables safe execution, or creates durable proprietary learning. UI duplication and vanity analytics are rejected by default.
14. **No premature integration.** A connector being technically present in the repository does not mean an external account is connected or data is available. Do not start or imply live Avito/CRM integration before the owner explicitly starts that phase and supplies access/data. Until then, work on isolated content and domain capabilities using provenance-labelled manual inputs or synthetic fixtures.

## 3. Верхнеуровневая схема

```text
                    ┌─────────────────────────┐
                    │ Property Facts / Media │
                    └────────────┬────────────┘
                                 │
                       Ingestion + Provenance
                                 │
                    ┌────────────▼────────────┐
                    │ Property Knowledge Core │
                    └─────┬─────────────┬─────┘
                          │             │
             ┌────────────▼───┐   ┌────▼─────────────┐
             │ Content Engine │   │ Photo Intelligence│
             └────────┬───────┘   └────┬─────────────┘
                      └──────────┬──────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Compliance / Preflight  │
                    └────────────┬────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Publication Lifecycle   │
                    └────────────┬────────────┘
                                 │ future approved integration
                                 ▼
                    ┌─────────────────────────┐
                    │          Avito          │
                    └────────────┬────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Metrics + Lead + CRM ETL│
                    └────────────┬────────────┘
                                 ▼
          ┌──────────────────────────────────────────┐
          │ Cohorts + Funnel + Performance Analytics │
          └──────────────────────┬───────────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │     Decision Engine     │
                    └────────────┬────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Guardrails / Risk Engine│
                    └────────────┬────────────┘
                       L0/L1/L2/L3 policy
                                 ▼
                    ┌─────────────────────────┐
                    │ Approval / Execution    │
                    └────────────┬────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Journal + Outcomes      │
                    └────────────┬────────────┘
                                 ▼
                    ┌─────────────────────────┐
                    │ Experiment / Learning   │
                    └────────────┬────────────┘
                                 └──────────────► next cycle
```

## 4. Домены

### Property Knowledge Core

Canonical model объекта, availability, commercial facts, media, provenance и история изменений. Ручной ввод фактов до появления авторитетного inventory source должен сохранять автора, время ввода и статус проверки.

### Content Engine

Selling points, buyer audience, title/description variants, evidence-aware copy, versioning. The unified copywriting skill is the operational policy entrypoint; application services remain responsible for deterministic validation, factual gates and persistence. Description Intelligence — отдельная capability внутри Content Engine; её продуктовые требования закреплены в [docs/DESCRIPTION_INTELLIGENCE.md](DESCRIPTION_INTELLIGENCE.md).

Description Intelligence включает:
- разбор проверенных фактов объекта и выявление пропусков/противоречий;
- buyer-intent и property-specific semantic clusters;
- эвристическая проверка аргументов под выбранный сегмент покупателя с привязкой к подтверждённым фактам;
- owner-supplied context and research, canonical copywriting/JTBD/CTA/lead-magnet skills, and reusable creative references;
- optional Buyer Brief, in which the owner can enrich or correct the system's analysis with actual buyer goals, hard requirements, preferences, concerns and evidence;
- сопоставление каждой потребности/опасения с подтверждёнными фактами, пробелами и нейтральными вопросами для проверки;
- явное разделение операторских вводных, подтверждённых фактов объекта, редакционных гипотез и неизвестных данных;
- объяснимые гипотезы аргументов (факт → потребность покупателя → безопасное редакционное направление), отдельно от доказанной эффективности;
- приоритеты, явно заданные оператором, имеют преимущество над общими сегментными эвристиками; отсутствие ввода не заполняется стереотипами;
- сводка семантического покрытия по кластерам с раздельным учётом подтверждённых, пропущенных и требующих проверки терминов;
- Hook как обязательную проверку качества начала текста;
- один понятный CTA как обязательную проверку стандартного описания;
- Lead Magnet как buyer-outcome, а не обязательно файл: финансовый сценарий, подтверждённая выборка лотов, планировка, сравнение, карта, реальные фото/видео, проверка условий или согласованный просмотр;
- единый пятифазный workflow в `skills/avito-real-estate-copywriting/SKILL.md` — единственная точка входа для текста объявления: паспорт/preflight → Buyer Brief/JTBD → текст/нарратив → лид-магнит/CTA/исполнение обещания → профильная проверка публикации;
- `skills/avito-cta-copywriting/SKILL.md` и `references/lead-magnet-workflow.md` — подчинённые справочные модули, а не конкурирующие генераторы; `skills/avito-realty-listing/SKILL.md` сохраняет специализированные требования NEW_BUILD;
- channel-aware CTA: отдельная проверка актуальных официальных правил Авито, Циан и Яндекс Недвижимости до публикации/массовой генерации; один CTA = одно действие, один канал и один конкретный результат;
- двухступенчатое исполнение обещания: полезная выжимка до квалификационного вопроса, затем полный материал/следующий шаг; первый ответ менеджера является частью CTA-контракта;
- готовность лид-магнита проверяется по контролируемому Notion-реестру `Материалы и лид-магниты` (на первом этапе); актив допускается к обещанию только при точном scope, актуальности, evidence, правах, владельце, одобрении, SLA и проверке выбранного канала. Пустой реестр означает отсутствие доступных активов, а не разрешение генерировать фиктивные материалы;
- принципы инфостиля «Пиши, сокращай» для заголовков и описаний;
- один основной покупательский сценарий и одно позиционирование; система формирует best-available analysis из контекста и skills, а конкретный Buyer Brief оператора имеет приоритет над общими сегментными гипотезами;
- canonical skills задают метод и guardrails, но не доказывают спрос; паспорт задаёт факты объекта; примеры задают редакторские паттерны, но не переносят факты между лотами;
- previous ads count as proven conversion winners only when outcomes are linked to exact active content versions with valid denominators, cohort scope and dates; otherwise they remain editorial references or hypotheses;
- отдельный редакторский проход после черновика: убрать воду, повторы и канцелярит, сохранив факты; сокращение 15–30% и ориентиры длины предложений — мягкие редакторские эвристики, не жёсткие лимиты;
- условная специализация для новостроек, которая применяется только при явном типе рынка/подтверждённых данных о новостройке; общая логика генератора остаётся для вторички, аренды и других типов недвижимости;
- естественное использование релевантной семантики; hashtags не включаются по умолчанию;
- анализ конкурентных формулировок и структуры с разграничением частоты и доказанной эффективности;
- linting достоверности, читабельности, семантической релевантности, обещаний и compliance.

Система не должна обещать рост органического ранжирования, query-level CTR или конверсии без соответствующего источника данных. Конкурентная частота не равна эффективности. Описание должно переводить реальные характеристики в понятную пользу, не добавляя неподтверждённых выводов.

### Photo Intelligence

Quality, room classification, duplicates, cover candidates, gallery order and experiment history. Media records preserve source, rights, capture/update date, depicted scope (lot/building/complex), media kind and any required display label.

### New-build Listing & Gallery Composition

A market-type-scoped specialization composes listing copy and a media storyboard from the same canonical property facts, provenance records and optional Buyer Brief. It distinguishes an individual lot, a complex-wide card and a multi-lot series; separates lot facts from complex facts; and routes only NEW_BUILD objects to the new-build listing/gallery workflow. Resale and rental remain on the universal real-estate workflow. The detailed contract is [New-build Content & Gallery](NEWBUILD_CONTENT_AND_GALLERY.md).

The listing stage produces an evidence-grounded title, hook, structured description and deliverable CTA. The gallery stage classifies available media, proposes an order and cover alternatives, flags missing materials, checks image/claim consistency and creates a per-lot series matrix when needed. Both stages share Buyer Brief priorities and the Compliance Engine. Imported Avito image limits and moderation notes remain unverified until confirmed against current official guidance; no direct photo-ranking or conversion claim is made. Gallery planning is advisory and human-reviewed; it does not publish or mutate Avito listings.

### Compliance Engine

Versioned rules, source/date/severity, duplicate detection, content/photo/data/budget preflight and moderation incidents.

### Publication & Lifecycle

State machine объявления, permitted transitions, idempotency, sync and reconciliation. Live publication is not part of the current description-content phase.

### Performance Marketing

Avito-native impressions/views/contacts/spend and other verified platform metrics are ingested from Avito rather than recreated for product parity. Agency-owned qualified leads/viewings/reservations/deals/margin come from CRM or other authoritative business sources. The intelligence layer joins both sides into unit economics, ROMI and marginal-return decisions. Derived metrics preserve unknown semantics. These integrations are future work until explicitly authorized and provisioned.

### Cohort Engine

Comparable groups by ЖК, geography, price, rooms, area, market type, class, lifecycle and time. Promotion dose experiments use a versioned exact-comparability scope (property type, complex, rooms, price band and area band); records missing any required dimension are excluded rather than pooled into a broad property-type cohort. Only live ACTIVE/PROMOTED listings on AVAILABLE properties qualify. A property with multiple live Avito listings is excluded from randomized dose tests to avoid cross-arm cannibalization and treating correlated ads as independent observations.

### Decision Engine

Produces explicit problem/evidence/hypothesis/action/effect/confidence/cost/risk/autonomy/measurement/rollback.

### Guardrails

Independent deterministic layer between recommendation and execution.

### Execution

Official/allowed mutations only. Mutation requests must be auditable, bounded and idempotent where possible.

### Decision Journal

Immutable history of recommendation, approval, execution result and evidence snapshot.

### Outcome Evaluator

Measures post-action results with defined windows and uncertainty.

### Experiment & Learning

Controlled hypotheses; does not learn causal rules from simple before/after correlation. Controlled evidence keeps randomized/exposed units (for example, listings) separate from the funnel denominator (impressions, views, contacts or qualified leads). The evaluator checks the latter against arm-specific funnel snapshots and uses it for power/uncertainty; assignment/exposure counts only establish unit-level integrity and balance. Covariate balance uses the latest trusted pre-test context per assigned unit, selected by timestamp rather than input order; missing, malformed or ambiguous duplicate snapshots fail closed. A listing-level assignment does not by itself imply visitor-level randomization or prove that Avito served two content variants to the same listing. Internal assignment/exposure row consistency is not channel-delivery evidence; controlled causal learning remains blocked until an authoritative delivery source verifies the assigned variant for each analysis unit.

### Reporting

Dashboard, regular reports, anomaly alerts and human work queue.

## 5. Автономность

| Class | Meaning | Default examples |
|---|---|---|
| L0 | Observe | sync, metrics, anomaly detection |
| L1 | Recommend | content/budget recommendations |
| L2 | Approve & Execute | publication, material edits, promotion changes |
| L3 | Autonomous | only reversible low-risk actions inside explicit policy |

L3 is opt-in. Paid actions and irreversible/high-impact mutations should default to L2 until production evidence justifies narrower autonomous policies.

## Temporary Content Studio hosting boundary

The Content Studio may be exposed temporarily for owner-led acceptance only after access protection is enabled. The Node server binds to loopback by default; binding to a non-loopback host requires an access password of at least 16 characters. When configured, HTTP Basic Auth protects the HTML and every API route; only the minimal `/health` response is unauthenticated for platform health checks. The hosting provider must terminate HTTPS/TLS. Security response headers disable framing, MIME sniffing and referrer leakage.

The temporary service must not receive Avito or CRM credentials, must keep `EXECUTION_ENABLED=false`, and must not expose publication or mutation capabilities. PostgreSQL is optional for the Buyer Brief acceptance run; omitting `DATABASE_URL` avoids persisting property drafts and history. Store `OPENAI_API_KEY` and the Content Studio access password only in the provider's secret environment settings, never in GitHub or chat. Stop/delete the temporary service after acceptance.

## 6. Publication state machine

```text
DRAFT
  ↓
VALIDATION
  ├──→ NEEDS_HUMAN_REVIEW
  ↓
READY
  ↓
PUBLISHED → MODERATION
               ├──→ REJECTED
               ├──→ BLOCKED
               └──→ ACTIVE
                       ├──→ PROMOTED
                       ├──→ EXPIRING → EXPIRED → REPUBLISH_REVIEW
                       └──→ ARCHIVED
```

Actual transitions must be constrained by verified Avito capabilities; this diagram is the internal domain model, not a claim that every transition has a public API.

## 7. Data ownership

Each canonical value should carry at least:

```text
value
source
source_record_id
observed_at
verified_at?
confidence?
```

Priority is field-specific. CRM/property inventory may own availability and margin; Avito owns Avito-side status and platform metrics; human/operator may own verified qualitative facts.

## 8. Integration boundary

`integrations/avito` is an anti-corruption layer. Domain code must not depend directly on arbitrary Avito response shapes.

For each operation classify capability as:
- CONFIRMED_OFFICIAL
- AVAILABLE_INTEGRATION
- NEEDS_VERIFICATION
- NOT_SAFE_OR_UNAVAILABLE

No guessed endpoints. A client, adapter or importer in source code is not proof of a live account connection.

## 9. Safety boundary

Before a mutation:

```text
candidate action
→ policy/autonomy check
→ compliance
→ current-state reconciliation
→ budget/risk limits
→ idempotency/precondition
→ approval if required
→ execution
→ result reconciliation
→ journal
```

An uncertain mutation outcome must not be blindly repeated.

## 10. Initial repository target

```text
src/
  domain/
    property/
    listing/
    content/
    photos/
    compliance/
    performance/
    cohorts/
    decisions/
    experiments/
  application/
    ingestion/
    publication/
    analytics/
    orchestration/
    reporting/
  integrations/
    avito/
    crm/
    notifications/
  infrastructure/
    db/
    queue/
    observability/
  safety/
    guardrails/
    approval/
    execution/
tests/
docs/
skills/
knowledge/
migrations/
scripts/
config/
```

This is the target architecture. Empty implementation directories are added only when work begins; documentation defines boundaries first.

## 11. Definition of production-ready

Production-ready does **not** mean “code compiles”. At minimum:
- current API contracts verified;
- read-only smoke against the intended account;
- migration tests on real PostgreSQL;
- mutation mock/contract tests;
- rate-limit behavior tested;
- concurrency-safe budget/execution controls;
- secrets management;
- observability and alerts;
- backup/recovery strategy;
- approval UX;
- incident/rollback procedures;
- acceptance tests for unknown-data semantics;
- explicit evidence that no prohibited automation path exists.


## Property Passport & Developer Data Collector

The NEW_BUILD workflow now has a planned, explicit ingestion boundary documented in [Property Passport & Developer Data Collector](PROPERTY_PASSPORT_AND_COLLECTOR.md). The collector is part of Property Knowledge Core, not a second database or an independent listing generator.

Pipeline:

```text
Developer URL / manager files
  → Source Registry
  → bounded Page Discovery
  → permitted Fetch Adapters
  → HTML / JSON-LD / DOCX extraction
  → normalization
  → field-level Evidence Registry
  → scope + identity resolution
  → explicit fact applicability resolution
  → conflict / freshness review
  → Complex → Building → Lot passport builder
  → existing NewBuild Intake
  → existing copywriting + gallery + acceptance pipeline
```

DOCX candidate mapping is a deterministic subflow: `EditableDocumentBlock` extraction → `buildDocxPassportMappingItems` → exact-label suggestions from `suggestDocxPassportField` → scope-aware candidate mapping. Exact, unique COMPLEX-level labels are automatically prefilled against the passport's single complex subject by `buildDocxPassportComplexAutoMappings`; the operator reviews the proposed values and explicitly saves them as CANDIDATE facts. BUILDING and LOT mappings still require an explicit exact target selection; the system never infers a building or apartment from a generic label. Duplicate values for the same field, unknown labels, ambiguous trailing context and unsupported multi-column layouts remain unmapped. A suggestion is offered for exact inline paragraph label/value pairs, two-cell label/value rows, and three-cell label/value/unit or label/value/source-status rows only when the first cell is an exact recognized label and the trailing context is recognized. Label, unit and source-status cells remain context only and have no mapping control; only the value cell can be mapped. The complete table row is retained in the evidence excerpt. `buildDocxPassportSuggestedMappings` applies only exact-scope suggestions and excludes duplicate field keys.

Canonical scopes are Complex, Building and Lot. Every candidate fact retains raw and normalized values, exact source locator, authority, retrieval/effective dates, extraction method and status. Schema 1.1 adds explicit finite-target applicability relations without rewriting a fact's source scope, and evidence-backed `checkedAt` / `checkedBy` / `checkEvidenceId` rechecks for volatile offer facts. LLM/OCR output is a candidate, not verification. Field-specific authority and freshness rules replace global last-write-wins. Specific LOT / MULTI_LOT_SERIES availability may be claimed only when fresh evidence is present and scoped to that exact lot or series. Missing or stale availability means omit the claim or describe it as unknown; it never blocks drafting, editing, saving or export. The owner decides whether the saved listing is ready to publish.

Reuse policy: audit MIT-licensed PropertyWebScraper as the primary extraction-engine candidate; assess MIT realtor-agent skills for patterns and isolated reusable components; keep Avito MCP as a separate future integration candidate. Do not copy immoJUMP skills into a third-party product because its current license restricts product integration/redistribution. Do not copy repositories without a confirmed compatible license. No third-party code is adopted until source commit, license, dependency, security and test compatibility are reviewed.

The first release is bounded and read-oriented. Source facts retain provenance and can be reviewed, but a separate passport-level manager approval is not required for listing generation. Owner-selected presentation assets can be offered without a separate rights-confirmation or SLA workflow. Missing or unverified optional data never blocks drafting, editing, saving or export. The system does not publish to Avito and does not alter RESALE/RENTAL workflows. Technical protections remain invisible infrastructure, not publication controls.


### Implemented collector adapters (first slice)

- `src/integrations/property-collector/structured-page-extractor.ts`: deterministic extraction from supplied HTML using JSON-LD, Open Graph, meta description and page title; emits source-located candidates and diagnostics.
- `src/integrations/property-collector/safe-http-fetcher.ts`: bounded public HTML fetch using built-in Node HTTP(S), DNS resolution pinned to validated public addresses, redirect revalidation, private/reserved IP rejection, credential-free requests, timeout, HTML-only content types and response-size limits. This is a fetch boundary, not a crawler.
- `src/integrations/property-collector/host-rate-limiter.ts`: in-memory per-host minimum request interval and concurrency cap. `fetchPublicHtml` can enforce it for every host encountered through redirects; callers receive a retry delay instead of silently retrying.
- `src/integrations/property-collector/page-discovery.ts`: ranks relevant same-origin HTML/document links from already-fetched HTML, removes tracking parameters, excludes login/account/API routes and applies a strict candidate cap. It does not crawl or infer facts.
- `src/integrations/property-collector/collect-developer-site.ts`: orchestrates bounded seed/page fetch, discovery, extraction, artifact metadata, evidence locators and CANDIDATE fact output. Requires a registered source marked `ALLOWED` with `OFFICIAL_DEVELOPER` authority, enforces seed/source origin equality, and requires caller-supplied scope/subject assignment for every page. Raw HTML and candidate records are returned to the caller but are not durably persisted by this slice.
- `src/integrations/property-collector/merge-collection-into-passport.ts`: appends collector artifacts, evidence and CANDIDATE observations to an existing passport draft only when every record uses an already registered source and all record IDs are unique; runs the canonical passport validator after merge. It never promotes facts.
- `src/infrastructure/db/postgres-property-passport-store.ts` plus migration `0055_property_passport_storage.sql`: append-only passport version snapshots and raw HTML artifact bytes, saved in one transaction. The store verifies exact byte hash/size against snapshot metadata, requires previously referenced HTML artifacts to exist, and refuses APPROVED snapshots while any review issue remains. Migration application against a live database is not yet verified.
- `src/application/property/ingest-developer-site.ts`: application-level workflow joining registered-source validation, bounded collection, passport merge, immutable DRAFT version creation and a persistence port. The registered passport source must itself be ALLOWED/OFFICIAL_DEVELOPER and match the supplied source origin before any network request.
- `scripts/content-studio-server.ts` exposes authenticated `POST /api/property-passport/collect` behind the existing Basic Auth middleware. The request must supply a passport draft, registered source ID, next version number and explicit URL → scope/subject assignments; the route uses a 1-second per-host throttle and returns CANDIDATE facts and review diagnostics only.
- `safe-http-fetcher.ts` supports allowed-origin enforcement and rejects cross-origin redirects before requesting the redirected host; the collector always pins requests to the registered developer origin.
- CI run `50323143131` passed the source-registration, cross-origin redirect and application-workflow tests with all 961 tests passing (0 failures) on 2026-12-18.
- Fetcher and collector now preserve original response bytes separately from decoded HTML so SHA-256 evidence is calculated over the exact stored payload.
- `tests/merge-collection-into-passport.test.ts` covers successful provenance merge, unregistered source rejection and duplicate-ID rejection. CI run `50320973463` passed repository sanity, TypeScript and all 949 tests (0 failures) on 2026-12-18.
- `tests/collect-developer-site.test.ts` covers the end-to-end synthetic developer-site pipeline, explicit scope assignment, source allowlist and origin checks. CI run `50320579697` passed repository sanity, TypeScript and all 946 tests (0 failures) on 2026-12-18.
- `tests/property-collector-pipeline.test.ts` uses a synthetic developer site to exercise discovery → safe fetch → JSON-LD extraction → explicit-scope CANDIDATE mapping. CI run `50319617052` passed TypeScript and all 939 tests (0 failures) on 2026-12-18.
- Fetcher + host-throttle regression tests passed in CI run `50318952181` (932 tests, 0 failures) on 2026-12-18.
- Fetcher security regression tests passed in CI run `50318590985` (926 tests, 0 failures) on 2026-12-18.
- `src/integrations/property-collector/passport-candidate-adapter.ts`: maps candidates into the passport evidence model. Caller must explicitly provide scope and subject; all extracted values remain CANDIDATE.
- `src/integrations/property-collector/passport-newbuild-intake-adapter.ts`: maps Complex / Building / Lot facts and media into the existing NewBuild Intake. Building-level facts/media retain their building ID; claim/media checks only consider the selected lot's building.
- `src/domain/passport-fact-policy.ts`: applies field-specific source authority and freshness windows; conflicting confirmed observations block validation. Price/availability/financing use a one-day window and authorized inventory/operator confirmation, with a required evidence-backed recheck timestamp; handover and stable property/project facts use their own authority and freshness policies; location facts use map/operator sources with a 30-day window.
- `schemas/property-passport.schema.json` is the formal draft-2020-12 JSON Schema; schema 1.1 adds `applicability` and the complete recheck attestation while remaining additive/backward-compatible with 1.0 snapshots. `PropertyPassportVersion` provides a typed deep-readonly snapshot with approval metadata validation.
- Unknown fact observations may carry null/absent values but cannot contain a normalized value. The adapter does not export unknown observations as listing facts. Operator-uploaded source artifacts may use opaque `artifact:<id>` references instead of public URLs; both locators at once or internal refs on non-operator sources are rejected.
- GitHub Actions run `50317117665` passed repository sanity, TypeScript and all 911 tests (0 failures) on 2026-12-18.
- `src/integrations/property-collector/passport-newbuild-intake-adapter.ts`: explicit compatibility boundary into the existing NewBuild Intake. Caller supplies listing scope, construction stage and selected lot IDs; original fact scope is preserved. Higher-scope facts reach a selected lot only through a manager-reviewed, evidence-backed applicability relation; conflicting direct/inherited values block hand-off. Only VERIFIED / OPERATOR_CONFIRMED facts that pass authority, freshness and recheck policy are marked verified.
- The compatibility adapter and extractor slice passed GitHub Actions run `50315880895` (repository sanity, TypeScript typecheck and 898 tests; 0 failures) on 2026-12-18.
- The implementation is adapted from the extraction/mapping/diagnostic patterns reviewed in PropertyWebScraper. It is not a crawler or network fetcher.
- MIT realtor workflow patterns from `tderoussel/agent-skills` are adapted in the Avito copywriting skill's claim-ledger and lead-magnet references. Original license and source attribution are recorded in the prior-art audit.

P1.7 document ingestion keeps an application-owned extractor boundary and immutable artifact/provenance model. DOCX extraction is implemented with pinned Mammoth 1.13.1 in a bounded worker and parse5 8.1.1; `docx-zip-guard.ts` preflights archive structure and resource limits, and `docx-passport-candidate-adapter.ts` maps selected locators into CANDIDATE facts. The authenticated Content Studio workspace supports DOCX and RTF upload, block inspection, automatic prefill of unique exact COMPLEX-level fields, explicit BUILDING/LOT target mapping, candidate review, version history and original artifact retrieval. RTF uses MIT `rtf-parser-tt@0.7.0` behind a project-owned WebAssembly byte adapter in a bounded worker; declared code pages and original bytes are preserved, and parser table-cell tabs/row breaks are normalized into stable paragraph/table-cell locators. Ambiguous tabbed text and table structure mismatches are surfaced as warnings rather than silently treated as certain. PDF is excluded from MVP by owner decision and has no parser, upload UI or API. XLSX remains deferred. The operating passport skill remains DRAFT_FOR_OPERATOR_REVIEW until approved. See `docs/audits/EDITABLE_DOCUMENT_EXTRACTION_PRIOR_ART_AUDIT.md`.


### Manager-controlled fact applicability

The existing passport schema 1.1 `PassportFactApplicability` relation is managed through the Content Studio review workspace. A manager can create an explicit finite target set for COMPLEX → BUILDING, COMPLEX → LOT, or BUILDING → LOT, with a rationale, reviewer attestation, and a linked manual evidence record tied to the fact's registered source. LOT facts cannot be propagated. Targets are checked against the actual parent hierarchy by the domain validator. Revocation removes the relation only from the newly persisted snapshot; prior immutable versions retain the historical relation, and the new snapshot receives a linked `MANUAL_CONFIRMATION` evidence record containing the revocation rationale. Applicability can be assigned only from VERIFIED or OPERATOR_CONFIRMED facts. `persist-passport-applicability-decision.ts` owns expected-version comparison, immutable DRAFT creation and append-only store persistence; a concurrent unique-version collision is surfaced as HTTP 409. Every create/revoke is versioned and requires the expected current version.


## Product boundary: external presentations

The Avito listing-generation product may reference, validate and offer an already existing presentation as a buyer lead magnet. It does not generate or edit presentations and has no slide editor, presentation renderer, PDF composition/export engine or presentation-production pipeline.

A presentation generator is a separate, large product to be developed in a different environment, with its own repository/project boundary, architecture, prior-art review, roadmap, deployment and acceptance criteria. It is not an Avito dependency or milestone. The Avito workflow must remain useful when no presentation exists: it can request another verified lead magnet or return NOT_READY according to the existing new-build acceptance gate.


### Property Passport normalized evidence read model

The immutable versioned JSON snapshot remains the canonical aggregate. Migration 0057 adds a version-scoped relational read projection for subjects, sources, artifact metadata, evidence, fact observations, applicability targets and media. `PostgresPropertyPassportStore` persists the snapshot and projection in one transaction; the projection cannot be independently mutated. SQL consumers can query facts by passport, canonical fact key, COMPLEX/BUILDING/LOT scope, subject ID, status and version. The latest-facts view is a convenience read surface, not a readiness or publication decision. Notion remains the interim operator register; the relational projection is the backend evidence layer once the migration is applied and verified.

### Content Studio normalized fact read view

The operator UI reads the latest immutable passport version through the authenticated read-only facts endpoint. The repository query joins facts to the exact version's subject, source and evidence; it never merges evidence across versions. Scope/status filters and bounded pagination are supported. Manager writes continue through the existing domain review services and immutable snapshot persistence. The normalized SQL projection is not a second editable source of truth. Operators can reopen a saved passport by ID to restore its latest snapshot and review queue. CI run `50361771476` passed 1,020 tests (0 failures).

### Passport-backed new-build copy generation

The Content Studio's `POST /api/property-passport/draft` path uses `PostgresPropertyPassportStore.getLatestVersion` and `preparePassportNewBuildCopywriterInput`. The operator must select one concrete LOT and construction stage. The existing passport-to-NewBuild adapter preserves original scope and only carries COMPLEX/BUILDING facts into the selected lot through explicit, current applicability relations. Only VERIFIED and OPERATOR_CONFIRMED observations are passed as model-allowed facts; CANDIDATE, CONFLICTED, STALE, REJECTED and UNKNOWN observations are not copywriter inputs. An explicit key-alias dictionary maps passport vocabulary to existing copywriter field keys; unmapped facts are withheld and reported for review, and key collisions block generation. Generated claim provenance retains passport/version/fact IDs, source URL, evidence locator, original scope/subject and applicability relation. The endpoint calls the existing `createReviewedVariants` pipeline, attaches New Build Acceptance as a non-blocking editorial diagnostic, saves drafts to the existing content store, and never publishes. Missing lead magnets or acceptance scores do not block generation, saving or export; exact passport/lot/version integrity and factual provenance remain enforced. CI run `50364053132` passed repository sanity, TypeScript and all 1,025 tests (0 failures). Live database and operator acceptance remain separate gates.


## Creative Performance Learning — единый контур оптимизации объявлений

Полная спецификация: [docs/CREATIVE_PERFORMANCE_LEARNING.md](CREATIVE_PERFORMANCE_LEARNING.md).

Этот контур объединяет Content Engine, JTBD/Buyer Brief, Description Intelligence, Photo Intelligence, Listing Conversion Intelligence и Experiment/Learning. Он измеряет не «качество текста само по себе», а результаты отдельных компонентов объявления на подтверждённых данных.

Архитектурные правила:
- раздельно измерять показы → просмотры (CTR), просмотры → контакты, контакты → квалифицированные лиды, сделки и зрелый вклад в маржу; высокий CTR без качества лида не является достаточным победным результатом;
- сохранять immutable snapshots заголовка/структурированных полей, первого экрана/описания, JTBD framing, фото/порядка галереи, CTA, лид-магнита и активной версии объявления;
- тестировать одну переменную за эксперимент; bundle-тесты трактовать только как эффект пакета;
- использовать существующий title experiment registry и immutable activation history, расширяя общий контракт поэтапно и сохраняя обратную совместимость;
- явно различать randomized experiment, matched-listing experiment, quasi-experiment и observational comparison; текущий title workflow назначает варианты на уровне объявлений и не является visitor-level split test;
- использовать весь контекст владельца, optional Buyer Brief и обратную связь покупателей/CRM как источники JTBD-гипотез; не заставлять владельца заполнять анкету для каждого объявления и не выдавать гипотезу о мотивации за установленный факт;
- рекомендации KEEP / CHANGE / REMOVE / ADD / TEST NEXT должны содержать выборку, знаменатели, полноту данных, неопределённость, ограничения и область применимости;
- не создавать вторую редакторскую шкалу: Description Intelligence остаётся существующей семимерной диагностикой, а acceptance gates остаются отдельными;
- не выполнять автоматическую публикацию/изменение активного объявления: активация требует существующего человеческого approval и execution guardrails.

Порядок доказательств: DATA_QUALITY_CHECKED → OBSERVATION → MATCHED_ASSOCIATION → EXPERIMENTAL_RESULT → CAUSAL_EVIDENCE → VALIDATED_KNOWLEDGE. Частота паттерна и корреляция не равны причинному эффекту. Неизвестные метрики не равны нулю. CRM/финансовая причинность блокируется без доказанной связи лида с активной версией и полной зрелой когорты.


## Buyer JTBD and headline decision layer

The unified copywriting entrypoint remains the only top-level writing workflow. Headline writing and JTBD are subordinate reference modules, not competing skills or independent scoring systems.

- `skills/avito-real-estate-copywriting/references/BUYER_JTBD_REFERENCE.md` defines the situation-based job statement and Push / Pull / Anxiety / Habit prompts. Segment libraries are hypotheses until validated by buyer interviews, CRM outcomes and actual feedback.
- `skills/avito-real-estate-copywriting/references/HEADLINE_WRITING_STANDARD.md` governs the creative treatment of titles and first-screen hooks after platform field behavior is established.
- Platform capability precedes copy: determine whether a title is generated from structured category attributes, free-form, or hybrid. For Avito real-estate categories, structured attributes may generate the public title; never assume a free-form title or universal 50-character limit. Confirm current category/API/autoload behavior before publishing. Verify Cian/Yandex constraints separately.
- A JTBD angle must remain tied to one primary buyer task and a verified fact with correct LOT / BUILDING / COMPLEX scope. Do not infer personal motives from demographics, a click or a property attribute.
- Mortgage, market, delivery, school-distance and investment claims from working research drafts are not advertising facts without current primary evidence and exact applicability.
- Reuse Buyer Brief, claim ledger, title experiments, conversion intelligence and Creative Performance Learning. No duplicate JTBD database, headline generator, scorecard or experiment store.
- A creative winner is judged across the funnel and qualified outcomes, not by editorial preference or CTR alone. Matched listing comparisons are not visitor-level randomized A/B tests.


### Creative experiment implementation boundaries

The current codebase contains more than one bounded experiment workflow and must not be replaced by a new parallel engine:

- Title experiments (migrations 0050–0051) persist matched-listing plans, operator-confirmed active content-version assignments and aligned metrics.
- Description experiments (migrations 0052–0053) persist matched-listing assignments, baseline/confounder events and append-only offline evaluation snapshots. Their evaluator is deliberately `OBSERVATION_ONLY`; source labels do not authenticate Avito metrics.
- Cover/gallery code validates single-variable media changes and proposes experiments, but an equivalent persistent media experiment lifecycle/evaluator was not found.
- Generic decision learning persists assignments/exposures and has power/evidence gates, but `deriveControlledEvidence` currently sets `deliveryVerified=false`; no controlled causal outcome can pass until authoritative platform delivery evidence is integrated.
- Listing Conversion Intelligence and query-to-content learning remain observational, not causal.

The next integration layer should first read/adapt these existing records into a common experiment view. Keep existing stores and APIs; do not create new generic experiment tables until adapter compatibility and actual unmet needs are demonstrated. Full audit: `docs/audits/CREATIVE_EXPERIMENTS_PRIOR_ART_AUDIT.md`.


## Avito listing analytics skill

Исследование «Система аналитики объявлений и конверсий Авито» нормализовано в подчинённый `skills/avito-listing-analytics/SKILL.md`. Он использует существующие Avito Stats, KEY OS/CRM, Cohort Engine, Listing Conversion Intelligence и Creative Performance Learning для проверки данных, атрибуции, расчёта CPQL/цены встречи, когортной диагностики и рекомендаций. Это advisory-only методика: она не создаёт параллельную БД, collector, CRM, experiment store или исполнительный контур. Конкретные API, scopes, лимиты и числовые пороги требуют актуальной проверки; никакие финансовые или публикационные действия автоматически не выполняются. Архитектурное решение и ограничения: `docs/AVITO_NEWBUILD_OPERATIONS_SKILL.md`.


### Characteristics-to-description overlap handoff

The passport-backed new-build generator derives the structured LOT characteristics supplied to Description Intelligence from the same verified, lot-scoped facts admitted by the passport adapter. The handoff is centralized in `buildDisplayedCharacteristics` and passes buyer-visible characteristic values (not UI labels) for room count, total area, floor/building floors, price, handover and finish, so exact values such as `42,6 м²` can be matched against natural description wording. `createReviewedVariants` forwards these values to the existing overlap diagnostic. Missing structured characteristics remain `NOT_CHECKED`; the diagnostic does not claim semantic-paraphrase detection. Candidate, conflicted, stale, rejected and unknown passport observations remain excluded. This is a draft-quality diagnostic only and does not approve or publish an Avito listing.


## Mandatory development operating method

All repository work follows the canonical [Development method](DEVELOPMENT_METHOD.md). This is an architectural constraint on how the product is built and maintained, not an optional team preference. Scenario completion is the unit of progress; implementation, focused regression coverage and required documentation are batched into one coherent delivery. Routine work targets main directly. The method preserves provenance, applicability, immutable version lineage, fact-integrity and technical access controls; it does not introduce manager approval, publication-readiness or pre-export permission gates. It reduces process fragmentation without weakening protections against data loss, unauthorized access or cross-property/version leakage. Resource efficiency is part of this constraint: read relevant context once and reuse it, batch independent repository reads, finish end-to-end discovery before writing, assemble and review a complete package before committing, and avoid repeated CI polling or redundant full-suite runs. Verification remains risk-based and must never be skipped where critical guarantees are touched. Conflicting older branch/PR/commit guidance is superseded by the canonical policy.


## Owner-confirmed boundary — Passport Builder and Listing Studio

The ЖК Passport Builder is a project-level product-intelligence process, not a listing writer or a default fact-auditing service. The owner is responsible for the completeness and factual correctness of supplied project information. Passport Builder structures that material, derives source-linked practical advantages, maps relevant external infrastructure and pedestrian accessibility, and produces a versioned Complex Marketing Profile with positioning and USP hypotheses. It must not re-verify owner-supplied facts unless explicitly requested.

Listing Studio is a separate apartment-level process. It consumes the structured passport/profile, the exact selected lot, buyer context and the independent editorial reference library. Raw developer documents are inputs to Passport Builder, not a substitute for the structured profile in Listing Studio. The stable interface is the versioned passport plus Complex Marketing Profile. See [the product intelligence contract](COMPLEX_MARKETING_PROFILE.md). This is the target boundary; do not claim the profile generation or pedestrian-route enrichment is implemented until code and tests demonstrate it.
