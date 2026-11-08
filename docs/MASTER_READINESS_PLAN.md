# Master Readiness Plan — AI-авитолог

**Версия:** 1.0  
**Дата аудита:** 2026-11-08  
**Базовая ветка:** `main`  
**Базовый commit:** `50709e6fbb562368945d4f0cae2f7ba6fe51bf8c`

## 1. Продуктовое решение

Сначала строим законченную платформу AI-авитолога на стабильных внутренних контрактах. Реальные подключения Avito, CRM и финансовых систем — этап ввода готового продукта в эксплуатацию, а не способ обнаружить и дописать фундаментальные модули.

Это **не означает**, что интеграционные контракты можно не проверять до последнего этапа. Их проектируем и проверяем заранее по официальным спецификациям, доступным схемам, контрактным фикстурам и тестовым адаптерам. В финале меняются адаптеры/конфигурация источников, а не переписываются аналитика, экономика и AI.

## 2. Правила статусов

Статус относится к доказанности конкретного модуля, а не к количеству файлов.

- `NOT_BUILT` — необходимой реализации нет.
- `IN_PROGRESS` — есть отдельные компоненты, но модуль не закрывает согласованный сценарий.
- `IMPLEMENTED_UNVERIFIED` — основная реализация существует и покрыта локальными/контрактными тестами, но сквозная пригодность не доказана.
- `READY_FOR_INTEGRATION` — внутренний контракт, обработка ошибок, тестовый адаптер, наблюдаемость, безопасность и сквозные проверки готовы; остаётся подключить и принять реальный источник.
- `LIVE_VERIFIED` — конкретный реальный источник/аккаунт подключён и прошёл приёмочные проверки.
- `PRODUCTION_PROVEN` — модуль прошёл контролируемую эксплуатацию и подтверждены эксплуатационные и бизнес-критерии.

Статус никогда не повышается только из-за зелёного CI. Unit-тесты доказывают поведение на заданных входах, а не доступность реального API или правильность финансовых данных.

## 3. Принцип архитектуры

1. Домен и аналитика зависят от внутренних портов, а не от форматов конкретного поставщика.
2. Каждый источник имеет source of truth, provenance, время получения, качество и полноту.
3. Тестовые и реальные адаптеры реализуют один и тот же контракт.
4. Неизвестное значение не превращается в ноль, false или пустой факт.
5. Avito-native метрики повторно не строим без добавленной ценности: принимаем их и соединяем с агентской CRM/экономикой.
6. Контакт Avito не равен квалифицированному лиду; выручка не равна марже; когортный ROMI не равен причинному приросту.
7. AI предлагает только решения с доказательствами, уверенностью, стоимостью, риском, уровнем автономности, измерительным планом и условием остановки/отката.
8. Платные и необратимые действия остаются закрытыми до верификации конкретного аккаунта, прав, лимитов, согласований и восстановления после неопределённого результата.
9. Никакого обхода ограничений площадки, модерации, CAPTCHA или rate limits.
10. Система должна быть управляемой через операторский интерфейс, не только через скрипты и логи.

## 4. Первичная карта готовности репозитория

Это аудит структуры и существующих исходников на базовом commit, а не заявление о production-готовности. Детали статусов должны уточняться по мере сквозных проверок.

