# Architecture — AI-авитолог

## 1. Цель системы

AI-авитолог — автономная система управления Avito как performance-каналом недвижимости, а не просто генератор объявлений.

Цикл:

```text
Observe → Analyze → Decide → Act → Measure → Learn → Report → Repeat
```

Целевая функция: максимизировать качественные обращения, сделки и экономический результат при контролируемых расходах, соблюдении правил Avito и минимальном ручном участии.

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
15. **Open-source-first, not build-first.** Before substantial implementation, search GitHub and relevant ecosystems for existing solutions, inspect source/tests/maintenance, verify licenses, compare compatibility and record an explicit reuse/build decision. Do not recreate a capability until the audit explains why reuse is unsuitable.
16. **Reuse at component boundaries.** Prefer maintained libraries or narrow adapters for commodity capabilities (parsing, queues, XML construction/validation, API clients, image classification) while keeping our canonical property/fact/provenance model, employee workflow, business rules, audit trail and decision logic under our control.
17. **Repository discovery is continuous.** Maintain and expand a watchlist of relevant GitHub owners, repositories, forks and upstream dependencies. Re-run discovery when scope changes or a new sub-capability appears; known repositories are a starting point, not the search boundary.

## 2A. Open-source reuse and build-versus-buy boundary

The detailed mandatory procedure, audit template, current watchlist and candidate decisions are maintained in [OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md](OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md). This section defines the architectural consequence.

### Component-level reuse strategy

| Capability boundary | Preferred approach | What remains owned by Content Studio |
|---|---|---|
| DOCX/PDF/XLSX parsing | Reuse maintained parser libraries after corpus/quality and license checks | Passport field mapping, provenance, confidence, fact review and property identity |
| CSV column-mapping UI | Reuse/adapt a safe vanilla-JS mapping component where it fits the employee workflow | Versioned mapping templates, canonical field schema, provenance, server-side validation and approval |
| Bulk queue / job execution | Reuse a suitable queue or worker component where it satisfies durability and operational requirements | Batch state machine, row-level readiness, idempotency contract, authorization and audit semantics |
| XML serialization / validation | Reuse a licensed serializer/validator or proven feed component if it supports the verified real-estate schema | Canonical property data, Avito category mapping contract, schema versioning, readiness and export manifest |
| Avito API / MCP | Prefer a maintained official-API adapter where account scopes and operation semantics are verified | Authorization gates, action policy, approval, idempotency, reconciliation and business workflow |
| Image/document intelligence | Benchmark maintained models/libraries against representative evidence before adoption | Property-specific evaluation, employee review, experiment evidence and measured business outcomes |
| Analytics / metrics | Use permitted official platform data and authoritative agency sources | Cross-source reconciliation, unit economics, provenance, causal evaluation and decision quality |

### Mandatory decision process

For every substantial feature, document:
1. Capability requirements and acceptance criteria.
2. GitHub/ecosystem search coverage, including multiple owners, organizations, forks and known watchlist entries.
3. Candidate source files, exact revision, tests, CI, releases, maintenance and dependencies.
4. Actual license evidence and compatibility; no license or unclear rights means no code copying/adaptation.
5. Security, privacy, platform-policy, account-access, scale, memory, retry, idempotency and recovery review.
6. Fit/gap analysis against current internal code and the cost/risk of integration versus replacement.
7. Explicit decision: **ADOPT / INTEGRATE / ADAPT / PATTERN ONLY / BUILD / DEFER / REJECT**.
8. Recorded rationale and follow-up owner/action.

A README or demo is a discovery lead, not proof of correctness. A repository that supports generic Avito Autoload is not automatically suitable for residential real estate. An API/MCP tool that triggers a configured feed is not an XML generator. A feed generator is not automatically a durable 9,000-row batch manager.

### Current Bulk Publication reuse decisions (2026-12-17)

The detailed source-level comparison is [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md).

