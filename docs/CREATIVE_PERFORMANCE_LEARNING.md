# Creative Performance Learning — система обучения на результатах объявлений

## Назначение

Единый контур измерения и улучшения всех компонентов объявления о недвижимости. Он отвечает не на вопрос «какой текст модели нравится больше», а на вопрос «какое изменение при сопоставимых условиях улучшило конкретный бизнес-результат и насколько надёжны доказательства».

Контур охватывает:
- структурированные поля карточки и заголовок;
- первую строку и полное описание;
- JTBD / buyer scenario и аргументацию под него;
- обложку, состав и порядок фотографий, планировки, видео и визуализации;
- CTA;
- лид-магнит и фактическое исполнение обещания;
- скорость первого ответа менеджера;
- квалификацию лида, просмотр, бронь/сделку и вклад в маржу.

Это системный контур обучения поверх существующих Content Engine, Description Intelligence, Photo Intelligence, Listing Conversion Intelligence и Experiment/Learning. Он не создаёт параллельные оценочные шкалы, не заменяет Avito Stats или CRM и не дублирует существующий title experiment registry.

## Граница ответственности: система, а не менеджер

- Система формирует гипотезы и варианты заголовков, описаний, CTA и лид-магнитов; организует допустимые эксперименты; собирает и проверяет данные; оценивает результат; сохраняет только подтверждённые, ограниченные по области применения выводы.
- Менеджер не настраивает A/B-тесты, не назначает контроль/вариант, не вводит метрики вручную, не интерпретирует статистику и не выбирает маркетингового победителя. Соответствующие ручные панели в основном интерфейсе Content Studio не показываются; существующие API и хранилища остаются внутренними строительными блоками для будущей системной оркестрации.
- В обычном рабочем процессе менеджер получает один рекомендуемый черновик и короткое объяснение его статуса. Он проверяет факты объекта и выполняет необходимое решение по публикации конкретной версии.
- Пока нет достоверных данных о фактической доставке варианта и результатах, система не объявляет победителя. Редакционная оценка, синтетический тест и наблюдаемая корреляция не равны доказанной конверсии.
- Фактическое размещение/изменение объявления остаётся под действующим разрешением и ручным контролем. Автоматическое управление объявлениями этим принципом не разрешается.

## Целевая функция и дерево метрик

Оптимизировать не один CTR, а последовательность с отдельными знаменателями:

1. Показы → просмотры: CTR = views / impressions.
2. Просмотры → контакты: contacts / views.
3. Контакты → квалифицированные лиды: qualified contacts / contacts (только при подтверждённой CRM-классификации).
4. Квалифицированные лиды → просмотры/встречи → сделки.
5. Стоимость квалифицированного лида и сделки.
6. Зрелый вклад в маржу / incremental contribution margin, если источник и атрибуция позволяют.

CTR — верхнеуровневая метрика привлечения внимания, не победа сама по себе. Вариант с большим количеством кликов, но худшей долей квалифицированных обращений или экономикой не объявляется универсальным победителем.

Для каждого отчёта указывать:
- основную метрику эксперимента;
- защитные метрики (guardrails);
- точные окна и знаменатели;
- размер выборки и независимую экспериментальную единицу;
- полноту Avito/CRM данных;
- зрелость когорты;
- неопределённость, доверительный интервал/статистический тест, ограничения и возможные смешивающие факторы.

Отсутствующее значение — UNKNOWN, не ноль. Не выводить CPQL/ROMI, если связь контакта с объявлением, полнота CRM или финансовая зрелость не подтверждены.

## Единица анализа и неизменяемая история

Ключевые сущности:
- Listing — конкретное объявление и его идентичность.
- ListingSnapshot — состояние объекта, цены, наличия, продвижения и карточки на момент наблюдения.
- ContentVersion — неизменяемая версия текста и структурированных атрибутов.
- CreativeComponentSnapshot — версия отдельного компонента: title/structured fields, description opening/body, cover, gallery order, CTA, lead magnet, JTBD framing.
- MediaAssetVersion — точный файл/asset ID, права, scope объекта, тип материала, позиция в галерее.
- BuyerScenarioHypothesis — гипотеза о задаче покупателя, контексте, критериях выбора и сомнениях, с указанием источника (Buyer Brief / интервью / CRM-классификация / сегментная гипотеза).
- ExperimentPlan / Assignment / ActivationSnapshot / MetricWindow / Outcome — план, назначение, подтверждение реально активной версии, окно метрик и результат.
- LearningRecord — наблюдение, гипотеза, экспериментальное доказательство, решение и область применимости.

Версии, назначения и события эксперимента append-only. Изменение текста после активации не должно переписывать историю того, что реально показывалось. Для каждой метрики окно должно целиком относиться к одной подтверждённой активной версии; окна через границу версии исключаются.

