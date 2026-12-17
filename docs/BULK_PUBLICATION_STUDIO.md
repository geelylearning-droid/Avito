# Bulk Publication Studio — пакетная подготовка и публикация объявлений

**Статус:** ROADMAP APPROVED / B1a–B1f CI VERIFIED / EMPLOYEE ACCEPTANCE OPEN  
**Дата включения в дорожную карту:** 2026-12-17  
**Целевой масштаб:** до 9 000 объявлений в одном управляемом пакетном процессе. Это целевой сценарий приёмки, а не утверждение о лимите или гарантированной пропускной способности Avito Autoload.

## 1. Цель продукта

Сотрудник или администратор должен иметь возможность загрузить большой набор объектов один раз, подготовить и проверить объявления пакетно, сформировать совместимый с официальными требованиями Avito XML-фид и контролировать результат по каждому объявлению. Цель — исключить необходимость вручную создавать/отправлять 9 000 объявлений по одному.

«Один пакет на 9 000» означает один пользовательский batch/job с независимой обработкой записей. Это не означает, что Avito обязательно принимает 9 000 объявлений одним HTTP-запросом или без ограничений: фактические требования к размеру фида, частоте, категориям, медиа и Autoload lifecycle должны быть проверены по актуальной официальной документации и на разрешённом аккаунте.

## 2. Границы и безопасность

- До отдельного разрешения реализуем офлайн/локальную пакетную подготовку, проверку данных и XML export; Avito и CRM не подключаем.
- Реальную отправку XML через POST /autoload/v1/upload, изменение, снятие или публикацию объявлений не включать в исполняемый контур до отдельной авторизации владельца, проверки актуального контракта, OAuth/Autoload account flow, прав и ограничений.
- Не использовать scraping, обход CAPTCHA, лимитов, модерации или правил дубликатов.
- Не удалять/снимать объявления и не перезаписывать существующие карточки автоматически. Любые remote mutations — отдельный этап с явным подтверждением, preflight, аудитом и reconciliation.
- Все данные и действия изолированы по организации/проекту/доступам к объектам. Пакетный импорт не должен обходить property-scoped grants.
- Факты из паспортов остаются с provenance и статусами. Неподтверждённые характеристики нельзя превращать в подтверждённые при массовой генерации.
- Ошибка одной записи не должна останавливать весь пакет, кроме ошибок целостности/безопасности самого batch.

## 3. Целевой пользовательский процесс

1. **Создать пакет.** Импортировать CSV/XLSX-реестр объектов, архив паспортов (DOCX/PDF) и/или подготовленный XML; поддерживаемые форматы и ограничения описать в интерфейсе. Фотографии связываются с объектами по устойчивому ID/папке/manifest, а не по случайному порядку.
2. **Сопоставить поля.** Один раз сопоставить колонки/поля источника со схемой объекта и категории Avito; сохранить mapping как версионируемый шаблон.
3. **Проверить и дедуплицировать.** Проверить обязательные поля, типы, адреса/географию, цены, площадь, комнатность, права на фото, идентификаторы и возможные дубли. Не удалять записи автоматически; показать конфликт и требуемое решение.
4. **Пакетно обогатить.** Для каждой записи загрузить/связать паспорт, извлечь сведения, сохранить источник и статус подтверждения; сгенерировать title/description только из допустимых фактов. Генерация может выполняться очередью с прогрессом и возобновлением.
5. **Проверить каждое объявление.** Сформировать per-item readiness: READY / NEEDS_REVIEW / BLOCKED. Показывать конкретные причины, не только общий процент готовности.
6. **Проверить пакет.** Dry-run, сводка ошибок/предупреждений, количество READY, NEEDS_REVIEW и BLOCKED; выборочное открытие и массовое подтверждение только безопасных редакторских действий.
7. **Сформировать XML.** Сгенерировать фид по актуальной официальной схеме Autoload для конкретной категории/типа недвижимости; XML escaping, encoding, schema/version, обязательные поля, media references и ограничения проверяются до экспорта. Хранить неизменяемый snapshot фида и manifest соответствия source record → internal listing → XML item.
8. **Экспорт / будущая отправка.** На первом этапе скачать XML и отчёт. Отправка через Autoload — отдельный gated этап после авторизации и live verification.
9. **Сверить результат.** В будущем импортировать Autoload upload status/items, сопоставить принятые/отклонённые записи с внутренними ID, показать причины и разрешить исправление только затронутых записей.

## 4. Обработка 9 000 записей