| Направление | Статус | Что уже обнаружено | Что не доказано / осталось |
|---|---|---|---|
| Доменная модель и данные объектов | IMPLEMENTED_UNVERIFIED | `src/domain/model.ts`, DATA_MODEL, PostgreSQL stores/migrations, inventory sync | Полный жизненный цикл объекта, источник инвентаря, UI и сквозная синхронизация |
| Контент и объявления | IMPLEMENTED_UNVERIFIED | Content engine/pipeline, AI copywriter, critic, validator, versioning, publication plans/preflight | Полный продуктовый workflow от карточки объекта до принятого и опубликованного объявления; реальная публикация не подтверждена |
| Фото и медиаданные | IMPLEMENTED_UNVERIFIED | Photo intelligence, media quality, cover/gallery intelligence, media stores and migrations, OpenAI vision adapter | Сквозной media workflow на реальных фото, хранение/доступность файлов, операторская проверка; API upload/reorder не подтверждён |
| Compliance | IMPLEMENTED_UNVERIFIED | Preflight, rule freshness, content/publication validation, source policy | Полный актуальный набор правил и процесс регулярной проверки; live moderation feedback |
| Avito read/analytics | IMPLEMENTED_UNVERIFIED | OAuth/client/read-only API, Stats sync, operation registry, Postgres stores, health/coverage | Доступ и scopes конкретного аккаунта, актуальность контрактов, полнота и сверка статистики/расходов |
| Avito mutations/publication/promotion | IN_PROGRESS | Execution guardrails, audited executor, CPX preflight/reconciliation, operation registry | Реальные account entitlements, операции публикации/редактирования/медиа, идемпотентность и безопасный пилот; часть операций явно не executable |
| CRM | IN_PROGRESS | Нормализованный batch importer, event idempotency, lead/deal attribution, completeness watermarks | Конкретный CRM-адаптер/экспорт, проверка стабильных ID и event history, полнота событий, связь контакта со сделкой на реальных данных |
| Финансы | IN_PROGRESS | Financial outcome model, integer kopecks, margin attribution, financial watermark, economic snapshots | Реальный бухгалтерский/CRM источник, правила маржи агентства, сверка комиссий/партнёрских долей/возвратов/переменных затрат |
| Аналитика и экономика | IMPLEMENTED_UNVERIFIED | Funnel, cohorts, anomalies, bottlenecks, reconciliation, unit economics, ROMI/economic snapshot | Сквозная трассировка реального портфеля и репрезентативность экономических оценок |
| Conversion/SEO intelligence | IMPLEMENTED_UNVERIFIED | Listing conversion features/snapshots, text/media/response-time features, observational hypotheses | Достаточная выборка, qualified lead/deal outcomes и controlled experiments; SEO ranking claims запрещены без прямых доказательств |
| Decision/budget engine | IMPLEMENTED_UNVERIFIED | Decision engine, budget optimizer, portfolio optimizer, dose-response gates, shadow recommendations | Живые данные, portfolio counterfactual, calibration and proven incremental margin |
| Learning/experiments | IMPLEMENTED_UNVERIFIED | Experiment planning/evaluation, learning cycles, causal gates, pattern knowledge | Репрезентативные эксперименты на реальном ассортименте, корректный holdout и переносимость результатов |
| Execution safety | IMPLEMENTED_UNVERIFIED | Approval plans, reservations, audit, uncertain-outcome reconciliation, recovery claims | Полный end-to-end acceptance, operational kill switch, реальный rollback/reconcile evidence |
| Daily agent/orchestration | IMPLEMENTED_UNVERIFIED | Daily cycle/provider stack, reports, history, readiness scripts | Надёжное расписание, production observability, retry/dead-letter/alerting, сквозной операторский цикл |
| Operator dashboard/workbench | NOT_BUILT | Отдельные report/work-queue/action-card domain outputs | UI отсутствует в текущем дереве репозитория; нужен полноценный интерфейс экономики, качества данных, рекомендаций, approvals, истории и настроек |
| CRM/finance source adapters | NOT_BUILT | Adapter-neutral contracts and import boundary | Не найдено подтверждённых адаптеров конкретных CRM/accounting products; продукт пользователя пока не определён |
| Production deployment/operations | IN_PROGRESS | Node/TS, Postgres migrations, CI, env example, scripts | Deployment target, secrets management, backup/restore, monitoring, alerting, SLO, operator access, incident runbooks |

### Что следует из инвентаризации

- Backend foundation уже существенная; не переписывать его с нуля.
- Не объявлять систему готовой только потому, что отдельные алгоритмы реализованы.
- Самый большой продуктовый разрыв — operator workbench и доказанный end-to-end workflow.
- Реальные CRM и финансовые адаптеры нельзя корректно выбрать, пока не установлены используемые агентством системы и доступные ими API/export contracts. Пока строим provider-neutral ports и проверяемые тестовые адаптеры.
- Avito capability matrix/operation registry — база для будущего подключения, но статусы документации не означают account verification.
- Финансовая модель должна быть согласована с фактической методикой агентства до активации бюджетных решений.

## 5. Целевая архитектура до подключения реальных источников

```text
                    OPERATOR WORKBENCH
       Portfolio / Listings / Economics / Approvals
                         |
                   Agent API / BFF
                         |
              APPLICATION / DOMAIN CORE
  Property | Listing | Content | Media | Compliance
  Analytics | CRM funnel | Finance | Decisions | Learning
  Work queue | Approvals | Audit | Reports
                         |
                 INTERNAL PORTS
    InventoryPort | AvitoPort | CrmPort | FinancePort
    MediaStoragePort | AIModelPort | NotificationPort
                         |
             ADAPTERS (replaceable providers)
    Fixture adapters | Import adapters | Live adapters
                         |
     Avito API | Agency CRM | Accounting | File storage
```