- A residential-real-estate Avito mapper/XML endpoint exists in nick4man/victory. Treat it as pattern-only: no verified license was found and its own testing notes report no feed-controller specs. Its 5,000-property cap and static category map do not meet our batch/schema requirements.
- Web-A1/avito is a local construction-materials Excel/plan/photo/XML pipeline. It has no verified license and does not replace our durable owner-scoped B1 batch lifecycle.
- Keep B1. Evaluate pg-boss (MIT, compatible Node engine floor, PostgreSQL-backed retries/backpressure/dead-letter/concurrency) against our current one-shot worker before building a continuous worker/scheduler. Our batch/item tables remain the canonical business ledger.
- fast-xml-builder (MIT) is the preferred B3 serializer candidate. fast-xml-validator can provide custom local business-rule checks but is not W3C XSD and cannot prove Avito acceptance.
- Avito MCP/API projects and the MissiaL Avito API snapshot are future integration/contract references only. The API snapshot contains Avito-owned documentation outside the author's MIT code license; no API integration is authorized.
- No third-party code or runtime dependency is adopted by this decision. Official current Avito real-estate category contract remains the mandatory B3 gate.

### Current Bulk Publication architecture decision

- Preserve B1a–B1f: CSV/XLSX/manifest ZIP intake, owner-scoped persistent batch/item/event state, idempotency, bounded claims, leases/fencing, queue/pause controls, one-shot intake validation worker and PostgreSQL 9,000-row crash/recovery acceptance.
- B1 is CI-verified for the implemented backend and intake-validation scope; employee acceptance remains open. Do not misrepresent the one-shot intake worker as a full preparation/enrichment worker.
- The current preview does not reconcile imported rows against the authoritative property inventory. Rows remain NEEDS_REVIEW until versioned mapping, reviewed passport linkage and inventory reconciliation are implemented; no row is promoted to READY by assumption.
- The comparative audit is complete: Web-A1/avito is a local construction-materials pipeline and pattern-only; nick4man/victory has a residential Avito feed mapper but is pattern-only because no verified license and inadequate feed-controller tests were found. Neither replaces B1 or supplies an authoritative current Avito schema.
- Source-level comparison completed: defer pg-boss for current B1 because the batch/item tables already provide durable queue state, DB-clock leases, fencing and recovery. A second queue would duplicate job state and would not enable parallel chunks inside one batch.
- `manticorp/csv-mapper` is **PATTERN ONLY** for B2. MIT is verified, but the inspected renderer's unsafe HTML insertion patterns and browser-side whole-file model do not fit our current stack/security boundary. Use the mapping UX concept only; implement the employee UI natively in the existing inline Content Studio surface with DOM nodes and `textContent`. Server-side parsing, canonical schema, versioned template persistence, property reconciliation and readiness remain our responsibility. No dependency or third-party code is adopted. Revisit only if measured B2/B3 needs require delayed retries/DLQ, multi-queue priority or worker-fleet orchestration beyond the existing ledger and deployment scheduler.
- Use fast-xml-builder as the preferred candidate for a bounded B3 serialization proof only after the current official residential category contract is verified. fast-xml-validator is an optional custom business-rule layer, not W3C XSD and not proof of Avito acceptance.
- `elchin92/avito-mcp` and `ilyautov/avito-mcp-ru` are possible future API-adapter candidates, not feed generators. The MissiaL OpenAPI snapshot is a research index; its MIT license does not extend to Avito-owned bundled documentation.
- Official current Avito real-estate XML schema remains the controlling contract. No third-party XML shape, field enum, limit or acceptance claim is authoritative without official verification.
- No third-party code or runtime dependency is adopted, no code is copied, and no Avito/CRM account or live operation is authorized by this architecture decision.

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

Selling points, buyer audience, title/description variants, evidence-aware copy, versioning. Description Intelligence — отдельная capability внутри Content Engine; её продуктовые требования закреплены в [docs/DESCRIPTION_INTELLIGENCE.md](DESCRIPTION_INTELLIGENCE.md).

Description Intelligence включает:
- разбор проверенных фактов объекта и выявление пропусков/противоречий;
- buyer-intent и property-specific semantic clusters;
- эвристическая проверка аргументов под выбранный сегмент покупателя с привязкой к подтверждённым фактам;
- объяснимые гипотезы аргументов (факт → потребность покупателя → безопасное редакционное направление), отдельно от доказанной эффективности;
- сводка семантического покрытия по кластерам с раздельным учётом подтверждённых, пропущенных и требующих проверки терминов;
- Hook как обязательную проверку качества начала текста;
- один понятный CTA как обязательную проверку стандартного описания;
- Lead Magnet как опциональное предложение, допустимое только при наличии готового и доступного материала;
- принципы инфостиля «Пиши, сокращай» для заголовков и описаний;
- естественное использование релевантной семантики; hashtags не включаются по умолчанию;
- анализ конкурентных формулировок и структуры с разграничением частоты и доказанной эффективности;
- linting достоверности, читабельности, семантической релевантности, обещаний и compliance.