Целевой сценарий: один batch/job до 9 000 объявлений, при этом обработка должна быть потоковой/порционной и возобновляемой.

Требования:
- Не загружать весь пакет и все изображения в память одновременно.
- Разбивать внутреннюю обработку на ограниченные чанки; размер чанка — конфигурация по нагрузочному тесту, а не произвольное предположение о лимите Avito.
- Идемпотентный ключ пакета и каждой записи; повторный запуск не создаёт дубликаты объектов/версий/заданий.
- Стабильный external/source ID; детерминированное сопоставление повторного импорта (create/update/no-op/conflict) с явным preview.
- Очередь с ограничением параллелизма, backpressure, retry только для безопасных временных ошибок, dead-letter/error state и возможностью продолжить пакет.
- Прогресс по статусам: received → parsed → validated → enriched → reviewed → exported → (в будущем) submitted → processed/rejected.
- Не считать отсутствие ответа успехом. Не повторять неизвестную remote mutation без reconciliation.
- Сохранять исходный файл, его hash, mapping version, время импорта, actor, ошибки и итоговые artefacts в рамках retention/security policy.
- Пакетный отчёт: всего, обработано, готово, требует проверки, заблокировано, экспортировано, отправлено/принято/отклонено (последние статусы только после интеграции).

## 5. Архитектурные компоненты

- Bulk Import API / Batch Manager — создание пакета, manifest, идемпотентность и статусы.
- Source Adapters — CSV/XLSX, ZIP/паспортные документы, существующий XML; не смешивать импорт с генератором Avito XML.
- Field Mapping & Category Schema Registry — версионируемые mappings и официальные category-specific schemas.
- Property Identity & Deduplication — устойчивые идентификаторы, конфликты и безопасный preview.
- Bulk Enrichment Worker — переиспользует существующий passport/PKP/Description Intelligence, не создаёт отдельную генеративную логику.
- Validation & Readiness Engine — повторно использует property fact statuses, title/description checks, photo technical/visual signals.
- Feed Builder — детерминированный XML exporter, schema validation, escaping, encoding, feed snapshot/hash.
- Autoload Adapter — пока disabled; после отдельного решения вызывает только подтверждённые официальные операции и читает статусы.
- Batch Monitor & Reconciliation — per-item trace, ошибки, retry, audit trail и сводка.

## 6. Этапы реализации и критерии приёмки

### B0 — Contract & category discovery
- Проверить актуальные официальные Autoload docs/OpenAPI: XML schema, категории недвижимости, обязательные/условные поля, фото/URL, лимиты файла/записей, способ передачи, auth/account binding, статусы и deprecation.
- Проверить, какие поля доступны из текущего property passport и чего не хватает.
- Результат: документированный contract matrix с источником/датой/уверенностью; никаких выдуманных тегов или лимитов.