## Таксономия тестируемых компонентов

| Компонент | Что тестируем | Что фиксируем неизменным |
|---|---|---|
| Заголовок / поля | только доступный для редактирования title либо конкретный набор структурированных атрибутов | описание, фото, цена, продвижение, окно |
| Первый экран | первая строка/хук, не весь текст сразу | остальное описание, заголовок, галерея, цена |
| Описание | структура, порядок аргументов, формулировка одного смыслового блока | title, фото, цена, CTA если не является тестируемым фактором |
| JTBD framing | формулировка задачи/сценария и соответствие фактов этой задаче | фактические данные лота, остальные компоненты |
| Обложка | один конкретный cover asset | порядок остальных фото, текст, цена, продвижение |
| Галерея | один заранее определённый порядок/состав галереи | cover или включить cover в тестируемую галерею как часть одного фактора |
| CTA | одно действие/формулировка/канал при одинаковом deliverable | сам материал, его готовность и SLA |
| Лид-магнит | тип или конкретный результат при одинаковых условиях доступности и исполнения | CTA placement, менеджерский SLA, прочие компоненты |
| Ответ менеджера | шаблон первого ответа и исполнение обещания | креатив объявления и правила обработки лидов |
| Комплексный пакет | заранее определённый creative bundle | допускается только как отдельный bundle-тест; нельзя приписывать эффект одному компоненту |

В одном эксперименте меняется одна переменная. Если меняется пакет одновременно (например, фото + заголовок + текст), вывод относится только ко всему пакету и не объясняет вклад каждого элемента.

JTBD как реальная мотивация покупателя не является непосредственно наблюдаемой метрикой. Экспериментируется сообщение/позиционирование, соответствующее гипотезе JTBD; нельзя заявлять, что система «доказала мотив» человека только по клику.

## Дизайн экспериментов

### Рандомизированный эксперимент

Предпочтителен, когда платформа и операционная схема позволяют достоверно распределить экспозицию. Для каждого варианта должны быть проверяемые assignment и delivery/exposure evidence.

### Сопоставленный эксперимент на уровне объявлений

Если платформа не поддерживает visitor-level split, допустим операторский matched-pair дизайн на независимых объявлениях, как в существующем title experiment workflow. Объявления сопоставляются по рынку, типу, комнатности, площади, цене за м², ЖК/локации, стадии/состоянию, возрасту объявления и продвижению, где данные доступны. Внутри пары назначение CONTROL/VARIANT определяется воспроизводимым seed.

Это не visitor-level A/B: единица назначения — объявление. Остаточные различия объектов и выдачи сохраняются как ограничения. Нельзя описывать такой дизайн как рандомизированный пользовательский split.

### Квазиэксперимент / наблюдение

Если рандомизация невозможна, можно анализировать до/после и сопоставленные когорты, но результат маркируется OBSERVATIONAL или QUASI_EXPERIMENT. Не называть корреляцию причинным uplift. Учитывать цену, наличие, продвижение, сезонность, спрос, позицию, возраст объявления, географию, скорость ответа и изменения в карточке.

### Протокол до запуска

До активации фиксировать:
- одну проверяемую гипотезу и её механизм;
- целевой сегмент / JTBD и область применимости;
- CONTROL и VARIANT, точный diff;
- экспериментальную единицу и способ назначения;
- primary metric и guardrails;
- период, минимально значимый эффект и расчёт выборки/power;
- правила остановки, поправку на множественные сравнения и запрет бесконтрольного peeking;
- все факторы, которые обязаны оставаться неизменными;
- системного владельца процесса и отдельное разрешение на фактическую активацию изменения, если оно требуется действующими правилами публикации. Менеджер не является оператором эксперимента.

Существующие пороги title-only эксперимента (10 matched pairs, 10 объявлений и 1,000 показов на arm, окно не короче 7 дней) — screening gates конкретной первой реализации, а не универсальная гарантия статистической мощности. Перед масштабированием нужен power calculation под базовую частоту и минимально значимый эффект.

Если данных недостаточно, результат — INSUFFICIENT_DATA / INCONCLUSIVE, а не «победитель».

## JTBD и обратная связь от покупателей

Buyer Brief — приоритетный источник конкретного сценария. Если его нет, система может предложить сегментную гипотезу, но обязана пометить её как гипотезу.

Для каждой JTBD-гипотезы фиксировать:
- контекст/ситуацию;
- функциональную задачу;
- эмоциональные и социальные аспекты только если они подтверждены интервью/данными, а не стереотипами;
- критерии выбора и trade-offs;
- тревоги/возражения;
- требуемые факты;
- доказанные факты и отсутствующие данные;
- язык/цитаты покупателя с источником и разрешённым использованием;
- сегмент, тип объекта, рынок, дату и уверенность.