Внутренние порты должны быть описаны до выбора конкретного поставщика. Fixture adapter обязан имитировать реалистичные задержки, пропуски, дубли, изменения состояния, ошибки, rate limits и неоднозначные результаты мутаций.

## 6. Порядок подготовки платформы

### Gate A — Product & contract freeze
- Зафиксировать canonical entities, ID mapping и source of truth.
- Зафиксировать порты Avito/CRM/Finance/Inventory/Media/AI/Notifications.
- Описать versioning, provenance, freshness, completeness, error taxonomy и idempotency.
- Утвердить экономическое определение маржи и ROMI.
- Развести факт, оценку, гипотезу и причинное доказательство.

**Выход:** стабильные versioned contracts и ADR; конкретные поставщики не зашиваются в domain.

### Gate B — Complete internal product workflows
- Property inventory → listing draft → content/media → compliance → ready-for-publication.
- Listing/Avito metrics → CRM contact → qualification → viewing → deal → financial outcome.
- Evidence → diagnosis → recommendation → approval → simulated execution → reconciliation → outcome.
- Daily agent → portfolio brief → alert/work queue → operator disposition.

**Выход:** все ключевые сценарии выполняются на тестовых источниках без ручной подмены данных и обходных скриптов.

### Gate C — Operator workbench
Минимальные разделы:
1. Портфель: активные объекты/объявления, состояние источников и общая экономика.
2. Объявления: карточка объекта, контент, фото, статусы, версии и история.
3. Воронка: контакты, квалификация, скорость ответа, показы, сделки — с явной полнотой данных.
4. Экономика: расходы, комиссия/выручка, маржа, ROMI, attributable vs incremental.
5. Opportunities: приоритетные проблемы/возможности, доказательства, эффект, уверенность.
6. Approval queue: план действия, стоимость, риск, лимиты, подтверждение/отклонение.
7. Activity & audit: что агент наблюдал, решил, запросил, выполнил и чем закончилось.
8. Settings & sources: конфигурация источников, health, coverage, freshness, permissions.

**Выход:** оператор может понять состояние бизнеса, проверить основания рекомендации и безопасно управлять агентом без доступа к консоли.

### Gate D — Economic and data acceptance
- Синтетические сценарии и обезличенные реалистичные fixture datasets.
- Прямые тесты идентичности Avito listing ↔ internal listing/property ↔ CRM CONTACT ↔ deal ↔ financial outcome.
- Проверка дублей, поздних событий, отрицательной/нулевой маржи, отмен, возвратов, частичных импортов, stale/missing watermarks.
- Портфельный отчёт с трассировкой расходов до маржи и отдельным списком unresolved rows.
- Не называть cohort-associated ROMI причинным incremental lift.
- Проверить сценарии отсутствующих данных: система блокирует финансовое решение, а не подставляет нули.

**Выход:** воспроизводимый сквозной отчёт, известная полнота/неопределённость и нулевое число скрытых несопоставленных записей.

### Gate E — Operational and safety acceptance
- Idempotency/replay, concurrency, retries, backoff, rate-limit handling.
- Unknown mutation outcome → reconcile before retry.
- Approval, budget reservations, per-action/daily/account/portfolio caps.
- Kill switch, rollback/compensation where supported, audit log.
- Secrets redaction, PII minimization, role-based operator access.
- Backups/restore, migration safety, monitoring, alerts, incident runbooks.
- Shadow mode never mutates production account.

**Выход:** production-grade internal platform with all write capabilities disabled by default.

### Gate F — READY_FOR_INTEGRATION
Платформа получает этот статус, только если:
- все критические workflows работают на contract-compatible adapters;
- операторский интерфейс покрывает основные ежедневные сценарии;
- canonical contracts versioned and tested;
- data lineage and economic reconciliation are demonstrated end-to-end;
- operational/safety acceptance passed;
- provider substitution does not require changes in domain/application logic;
- unresolved assumptions and live acceptance tests are explicitly listed.

## 7. Финальный этап подключения реальных источников