### B1 — Bulk import and batch control (offline)
- CSV: реализован RFC-style parser, per-row diagnostics, stable source ID, duplicate conflict handling, deterministic SHA-256 row/batch fingerprints, preview actions CREATE / UPDATE_CANDIDATE / NOOP / CONFLICT and bounded chunk iterator. PR #206 exact SHA `860c93672e48108e5a0bd23404873612b191331e` passed CI #50009392642; a 9,000-row fixture verifies 36 chunks of 250. This is not yet a full load/memory benchmark.
- XLSX: implemented in stacked Draft PR #207 using ExcelJS; selects the only non-empty worksheet or requires an explicit sheet name, rejects formulas/error cells, merged cells and invalid headers, and applies row/column/cell/byte limits. Exact head `3903df94f6b68647d577d747a21a30756c86215f` passed CI run #50010859224; both required jobs succeeded.
- Passport ZIP: implemented in stacked Draft PR #207 using a root `manifest.csv` (`source_id,file_path,document_type`) and one PDF/DOCX per source ID. ZIP entries are inspected without filesystem extraction; traversal, absolute/backslash paths, symlinks/special files, encrypted entries, duplicate paths, unreferenced files, and excessive compressed/expanded sizes are rejected. Documents are streamed one at a time through the existing passport text extractor; per-file failures become NEEDS_REVIEW and extracted facts are not auto-approved. Exact-head CI passed in run #50010859224.
- B1c backend in stacked Draft PR #208: persistent owner-scoped batch, row-item and append-only event records; idempotent create keyed by employee + request key; explicit queue/pause; paginated item progress; DB-clock lease and bounded chunk claims; stale worker fencing; expired lease recovery; exact-claim completion; crash-safe resume cursor. Exact head `e3083b7fc229381fa508fb7d95bd1e14a568d486` passed CI #50013616763.
- B1d in stacked Draft PR #209 adds authenticated reviewer/admin CSV/XLSX upload, explicit stable source-ID column, file SHA-256, persisted import plan, owner-scoped batch list/detail, row-level issue display and 100-row pagination. Exact head `6235a1a2ab90df191585931cf0363434dc564e8d` passed CI #50015590386: repository-sanity, TypeScript, all tests and isolated media backup/restore. B1d is CI VERIFIED; employee walkthrough remains open.
- B1d persisted 9,000-row HTTP acceptance in Draft PR #211: authenticated upload of 9,000 unique CSV rows, durable PostgreSQL item count and first/last 100-row pagination through sequence 9,000. Exact head `5eac634c378a6d119bd66bf53bb01202a1390d9e` passed CI #50016277740.
- B1e in stacked Draft PR #212 adds a one-shot bounded offline intake worker (`npm run bulk:worker`), CSRF-protected queue/pause API and employee status controls. Invalid rows become BLOCKED; otherwise valid imported rows become NEEDS_REVIEW until field mapping, reviewed passport linkage and internal-inventory reconciliation are completed. Exact head `3f0a51e8604f5505ab7bc0adbe129bd27b31e512` passed CI #50016760406.
- B1f in stacked Draft PR #213 adds real PostgreSQL acceptance: 9,000 synthetic CSV rows through parser/planner/store, 36 bounded insert chunks (max 250), idempotent retry, 2,500-row checkpoint, active-lease exclusion, forced crash/lease-expiry recovery, attempt and audit-event assertions, terminal no-reprocessing. It uses a disposable localhost database only and drops it during cleanup. Initial head `550d0f7f29c42dbaa19be87583860f34aad072e0` failed CI #50017678724 at the 2,500-row cursor assertion: SQL computed MIN(sequence_no) across terminal rows, pinning the cursor at 1. This was a real persisted-progress defect (claim status filtering prevented duplicate work). PR #213 now fixes the query with a FILTER over PENDING/PROCESSING rows; corrected head `7b898570c6508b558034eced3dc45da5e0716071` passed exact-head CI #50018229480.

- PR #211 adds a real HTTP/PostgreSQL acceptance for the 9,000-row managed-batch target: upload 9,000 unique CSV rows, verify all persisted item records and verify first/last 100-row pagination reaches sequence 9,000. Exact head `5eac634c378a6d119bd66bf53bb01202a1390d9e` passed exact-head CI #50016277740 (repository-sanity and typecheck-and-tests). This validates application storage and pagination only, not Avito per-request limits or live publication.
- The current import preview does NOT compare against the existing property/listing inventory. CREATE/UPDATE labels are preliminary candidates only; no objects or listings are created or changed.
- B1e adds a one-shot intake-validation worker and authenticated queue/pause controls. This worker does not perform field mapping, passport-to-property linking, inventory reconciliation, content generation, or XML export; it deliberately leaves clean rows at NEEDS_REVIEW and does not mark any row READY.
- B1f verifies 9,000-row PostgreSQL persistence, bounded 250-row chunks, idempotent retry, crash/lease recovery and terminal no-reprocessing. B1 is implementation/CI-verified at these backend and intake gates; employee acceptance remains open. Do not describe the 9,000-row test as a complete publication/preparation end-to-end workflow.
- Remaining B1/B2 gaps: employee walkthrough, authoritative internal inventory source contract, versioned field-mapping templates, reviewed passport linking, inventory reconciliation, full enrichment/preparation worker and employee-ready end-to-end progress. Queue/backpressure orchestration beyond the one-shot intake worker is gated on the pg-boss comparison spike.
- Internal import limits are safety defaults only, not Avito feed or account limits.

## 5A. Mandatory open-source reuse audit (2026-12-17)