Источники обратной связи: CRM-классификация лидов, причины отказа, вопросы в чате/звонках, результаты просмотров, интервью менеджеров и покупателей, причины сделки/потери. Отделять дословную обратную связь от интерпретации AI. Не использовать чувствительные признаки и демографические стереотипы.

Система должна показывать, какие buyer questions покрыты подтверждёнными фактами, какие остались открытыми и какие аргументы реально вошли в объявление. Coverage — диагностическая метрика, не доказательство конверсии.

## Фото и визуальные материалы

Для каждого asset сохранять идентификатор и версию, LOT/BUILDING/COMPLEX scope, тип (реальное фото / план / рендер / видео), позицию, права, дату и доказательную применимость. Сравнение cover/gallery проводится только на материалах с подтверждёнными правами и правильной привязкой к объекту. Нельзя тестировать визуализацию другого корпуса как доказательство целевого лота.

Алгоритмический score обложки — кандидат для проверки, не доказательство роста CTR. Фактический результат оценивается на сопоставимых показах и с guardrails по качеству контактов.

## Рекомендации и feedback loop

После каждого цикла система обновляет внутреннюю базу знаний и формирует рекомендуемый вариант для обычного рабочего процесса. Детальный отчёт KEEP / CHANGE / REMOVE / ADD / TEST NEXT / DO NOT CONCLUDE — внутренняя диагностика системы, а не обязательная панель менеджера. Менеджеру показываются только рекомендуемый черновик, понятный статус доказательств и конкретное действие, если оно действительно требуется.

Для каждого вывода показывать evidence level: DATA_QUALITY_CHECKED, OBSERVATION, MATCHED_ASSOCIATION, EXPERIMENTAL_RESULT, CAUSAL_EVIDENCE, VALIDATED_KNOWLEDGE. Результат ограничен протестированным рынком/сегментом/типом объекта/каналом/периодом; не переносить автоматически на весь портфель.

Рекомендации не должны автоматически менять активное объявление. Любая активация/публикация остаётся за оператором и существующим approval/execution guardrail. Это ограничение не означает, что менеджер должен выбирать экспериментального победителя: он подтверждает объект и разрешает конкретное изменение, а выбор доказавшего эффективность варианта делает система.

## Связь с существующими модулями

Переиспользовать, не дублировать:
- docs/RESEARCH_REAL_ESTATE_TITLES.md — исследование заголовков и структурированных полей.
- skills/avito-real-estate-copywriting/references/HEADLINE_WRITING_STANDARD.md — редакторский стандарт заголовка после проверки реального title-field behavior.
- skills/avito-real-estate-copywriting/references/BUYER_JTBD_REFERENCE.md — ситуация/job, Push/Pull/Anxiety/Habit и проверка гипотез покупателя.
- docs/TITLE_EXPERIMENTS.md — действующий title-only experiment protocol, API и операторский процесс.
- docs/DESCRIPTION_INTELLIGENCE.md; `src/application/experiments/description-experiment.ts`; `description-experiment-evaluation.ts`; `PostgresDescriptionExperimentStore`; migrations 0052–0053 — отдельный matched-pair description workflow с activation snapshot, confounder journal, offline `OBSERVATION_ONLY` evaluation and append-only metric snapshot history. Its metric source labels are not authenticated; CSV byte verification does not authenticate Avito or parse row values.
- `src/application/media/cover-experiment.ts`, `gallery-experiments.ts`, `cover-experiment-proposal.ts` — pure cover/gallery proposal and single-variable validation; no equivalent persistent media experiment lifecycle/evaluator found.
- `src/application/experiments/experiment-planner.ts`, `controlled-evidence.ts`, `experiment-evaluator.ts`, `learning-cycle.ts` — generic decision/funnel experiment and evidence accumulation. Controlled evidence currently hardcodes `deliveryVerified: false`, so controlled causal eligibility is not available without an authoritative delivery source.
- docs/LISTING_CONVERSION_INTELLIGENCE.md и src/application/content/listing-conversion-intelligence.ts — observational signals, matched comparisons и строгая маркировка причинности.
- src/application/content/cover-intelligence.ts и Photo Intelligence — диагностика cover; рекомендации требуют отдельной экспериментальной проверки.
- src/application/content/description-intelligence.ts — существующая семимерная редакторская диагностика; не создавать вторую шкалу.
- docs/QUERY_CONTENT_VERSION_LEARNING.md — query-to-live-content observational learning; не выдавать его за A/B.
- существующие experiment registry, immutable activation snapshots, event history, financial evidence gates и CRM/Avito Stats ingestion.

## Этапы реализации