Система не должна обещать рост органического ранжирования, query-level CTR или конверсии без соответствующего источника данных. Конкурентная частота не равна эффективности. Описание должно переводить реальные характеристики в понятную пользу, не добавляя неподтверждённых выводов.

### Photo Intelligence

Quality, room classification, duplicates, cover ranking, gallery order and experiment history.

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


## 2A. Product delivery governance — vertical-slice-first

The system is delivered in complete employee workflows, not by maximizing the number of independent technical modules.

1. **One primary product direction:** work on one primary product outcome at a time. Supporting discovery may run in parallel only when bounded and non-blocking.
2. **Vertical-slice completion:** prioritize an end-to-end employee capability over further infrastructure expansion. For Publication Studio, the first slice is passport/source facts → human fact review → grounded title/description → readiness → employee-visible result.
3. **Batch after single-item proof:** extend a working single-property flow to 100 objects before treating the same workflow as ready for the 9,000-object scale gate.
4. **Infrastructure freeze:** once an infrastructure substage is sufficient to support the next product slice, freeze its expansion. Add more only when a demonstrated end-to-end blocker requires it.
5. **Evidence separation:** CI VERIFIED, employee ACCEPTED, live integration VERIFIED, and business impact MEASURED are distinct states. Never substitute one for another.
6. **No silent readiness:** imported or mapped facts remain unverified until reviewed. A missing authoritative inventory source blocks reconciliation/readiness; it does not justify inferred property identity.
7. **Official contract before serializer:** Avito XML/category-specific generation remains blocked until the current official real-estate schema, fields, enums, dependencies and media rules are verified.
8. **Scope discipline:** every substantial task states employee outcome, acceptance criteria, dependencies and out-of-scope actions before implementation. Re-check existing repositories and internal capabilities before adding another subsystem.

The owner-approved sequence and stop/go gates are maintained in [ROADMAP.md](ROADMAP.md), [DEVELOPMENT_EXECUTION_PLAN.md](DEVELOPMENT_EXECUTION_PLAN.md), and ADR [2026-12-17-vertical-slice-first-delivery.md](adr/2026-12-17-vertical-slice-first-delivery.md).


## 2B. Development governance: strategy lock and change control (adopted 2026-12-17)

The product strategy, approved delivery sequence, architecture decisions and acceptance contracts are controlled baselines. They are not reopened merely because a new idea, library, refactor opportunity or alternative implementation appears during execution.

### Operating cycle

1. **Plan:** read the current roadmap, execution ledger, relevant ADRs, reuse audits and open PR state before starting work.
2. **Decide once:** define the business outcome, scope, implementation boundary, reuse disposition and measurable acceptance criteria. Record material choices in an ADR or feature audit.
3. **Implement:** follow the approved decision. Do not silently change the architecture, add parallel implementations, expand scope or restart broad research.
4. **Verify:** use proportionate automated evidence on the exact commit, then complete the defined employee/product acceptance.
5. **Close:** record the exact commit, CI evidence, acceptance status, limitations and next dependency. Move to the next approved stage.

### Strategy-change gate

A strategy or architecture change is permitted only when there is concrete new evidence of at least one of the following:
- a critical correctness, security, privacy, legal or platform-policy defect;
- an approved business requirement change;
- a chosen technology or upstream project cannot satisfy an agreed acceptance criterion;
- a newly verified solution materially reduces total cost/risk while meeting the same requirements, with a credible migration path;
- an implementation assumption has been disproved by reproducible evidence.

A preference, speculative improvement, attractive new repository, stylistic refactor, or desire to make the architecture more elegant is not sufficient.

Before changing course, write a short change proposal containing: evidence, affected decisions/PRs, options, cost of switching, cost of staying, risks, migration/rollback plan, and impact on delivery dates. Preserve completed work unless evidence proves it unusable or unsafe. The owner approves material changes; until approval, continue the current safe plan or mark only the affected task BLOCKED.