The first-pass comparative audit is recorded in [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md). It found:
- A real residential-property Avito mapper/XML endpoint in nick4man/victory. It is **pattern-only**: no verified license, the repository's own test notes report no feed-controller specs, and its controller is capped at 5,000 properties. Its category mapping is not an authoritative current Avito schema.
- Web-A1/avito has a local Excel → plan → photo → XML pipeline, but it is construction-materials-specific, has no verified license, and its README says API integration is not working. **Pattern-only**, not a replacement for our durable B1 batch lifecycle.
- pg-boss is a strong PostgreSQL/Node worker-orchestration candidate (MIT, Node >=22.12; retries, dead-letter, concurrency, backpressure). **Source-level comparison complete: defer pg-boss for current B1.** Our batch/item tables already provide durable queue state, DB-clock leases, stale-worker fencing and recovery. pg-boss would add a second job ledger and would not enable parallel chunks inside one batch. Revisit only if measured B2/B3 needs require delayed retries/DLQ, multi-queue priority, scheduled orchestration or worker-fleet management beyond the current ledger and deployment scheduler.
- fast-xml-builder is the preferred B3 serializer candidate (MIT). fast-xml-validator may help with internal business-rule validation, but its custom rules are not W3C XSD and do not prove Avito acceptance.
- Avito MCP/API projects are future adapter candidates only; they do not replace the XML feed builder and remain disconnected.

**Decision:** preserve B1; no third-party code or runtime dependency is adopted. B2's field mapping/passport linking/inventory reconciliation can proceed once the authoritative internal inventory source contract is explicit. Worker scheduling/continuous orchestration is gated on the pg-boss spike. B3 remains blocked on the current official Avito real-estate category contract. No API connection or live upload is authorized.

## 5B. B2 canonical field-mapping contract

B2 maps imported source columns into our internal canonical property model. It does **not** map directly to Avito XML tags; that is a separate B3 concern blocked on the official current category contract.

### Mapping template identity and versioning

Every saved mapping template must contain:
- immutable template ID and version;
- organization/tenant scope and employee creator/reviewer;
- declared source namespace/system key and accepted file formats;
- source header fingerprint and canonical internal schema version;
- creation time, approval state and audit event;
- per-target-field mapping rules and explicit transformations;
- optional sample/preview metadata, never the full source file unless separately required by retention policy.

Editing a template creates a new version. A batch stores the exact mapping template version and a snapshot of the applied mapping so a later template edit cannot change the meaning of an already imported batch.

### Mapping rule shape

A mapping rule identifies:
- one canonical target field;
- one or more exact source headers;
- an allowlisted transformation (or no transformation);
- optional explicit enum/value map;
- target type and validation constraints;
- whether the field is required for the selected internal workflow;
- a human-readable explanation and provenance policy.

Do not execute arbitrary JavaScript, expressions, SQL, shell commands or user-supplied code as a transformation. Initial allowlist may include trim, whitespace normalization, explicit decimal parsing, explicit date parsing with timezone, and explicit enum mapping. Composite fields (for example address from street + building + unit) require an explicit configured composition rule and retain provenance for every component.

### Canonical-field rules

- Stable source ID is mandatory and separate from address, title, phone, owner name or price.
- Property type and lifecycle status use explicit canonical enums. Unknown values remain UNKNOWN/NEEDS_REVIEW; never coerce them to AVAILABLE or a guessed type.
- Price is parsed with an explicit locale/decimal convention and stored in integer kopecks. Ambiguous separators, currency or rounding fail closed.
- Area is a positive numeric value with explicit unit conversion; unknown units are not guessed.
- Rooms, floor and total floors are typed values; studio/zero-room semantics must be explicit, not inferred from missing data.
- Address components are descriptive attributes, not identity. Address similarity may create a review candidate but cannot merge properties.
- Dates/timestamps require an explicit source timezone or offset; do not assume the server timezone.
- Missing values remain missing. Do not silently fill price, availability, area, room count, phone, images or other factual attributes with defaults.

The canonical property model currently has a limited set of fields; mapping must not fabricate fields absent from the model. Additional category-specific or agency-specific attributes require an explicit schema extension with provenance.

### Employee mapping workflow

1. Server parses the original CSV/XLSX and returns headers plus a bounded, sanitized sample (for example, first 10–25 rows) for preview.
2. Mapping UI may suggest candidate matches from exact normalized names/synonyms/fuzzy similarity. Suggestions are never approved automatically.
3. Employee selects/edits target fields and explicit transformations; required unmapped fields and ambiguous matches are visible.
4. Server validates the submitted mapping against the canonical schema and the uploaded source header fingerprint; client-side validation is advisory only.
5. Server applies the mapping to the original uploaded file, not to client-returned transformed rows. Original bytes, source SHA-256, parser version, mapping version and normalized output snapshot remain linked.
6. Each normalized field retains source file/batch ID, row/source ID, source column and mapping rule/version. Row-level errors are isolated; a malformed row does not silently disappear.
7. Re-import with the same file hash, source ID and mapping version is idempotent. A changed mapping version creates a new preview/revision, never silently mutates a previously reviewed batch.