1. **Architecture & prior-art audit: COMPLETE for supplied headline/JTBD sources and current experiment modules.** The source files and existing title, description, media, generic learning and observational mechanisms have been inventoried. See `docs/audits/HEADLINE_AND_JTBD_RESEARCH_AUDIT.md` and `docs/audits/CREATIVE_EXPERIMENTS_PRIOR_ART_AUDIT.md`. Remaining work is live verification of platform title-field behavior and validation of buyer-scenario hypotheses against interviews/CRM. Do not rewrite existing mechanisms.
2. **Unified experiment contract:** обобщить доменную схему эксперимента на componentKey, variant payload/diff, scope, assignment unit, immutable activation, delivery evidence, primary metric, guardrails и outcome completeness. Сохранить обратную совместимость title-only API.
3. **Content/media snapshots:** reuse `ContentVersion` and `GalleryVersion`; add only the missing immutable component references/diffs for structured title fields, JTBD framing, CTA and lead-magnet deliverables. Do not create a parallel media asset registry.
4. **Operator learning panel:** единый список гипотез/экспериментов, readiness, assignments, результаты, sample/power, качество данных, ограничения и следующий рекомендуемый тест.
5. **Feedback ingestion:** безопасно соединить Avito Stats, CRM outcomes, менеджерскую классификацию, причины отказа и SLA; обеспечить точную атрибуцию к активной версии.
6. **Controlled pilot:** начать с одного компонента на ограниченной группе объявлений; сначала title-only (существующий механизм), затем cover или CTA, только после проверки реальной доставки и метрик.
7. **Validated knowledge:** накопить повторяемые эффекты и задокументировать область применимости. Автоматическое изменение контента не включать без отдельного разрешения и safety gates.

## Текущие ограничения

- Наличие кода/эндпоинта не означает, что Avito account подключён, данные реально поступают или эксперимент был запущен.
- Текущий title experiment — операторский matched-listing workflow, а не нативный user-level split test.
- Вариант должен быть подтверждён как фактически активный; генерация или сохранение черновика не доказывают показ.
- CRM/financial outcome linkage и полнота данных остаются обязательными gates для квалифицированной и экономической конверсии.
- Ни один из текущих исследовательских документов не доказывает универсальную лучшую формулу заголовка, описания, фотографии, CTA или JTBD.
- Source research on headlines/JTBD is now integrated as subordinate references; this does not mean the market hypotheses are validated or that a live multi-component experiment system exists.


## First common read-model slice

The first read-only aggregation slice is implemented in `src/application/experiments/creative-experiment-read-model.ts` for the existing TITLE and DESCRIPTION stores. It normalizes component, lifecycle, matched-listing design, assignment/version references, metric denominator and evidence status without erasing source-specific limitations. Title results remain matched-listing comparisons (never causal); description results remain `OBSERVATION_ONLY`, and metrics are withheld if evaluation-history integrity is not verified.

Content Studio now exposes `GET /api/creative-experiments`, which reads the existing stores and returns a unified summary; it does not create or mutate experiments. The adapter tests passed CI run `50374831435` (repository sanity, typecheck and tests). API integration commit `217e8d95b0866aa1f4ed092ab944fcc9372ef300` passed CI run `50375000728` (repository sanity, typecheck and tests). Live database/API verification remains open.

This is not yet a unified operator panel. Generic decision-learning and media-proposal adapters, panel UI, authorized source integration and live database migration verification remain open. No new experiment store or database migration was introduced.


## Runtime bridge to copy generation

The daily agent persists version-aligned listing conversion observations in `listing_conversion_feature_snapshots`. The passport-backed copywriter now reads those existing observations and passes a bounded context only when there is a sufficiently supported, exact segment match (property type, room count, area band and residential complex). It reuses the existing matched-strata analysis and its conservative gate: at least 30 independent listings, at least 10 per arm, and at least three matched price cohorts.

These signals are labelled `OBSERVATIONAL_HYPOTHESIS`, never causal or validated knowledge. They can act only as a weak internal editorial tie-breaker; they cannot substantiate property claims, create public performance promises, override the Buyer Brief or trigger automatic publication. Unknown property type or insufficient/mismatched history means no performance context is supplied. The manager does not configure or interpret this process.


### Mandatory property comparability controls for observational conversion analysis

Do not attribute raw conversion differences to creative. Before any copy feature is considered associated with better conversion, match on property type, exact residential complex, room count, 10 m² area band, total price band (±15% from the base-segment median), and price-per-square-metre band (±15%). Require complete values for all dimensions; otherwise show the observation as unmatched and withhold the adjusted estimate. This prevents a popular complex, cheaper total price, different room mix, area or price/m² from masquerading as a copywriting effect. Remaining market and operational confounders still mean association, not causation.