### Avito
1. Проверить текущую официальную документацию и operation registry.
2. Проверить аккаунт, права, OAuth scopes, доступные продукты и rate limits.
3. Подключить только read-only.
4. Сверить listing coverage, metrics, spend units, periods, freshness and gaps.
5. Сохранить обезличенные contract fixtures и результаты приёмки.
6. После read-only acceptance отдельно принимать каждую mutation capability.
7. Любые paid/publication/message mutations включать только через approval and safety gates.

### CRM
1. Подтвердить используемую CRM и способ API/export.
2. Проверить стабильность source IDs, event history, person pseudonyms, listing identity.
3. Проверить, что исходный CONTACT не теряется при смене стадии.
4. Подтвердить семантику completeness watermarks.
5. Сверить квалификацию, показы, сделки, задержки конверсии и статусы отмен.
6. Не включать FULL_ROMI при неразрешённых attribution gaps.

### Финансы
1. Подтвердить authoritative source и правила признания выручки/маржи.
2. Сверить комиссию агентства, доли партнёров/агентов, расходы, возвраты, отмены и переменные затраты.
3. Сверить выборку сделок с ответственным финансовым владельцем.
4. Подтвердить нулевые и отрицательные финансовые исходы.
5. Только после сверки активировать финансовые decision gates.

### Приёмка
Реальный источник получает `LIVE_VERIFIED` только после успешных account-level tests и reconciliation. Платформа становится production-proven не от подключения токена, а после контролируемого периода работы, сверки результатов и проверки safety/operational SLO.

## 8. Запреты до завершения соответствующих gates

- Не включать реальные paid mutations, публикацию, массовые изменения, сообщения или L3 autonomy.
- Не использовать fixtures как доказательство live integration.
- Не подменять CRM контакты квалифицированными лидами.
- Не выводить маржу из выручки без утверждённой методики.
- Не считать пропуски нулём.
- Не утверждать, что текст/ключевые слова улучшают Avito ranking без поисковых данных или эксперимента.
- Не строить дублирующую Avito-native аналитику.
- Не добавлять сложность экспериментам до доказанной data-to-margin цепочки.
- Не менять или удалять работающие компоненты без установленной причины и проверки зависимостей.

## 9. Ближайший план разработки

1. **Contract map:** описать текущие domain entities, порты и границы провайдеров; найти реальные места прямой зависимости от Avito/CRM formats.
2. **End-to-end workflow audit:** построить трассировку существующих use cases и выявить разрывы, а не создавать новые алгоритмы.
3. **Fixture adapters:** реализовать только недостающие provider-neutral test adapters и scenario datasets.
4. **Vertical slice:** завершить один сквозной сценарий от объекта до экономического результата и решения.
5. **Operator workbench:** спроектировать и реализовать UI поверх уже имеющихся application/report models.
6. **Operational acceptance:** закрыть надежность, безопасность, наблюдаемость и recovery.
7. **Integration readiness review:** обновить статусы по evidence; только после этого планировать реальные подключения.

Каждая задача должна закрывать конкретный критерий из этого плана. Задачи без проверяемого вклада в готовность не брать в работу.

## 10. Известные внешние решения, которые пока нельзя выдумывать

- Название и API/экспорт CRM агентства.
- Источник бухгалтерских/финансовых данных и владелец методики маржи.
- Источник актуального портфеля объектов и права на контент/фотографии.
- Хранилище медиа и политика хранения/удаления.
- Целевое production hosting/deployment и доступ операторов.
- Конкретные account entitlements Avito.

Эти вопросы не блокируют подготовку provider-neutral платформы, но должны быть разрешены до соответствующих live integration gates.

## 11. Документы, которые подчиняются этому плану

- `docs/MASTER_PROMPT.md` — роль, цель и продуктовые принципы.
- `docs/ARCHITECTURE.md` — архитектура и границы слоёв.
- `docs/DATA_MODEL.md` — канонические данные.
- `docs/AVITO_CAPABILITY_MATRIX.md` и `knowledge/avito/OPERATION_REGISTRY.md` — возможности Avito и доказательства.
- `docs/CRM_IMPORT_CONTRACT.md` — контракт CRM ingestion.
- `docs/ROADMAP.md` — последовательность delivery.
- Этот документ — единая карта готовности и критерии перехода между этапами.

При расхождении roadmap и этого readiness plan приоритет у более строгого gate; расхождение устраняется явным изменением документа, а не неформальным предположением.