### Readiness and inventory authority

- Mapping success means only that source values were parsed and normalized into the internal field contract.
- It does not prove that the agency owns/represents the property, that the property is available, or that the internal catalogue has been reconciled.
- Without an explicitly selected/configured authoritative inventory source (or an owner-approved controlled operator registry), rows remain NEEDS_REVIEW and portfolio completeness remains UNKNOWN.
- A mapping cannot promote a row to READY until the required passport facts are reviewed, identity is resolved, ownership/status evidence is sufficient, conflicts are resolved and the applicable publication preflight passes.
- No row creates/updates a canonical property or listing merely because the source mapping says CREATE/UPDATE_CANDIDATE.

### Mapping UI reuse decision (2026-12-17)

Decision: **PATTERN ONLY / BUILD NATIVE**. Although `manticorp/csv-mapper@1.1.6` has a verified MIT license and a useful column-mapping UX, the inspected renderer uses unsafe HTML insertion patterns and its browser-side whole-file model does not fit our server-authoritative, bounded import flow. Do not add it as a runtime dependency. Reuse only the UX concept. The existing Content Studio inline UI already renders bulk values using DOM nodes and `textContent`; extend that surface with a small mapping editor. The original file remains server-side and only a bounded, sanitized sample may reach the browser.

### B2 — Bulk preparation and review
- **B2a — canonical field-mapping engine:** Draft PR #214 adds an allowlisted server-side mapper for the current internal Property fields, explicit locale/enum/boolean/date conversions, source-header fingerprint checks, duplicate stable-ID checks and field-level provenance. Invalid rows are BLOCKED; clean mapped rows remain NEEDS_REVIEW. Exact feature head `a3195d41279f585ddb272acbdc0af1eefff002b2`; CI run #50030009425 passed on this exact SHA (repository sanity, typecheck, full tests and isolated media backup/restore). Employee acceptance remains open.
- **B2b — immutable mapping templates + native employee UI:** persist owner-scoped template versions and the exact mapping snapshot per batch; expose a small preview and explicit column/transform selection in the existing Content Studio UI. The browser submits mapping JSON only; the server reapplies it to original bytes and validates the header fingerprint. Fuzzy suggestions, if later added, remain suggestions only.
- **B2c — passport linking + inventory reconciliation:** link each source ID to reviewed passport evidence and reconcile against a selected authoritative inventory source. The inventory contract exists, but no agency source is configured; do not infer ownership or completeness.
- Reuse existing passport, PKP, title/description generation and photo checks; do not create a second generator.
- Per-item readiness is READY / NEEDS_REVIEW / BLOCKED only after the required gates are genuinely implemented. No mapped row may become READY solely because parsing/conversion succeeded.
- Acceptance: 9,000 synthetic listings pass through mapping without manually opening every row; all source facts retain provenance; no unverified fact is auto-approved; batch can pause/resume and row-level failures are isolated.

### B3 — XML feed generation and validation
- Category-specific official XML serializer, schema/contract validation, XML escaping/encoding, media refs, stable listing IDs, immutable feed snapshots.
- Приёмка: fixtures по категориям недвижимости; валидный feed export; ошибки локализованы до объявления/поля; повторная генерация из одинакового snapshot детерминирована.

### B4 — Export workflow and operator acceptance
- Интерфейс пакета: сводка, фильтры, ошибки, предпросмотр отдельных объявлений, экспорт XML и отчёта.
- Приёмка: сотрудник выполняет полный сценарий на тестовом наборе, включая large-batch fixture; не требуется открывать 9 000 карточек по одной.

### B5 — Autoload submission (separate authorization gate)
- Не начинать до отдельного явного разрешения владельца.
- Подтвердить актуальные auth/account scopes, POST /autoload/v1/upload, ограничения и read endpoints /autoload/v4/uploads*; проверить тестовый/разрешённый аккаунт и sanitized responses.
- Добавить preflight, явное подтверждение пакета, idempotency/uncertain-result handling, upload status polling, item-level reconciliation, rate limits, audit and stop switch.
- Приёмка: контролируемый тестовый пакет на авторизованном аккаунте; сверка каждого item status; никаких массовых live действий по умолчанию.

## 7. Метрики продукта