### Research freeze and anti-loop rule

- Reuse audits already recorded are the default source of truth. Do not repeat the same broad GitHub search during implementation.
- Reopen research only for a named new capability, changed requirements, a material new technical unknown, security/maintenance alert, or a credible candidate with evidence not covered by the existing audit.
- Before any repeat search, state what new question must be answered and which previous audit sections do not answer it.
- A search must end with a decision and a recorded stopping point. Do not keep searching for an abstract “best” solution after the acceptance criteria are met.
- If a credible candidate appears mid-build, compare it with the current implementation and migration cost; do not automatically restart or replace working code.

### Scope and completion discipline

Every implementation task must state: business outcome, in-scope behavior, out-of-scope behavior, chosen approach, reuse references, dependencies, acceptance criteria, and explicit completion condition. “Improve”, “polish”, or “make robust” is not a sufficient task definition.

Once acceptance criteria pass, close the task. Further enhancements become separate backlog items and do not reopen the completed stage unless a critical defect or approved requirement change is found.

CI success is not employee acceptance. Conversely, employee acceptance must not be held hostage by unrelated optional refactors. Use the smallest test surface that proves the contract; avoid heavyweight browser installation or manual local setup when API/database/integration tests provide sufficient evidence.

### Authority and approval

The roadmap defines product priority; the execution plan defines current operational sequence/status; ADRs define accepted technical decisions; feature contracts define acceptance. In case of conflict, stop and resolve the conflict explicitly rather than improvising. No direct `main` changes, PR merges, external account connections, live publication or listing mutations are authorized by this governance section.


## 2C. Mandatory best-system selection — no sunk-cost protection (2026-12-17)

**We optimize for the best safe product, not for preserving our own code.** Existing implementation receives no preference merely because we have already invested time or money in it.

Whenever a credible external/open-source system, repository, library or architecture is identified for a capability we own or plan to build, we must compare it against our implementation at the same capability boundary. If the alternative is demonstrably superior and legally/security/operationally usable, the default decision is to **adopt or migrate to the superior solution**, not to keep building ours.

### Mandatory comparison dimensions
- functional coverage against the actual acceptance contract;
- architectural clarity, separation of concerns and extensibility;
- production readiness, stability, test depth and CI/release maturity;
- security, privacy, licensing and platform-policy compliance;
- scale, performance, memory behavior, retries, idempotency and recovery where relevant;
- maintenance activity, dependency health and upstream support;
- integration fit with our canonical property/fact/provenance model and employee workflow;
- total cost, time-to-working-product and operational burden.

### Decision rule
1. Compare equivalent capability boundaries; do not compare a narrow API adapter with the whole Content Studio.
2. If a candidate clearly wins on the required dimensions and meets all hard gates, record **ADOPT / INTEGRATE / MIGRATE** as the preferred decision. Do not retain our implementation merely because it is already written.
3. Treat past engineering effort as a sunk cost. Count only forward-looking migration, integration, training, operational, security and regression costs.
4. Preserve only the parts that remain superior or are required as agency-specific orchestration, canonical data, provenance, approvals, audit or business logic.
5. If the candidate is better but not a drop-in replacement, prefer a staged migration behind a narrow adapter, with parity tests and a rollback path. Do not continue expanding the weaker implementation while the migration decision is unresolved.
6. If it is not superior or cannot pass license/security/platform/acceptance gates, record why and continue the existing path. “We already built it” is never a valid reason.
7. For material replacement, document evidence, capability boundary, parity/gap matrix, total forward cost, migration sequence, data compatibility, rollback and explicit owner approval before destructive or release actions.

This rule applies both before starting a new component and when a superior candidate appears mid-development. It overrides any informal presumption to preserve in-house code, but does not authorize PR merges, production cutovers, external account access or live mutations without their separate approvals.

**Example — Avito MCP:** if a verified Avito MCP implementation proves more complete, better maintained and safer for the specific official API adapter capability, we should use/adapt it rather than build a competing adapter. It does not automatically replace our property passport, batch manager, content generation or provenance domains if it does not provide those capabilities. The decision must follow a source-level, license and account-scope comparison, not repository popularity or README claims.