- Время подготовки 100 / 1 000 / 9 000 объявлений.
- Доля записей, прошедших импорт без ручного исправления.
- Доля READY / NEEDS_REVIEW / BLOCKED и причины блокировок.
- Доля XML items, прошедших локальную schema validation.
- Ошибки и дубликаты на 1 000 записей.
- Возобновление после сбоя без повторного создания объектов.
- После разрешённого Autoload этапа: доля принятых/отклонённых items и время обработки по данным платформы.

Не использовать количество объявлений как KPI само по себе; качество, соответствие фактам и статус платформенной обработки важнее.

## 8. Не входит в первый релиз

- Подключение CRM.
- Самостоятельный scraping Avito.
- Автоматическое изменение/снятие уже опубликованных объявлений.
- Обход модерации, дубликатов, CAPTCHA или лимитов.
- Автоматическое подтверждение спорных фактов.
- Обещание, что все 9 000 объявлений будут приняты Avito без ошибок.
- Любая отправка на реальный аккаунт до B5 authorization gate.

## 9. Известная исходная точка и B0 evidence ledger (2026-12-17)

### 9.1 Что подтверждено в текущем репозитории
- `skills/avito-api/references/VERIFIED_CONTRACTS.md` содержит OpenAPI snapshot с `POST /autoload/v1/upload` и read endpoints Autoload v4 (`/autoload/v4/uploads`, `/current`, `/current/items`, `/last_successful`, `/last_successful/items`). Snapshot датирован 2026-10-03 и не доказывает доступность операций на конкретном аккаунте.
- `src/integrations/avito/operation-registry.ts`: `autoloadUpload.executable === false`; `autoloadCurrent` — read-only.
- No category-specific XML generator is implemented. CSV import is CI verified in PR #206; XLSX and manifest-driven passport ZIP import are CI verified in PR #207; B1c persistent batch backend is CI verified in PR #208; B1d authenticated upload and employee batch monitor are CI verified in PR #209. B1e intake worker in Draft PR #212 passed exact-head CI #50016760406.
- Avito's public developer catalog links an Autoload documentation page, but the official page, category template page and XML checker were not readable by the current research client. No category-specific XML schema has therefore been accepted into implementation.

### 9.2 B0 findings from the published API catalog mirror — discovery evidence, not official certification
Source: APIs.io Avito Autoload API catalog, crawled 2026-12-17; underlying OpenAPI artifact is a third-party mirror of Avito's published API contract. Cross-reference: public Avito Autoload developer-catalog link. Treat the following as medium-confidence contract leads until checked against accessible official docs and, later, a separately authorized account.

- The catalog lists 22 Autoload operations, including:
  - `GET /autoload/v1/user-docs/tree` — category tree discovery.
  - `GET /autoload/v1/user-docs/node/{node_slug}/fields` — category field discovery.
  - `POST /autoload/v1/upload` — trigger an Autoload run.
  - `GET /autoload/v4/uploads`, `/current`, `/current/items`, `/last_successful`, `/last_successful/items` — upload history and item-level status reads.
- The mirrored documentation says the category tree is nested and field lookup is performed for terminal category nodes with a `slug`. This suggests a runtime Category Schema Registry is preferable to hard-coded category field lists; exact real-estate slugs, fields, dependencies and allowed values are still unknown.
- The mirrored description for `POST /autoload/v1/upload` says it starts processing the feed URL already configured in the Autoload profile; it is not described as accepting the 9,000-record XML body in the POST request. It also documents a one-run-per-hour trigger interval. This is a material architectural distinction: a future B5 adapter would trigger a configured hosted feed and then reconcile status; it would not POST the XML payload itself. Both details require official/account-level confirmation before B5.
- The mirrored migration note says v4 upload endpoints were introduced 2026-06-08; v2/v3 report endpoints became deprecated, older-than-7-day report history became incomplete from 2026-09-08, and the old report endpoints are scheduled for removal/410 on 2027-03-08. As of this plan date, the partial-history degradation date has passed and the removal date is upcoming. Prefer v4 for future status reconciliation; do not build new functionality on deprecated report endpoints.
- v4 semantics in the mirrored documentation: `current` is the latest upload that has processed at least one feed item and is useful for live progress; `last_successful` is the latest fully processed upload and is the stable completed result. Separate item endpoints expose items for those two states. History and item pagination/filter naming includes `perPage`, `dateFrom`, `dateTo`; old `per_page`, `date_from`, `date_to` names are mapped to these new names.
- The public catalog identifies category discovery and upload/status operations, but does not establish the user's account eligibility, OAuth scopes granted, Autoload profile state, exact rate limits for all endpoints, or whether multiple feed URLs are enabled for the user's account.

### 9.3 Not yet verified — do not encode as implementation assumptions
- Official XML format/version and exact root/item/tag names for each real-estate category.
- Real estate category slugs, required/conditional fields, dependencies, enum values and catalog references.
- XML encoding, description markup/CDATA rules, image URL/access/ordering rules, media limits and validation behavior.
- Maximum feed bytes, maximum item count, maximum number of feed URLs, fetch timeout and processing concurrency.
- Exact OAuth scopes, seller/account binding, profile setup prerequisites and account-level Autoload availability.
- Exact upload trigger request/response semantics, rate-limit headers, error codes and safe behavior after an uncertain trigger response.
- Complete v4 response schemas, pagination ceilings, retention, item status taxonomy and whether every rejected item includes a stable reason code.
- Whether the XML checker can be automated or is only an interactive manual validator.

### 9.4 B1 implementation evidence (2026-12-17)
- PR #206 (B1a) is Draft/open, based on the integration branch. Exact head `860c93672e48108e5a0bd23404873612b191331e` passed CI run [#50009392642](https://github.com/geelylearning-droid/Avito/actions/runs/50009392642); both required jobs succeeded. It implements CSV parsing and preview-only deterministic import planning, not persistence or publication.
- PR #207 (B1b) is Draft/open and stacked on PR #206's feature branch. Initial head `f9934e732c90dc00e932f6aaba58884d6a1c4e43` exposed an ExcelJS CommonJS/ESM interop issue in the test harness; the runtime import was corrected through `createRequire(import.meta.url)`. Exact current head `3903df94f6b68647d577d747a21a30756c86215f` passed CI run [#50010859224](https://github.com/geelylearning-droid/Avito/actions/runs/50010859224); both required jobs succeeded. It adds XLSX parsing, guarded ZIP inspection, manifest mapping and streamed PDF/DOCX passport text extraction.
- PR #208 (B1c) adds the persistent batch backend. Exact feature head `e3083b7fc229381fa508fb7d95bd1e14a568d486` passed CI run [#50013616763](https://github.com/geelylearning-droid/Avito/actions/runs/50013616763): repository-sanity, TypeScript, all tests and isolated media backup/restore drill succeeded. Initial head run #50012247558 had repository-sanity success and all 885 tests passing, but TypeScript failed with TS7053 on validated action indexing; this was fixed. The next run (#50012694765) passed TypeScript but exposed two focused-test issues: the idempotency lookup omitted `source_format` (fixed in code), and the test over-required `SKIP LOCKED` despite the batch row already being locked `FOR UPDATE` to serialize claims; the assertion now matches the actual lock strategy. Final chunk completion now writes an explicit BATCH_COMPLETED audit event. B1c backend is CI VERIFIED. Remaining after B1f: versioned field/category mapping, reviewed passport ZIP-to-row linking, internal inventory reconciliation, full B2 content preparation, progress refresh while processing and employee walkthrough. The 9,000-row PostgreSQL recovery acceptance is CI verified.
- PR #212 adds queue/pause controls and a one-shot worker, but it is only an intake-validation gate. It does not create property/listing records or generate titles/descriptions/photos. Rows remain NEEDS_REVIEW until field mapping, reviewed passport association and inventory reconciliation are implemented. The worker must be run as a separate process; no scheduler/service deployment is configured. No Avito/CRM calls, XML generation or live publication.
- PR #207 adds `exceljs`, `yauzl` and `@types/yauzl`; the repository currently has no committed package lockfile and CI installs with `npm install`.
- Synthetic 9,000-row CSV coverage is not a production-scale throughput or memory benchmark. XLSX/ZIP limits are internal safety defaults only.
- Neither PR connects Avito/CRM, writes to the database, publishes listings, approves extracted facts, or builds XML.

### 9.5 Consequence for architecture
- Keep B1-B4 offline-first. Do not make any Avito request or require an Avito credential to import, prepare, validate local data or export an XML candidate.
- Implement Category Schema Registry as versioned, source-attributed data. Do not seed it with guessed realty fields.
- Keep feed generation and remote trigger separate: B3 builds a deterministic file; B4 exports it; B5 (not authorized) would host/serve the feed URL, trigger the configured profile feed, and reconcile v4 status.
- The 9,000-record goal remains an internal batch-processing acceptance target only. No current evidence proves Avito's maximum feed size/item count or guarantees acceptance of 9,000 items.
- Before B3 implementation, B0 must obtain the actual official real-estate XML template/field metadata or a user-supplied official template. If that cannot be obtained without connecting an account, stop before schema-specific XML generation and implement only generic XML infrastructure with no Avito category serializer.



## 10. Связанные архитектурные ограничения

Bulk Publication — часть Publication Studio, не Listing Intelligence. Он повторно использует единый паспорт, fact provenance, Description Intelligence, media/photo pipeline и property-scoped authorization. Он не должен создавать вторую систему генерации текста или дублировать Avito analytics.

### 9.6 B2 mapping implementation progress (2026-12-17)

- **B2a — canonical field-mapping engine:** Draft PR #214. Exact-SHA CI is recorded in the execution ledger; the engine uses an allowlisted transformation union, canonical Property fields, header fingerprints, stable source ID checks, typed conversion and unverified per-field provenance.
- **B2b — immutable mapping templates/snapshots:** Draft PR #215. Owner-scoped template versions and immutable per-batch snapshots are persisted; stale header/template versions fail closed.
- **B2c — employee mapping editor:** Draft PR #216. Exact head `964d8dab265c620d1ce2aa27fcc26a43e4a894ac` passed CI run #50033783281. Reviewer/admin can map imported headers to canonical fields and attach an immutable snapshot. Imported headers are rendered as text, and server-side validation/CSRF/owner checks remain authoritative.
- **B2d — mapping application worker:** Draft PR #222. Exact head `a0de38fb6570152c7c789e7c980fdf64941e1981` passed CI run #50048326792: repository-sanity, TypeScript, all 914 tests and isolated media backup/restore. The PostgreSQL acceptance mapped 9,000 rows in 36 chunks of 250, stopped after 2,500 and resumed the remaining 6,500; it detected a cross-chunk duplicate canonical ID and blocked both rows, leaving 8,998 NEEDS_REVIEW. B2d is CI VERIFIED for this implemented scope; employee acceptance remains open.
- B2d stores canonical mapped values separately from the original imported row payload, persists field-level provenance and mapping diagnostics, and processes bounded atomic chunks with a durable cursor. Mapping resumes after a process restart and reconciles duplicate canonical source IDs across chunk boundaries.
- Successfully mapped rows remain `NEEDS_REVIEW`. The stage removes only the intake placeholder that says property mapping is missing; passport review and internal inventory reconciliation remain outstanding. No row becomes READY, no property/listing is created or updated, and no Avito/CRM call is made.
- **B2e — employee mapping progress and preview:** Draft PR #223, exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382`, CI #50050267027 in progress after correcting the isolated auth-test migration list and mapping-count assertion. Adds mapping status/counts/cursor to batch detail and displays original values separately from mapped canonical values, mapping errors and per-field provenance. The preview labels mapped values as unverified and uses text-only DOM rendering. Exact-head CI and employee acceptance remain open.
- The open-source comparison is recorded in [BULK_MAPPING_REUSE_AUDIT_2026-12-17.md](BULK_MAPPING_REUSE_AUDIT_2026-12-17.md). The decision is to reuse the existing allowlisted mapping engine and PostgreSQL batch ledger; no additional runtime dependency or second job queue is justified.
- **Next:** finish B2e exact-head CI and employee review when hardware is available. Then proceed to reviewed passport association and authoritative internal inventory reconciliation. B3 XML remains blocked on the official current Avito real-estate category schema.


## 11. Updated execution priority — vertical-slice-first (2026-12-17)

The owner-approved immediate priority is no longer another B2 infrastructure substage. Freeze B2 expansion after B2e and first prove the Publication Studio employee workflow end to end.

1. Complete one property: passport/source facts → reviewed facts → grounded title/description → readiness and visible result.
2. Extend the same flow to a 100-object synthetic batch with row-level diagnostics, retries and resumable processing.
3. Add reviewed passport-to-row association and inventory reconciliation only after an authoritative agency inventory source and stable identity contract are configured.
4. Keep B0 official Avito schema discovery bounded and parallel. B3 remains blocked until the current official residential-real-estate contract and media rules are verified.
5. After schema verification, build offline XML generation, validation and export. Live Autoload remains separately unauthorized.
6. Only after employee acceptance at the workflow level, repeat scale/recovery validation at the 9,000-object target.

The existing 9,000-row B1/B2 tests remain valid evidence for import/mapping persistence and recovery. They are not acceptance evidence for the complete listing-generation or Avito-publication workflow.
