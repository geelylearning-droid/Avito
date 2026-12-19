# Open-source intelligence audit — AI COPYWRITER

**Дата аудита:** 2026-12-19  
**Репозиторий проекта:** `geelylearning-droid/Avito`  
**Назначение:** определить, какие открытые механизмы помогут улучшить единый AI COPYWRITER, не создавая параллельный генератор, оценщик или хранилище.

## Executive summary

Пять репозиториев изучены на уровне README, лицензий, выбранных исходных файлов, skill-инструкций и структуры тестов. Результат — не готовый продукт, который стоит перенести целиком, а набор отдельных полезных подходов.

**Решение:** использовать open source как источник проверяемых паттернов и выборочных адаптаций. Не подключать новые runtime-зависимости и не создавать новую архитектуру.

Наиболее ценные выводы:

1. **PromoAgent:** сильный процесс staged generation — research → editable strategy/blueprint → produce; критика должна направлять исправление в конкретную стадию.
2. **dahliasan/marketing-skills:** исследование языка покупателя до написания текста; сохранять verbatim-фразы, источник, контекст и возражения. Методологию можно адаптировать, но репозиторий не содержит LICENSE — копирование его кода/текстов не разрешать.
3. **CopySkills:** конкретная редакторская критика с цитатой проблемного места и точным исправлением; небольшой словарь нежелательных шаблонов. Не переносить универсальный «AI detector» и чрезмерно жёсткие языковые эвристики.
4. **ai-marketing-skills:** обратная связь от критики к исходному skill и журнал итераций. Их autoresearch-панель прямо основана на симулированных экспертных оценках и не заменяет реальные A/B результаты.
5. **GEPA:** богатая диагностика ошибок и оптимизация инструкций через evaluator-feedback. Это перспективный будущий исследовательский инструмент, но не текущая production-зависимость.

**Главное:** у нашего проекта уже есть более специализированные для недвижимости механизмы: Property Passport и provenance, Buyer Brief, Strategy/Copywriter pipeline, Description Intelligence, new-build acceptance gate, экспериментальный реестр и performance learning. Большинство найденных функций уже частично закрыты. Нужны точечные улучшения, а не новый «агент из пяти агентов».

## Метод и границы аудита

Проверялись публичные репозитории и конкретные файлы в их default branch на дату аудита. Изучались:
- README, лицензия и структура репозитория;
- реализация pipeline / evaluator / anti-slop там, где она есть;
- skill-инструкции и референсы;
- наличие тестов для ключевых механизмов;
- соответствие нашим контрактам данных, фактической дисциплине и текущей архитектуре.

Это code/design review, а не полный security audit, юридическое заключение, benchmark производительности или проверка live-моделей. Звёзды GitHub и рекламные заявления авторов не использовались как доказательство качества.

## Сводная матрица

| Репозиторий | Сильная сторона | Что применить | Что не переносить |
|---|---|---|---|
| [DeLunnLi/PromoAgent](https://github.com/DeLunnLi/PromoAgent) | Разделённый pipeline, editable blueprint, targeted critic/backflow | Явный промежуточный strategy brief; маршрутизация замечания к правильной стадии | Python pipeline целиком, его source scraper, автоматическую публикацию |
| [dahliasan/marketing-skills](https://github.com/dahliasan/marketing-skills) | VoC, verbatim language, JTBD interview, awareness | Evidence-backed buyer language library после появления реальных материалов | Копирование файлов/кода без лицензии; частотность как доказательство эффективности |
| [srstomp/copyskills](https://github.com/srstomp/copyskills) | Конкретная редакторская критика, anti-slop lint | Точные локальные исправления и небольшой русскоязычный style lint | Универсальный AI-detector, безусловный запрет пунктуации/риторических приёмов |
| [ericosiu/ai-marketing-skills](https://github.com/ericosiu/ai-marketing-skills) | Многоразовые skills, экспертная обратная связь, improvement loop | Feedback-to-source, журнал изменений и гипотез | Симулированные экспертные средние как acceptance gate или A/B победитель |
| [gepa-ai/gepa](https://github.com/gepa-ai/gepa) | Reflective optimization, evaluator feedback, Pareto search | Принципы evaluator, диагностика по ошибкам, held-out evaluation | Подключение GEPA/Python и платного LLM-цикла сейчас; оптимизация hard gates |

---

## 1. PromoAgent — staged generation и targeted feedback

**Репозиторий:** [DeLunnLi/PromoAgent](https://github.com/DeLunnLi/PromoAgent)  
**Лицензия:** в репозитории есть MIT License. При переносе кода сохранять уведомление об авторских правах и текст лицензии.  
**Изученные файлы:** `README.md`, `promoagent/pipeline.py`, `promoagent/analyzer.py`, `promoagent/optimize.py`, `LICENSE`, `tests_py/`.

### Что реализовано хорошо

Pipeline разделён на три стадии:
1. RESEARCH — извлечение фактов, позиционирования и стратегии.
2. BLUEPRINT — структурированный, редактируемый набор элементов контента.
3. PRODUCE — генерация платформенного текста.

В коде есть:
- кэширование результатов стадий и проверка устаревания downstream-результатов;
- интерактивная остановка после research или blueprint;
- режимы качества fast / balanced / polished;
- critic с тремя осями: fidelity, engagement, alignment;
- классификация проблем: `fact_insufficient`, `structure_issue`, `expression_weak`;
- backflow: нехватка фактов отправляет процесс назад в research, структурная проблема — в blueprint, слабое выражение — на переписывание produce;
- sanitization LLM-текста перед повторной подачей в prompt.

### Что уже есть у нас

У нас уже есть паспорт → подготовка copywriter input → генерация вариантов → `critiqueCopy` → Description Intelligence → new-build acceptance. Strategy Map из текущей разработки добавляет явное описание buyer need, primary argument, supporting facts, objection и narrative logic.

Поэтому копировать отдельный blueprint-генератор и ещё один pipeline не нужно. Смысловая часть staged generation у нас уже представлена паспортом, Buyer Brief и Strategy Map.

### Решение

**АДАПТИРОВАТЬ:**
- Принцип промежуточного, проверяемого стратегического артефакта до написания. Продолжить развитие текущего Strategy Map, не создавать второй blueprint.
- Маршрутизацию замечаний: фактический пробел → паспорт/evidence intake; конфликт аргумента с Buyer Brief → стратегия; слабая структура → narrative order; слабая формулировка → редактура текста.
- Sanitization недоверенного текста перед его повторным включением в prompt. Проверить, что существующие adapters сохраняют границу между данными и инструкциями.

**НЕ БРАТЬ:**
- Python-пайплайн как runtime-зависимость.
- Источник фактов PromoAgent как замену нашему provenance: README/сайт-сканер не обеспечивает наш контракт доказательств, scope LOT/BUILDING/COMPLEX и статусы проверки.
- Автопубликацию в сторонние платформы. Наши publication approval и Avito safety gates остаются отдельными.
- Конкурирующие quality score / critic / cache.

**Приоритет:** высокий для архитектурного принципа; низкий для прямого переноса кода.

---

## 2. dahliasan/marketing-skills — исследование покупателя до копирайтинга

**Репозиторий:** [dahliasan/marketing-skills](https://github.com/dahliasan/marketing-skills)  
**Лицензия:** LICENSE в репозитории не обнаружен. По умолчанию это не даёт разрешения копировать и распространять исходные тексты или код. Использовать только общие идеи и собственную независимую реализацию; перед буквальным переносом получить разрешение или подтверждённую лицензию.  
**Изученные файлы:** README, `voc-intake-analysis/SKILL.md`, `message-mine/SKILL.md`, `jtbd-interview/SKILL.md`.

### Что реализовано хорошо

Методика заставляет сначала изучить покупателя, а потом писать:
- извлекать verbatim-фразы из отзывов, обращений, звонков, интервью;
- размечать PAIN, LIMIT, FAIL, TRIGGER, DESIRE, OBJECTION, PROOF и SWITCH;
- сохранять дословный язык и источник;
- кластеризовать близкие формулировки и учитывать частотность;
- анализировать JTBD хронологически: trigger → passive search → active search → decision → outcome;
- различать функциональную задачу, эмоциональный/социальный мотив, барьеры и критерии успеха;
- учитывать awareness stage и последовательность убеждений.

### Что уже есть у нас

Buyer Brief, JTBD reference, сегментные гипотезы, CRM/экспериментальная аналитика и Creative Performance Learning уже существуют. Но полноценная структурированная библиотека реальных verbatim buyer language из собственных диалогов/интервью — отдельный будущий источник контекста. Сейчас пользователь согласовал синтетический режим: не собирать реальные данные и не имитировать реальные клиентские цитаты.

### Решение

**АДАПТИРОВАТЬ ПОСЛЕ ПОЯВЛЕНИЯ РЕАЛЬНЫХ МАТЕРИАЛОВ:**
- Хранить дословную фразу отдельно от AI-интерпретации.
- Для каждой фразы сохранять source ID, дату/период, тип источника, рынок/сегмент/тип объекта, тему, контекст и разрешённый scope использования.
- Размечать контекст выбора: trigger, job, критерий, trade-off, objection, barrier, desired progress.
- Показывать частоту только вместе с размером выборки, периодом, когортой и источниками.
- Передавать в Buyer Brief не «психологический портрет», а конкретные наблюдения и явно маркированные гипотезы.

**НЕ БРАТЬ:**
- Неподтверждённые сегментные стереотипы.
- Вывод «часто упоминается = повышает конверсию». Частота языка — сигнал распространённости, не причинное доказательство эффективности сообщения.
- Медицинские/healthcare-примеры и терминологию как готовые правила для недвижимости.
- Копирование файлов/кода этого репозитория без лицензии.
- Любые реальные клиентские цитаты в текущий synthetic-only этап.

**Приоритет:** высокий как следующий источник данных после загрузки пользователем проверенных материалов; сейчас — только архитектурное решение, без внедрения ingestion.

---

## 3. CopySkills — редакторская критика и антишаблонный lint

**Репозиторий:** [srstomp/copyskills](https://github.com/srstomp/copyskills)  
**Лицензия:** MIT. При переносе кода сохранять уведомление об авторских правах и лицензию.  
**Изученные файлы:** `agents/copy-reviewer/AGENT.md`, `skills/copy-critique/SKILL.md`, `packages/core/src/anti-slop.ts`, `skills/persuasion-frameworks/SKILL.md`, тесты core.

### Что реализовано хорошо

- Copy reviewer отделён от copywriter: сначала анализ существующего текста, а не немедленная генерация.
- Каждая проблема должна содержать точную цитату/фрагмент, объяснение, конкретную замену и severity.
- Отдельно проверяются ясность, конкретность, voice match, persuasion и действие.
- Anti-slop scanner нормализует кавычки/тире/пробелы и проверяет заданный словарь фраз.
- Дополнительные запреты могут поступать из brand voice.
- Есть тесты для anti-slop parser, assembler, frameworks и интеграций.

### Ограничения

- Их «AI-Tell Score» не является надёжным детектором авторства текста или доказательством машинного происхождения.
- Универсальный бан-лист, запрет em dash и эвристика триколонов могут ошибочно помечать нормальный русский текст.
- Семь dimension scores и их общий балл дублировали бы наш Description Intelligence.
- Общие persuasion frameworks не учитывают обязательные фактические и buyer-specific ограничения недвижимости.

### Решение

**АДАПТИРОВАТЬ:**
- Формат редакторского issue: `exact excerpt → why it hurts → concrete replacement → severity`.
- Небольшой, версионируемый русский lint-словарь, построенный на повторяющихся реальных редакторских замечаниях пользователя и проверенных ошибках системы.
- Разделить deterministic checks (контакты, клише из закрытого списка, повтор, формат) и editorial judgement (естественность, убедительность, тон).
- Стиль-lint по умолчанию даёт REVIEW/редакторскую подсказку; BLOCK остаётся для действительных compliance/factual hard blockers.

**НЕ БРАТЬ:**
- Самостоятельный новый 7-балльный/10-балльный оценщик.
- «AI detector» как acceptance gate.
- Безусловные запреты на em dash, триколоны, определённую длину предложений или все рекламные формулы.
- Переписывание текста только потому, что эвристика нашла один стиль-маркер.

**Приоритет:** средний/высокий. Самая полезная небольшая адаптация — конкретные редакторские исправления и локальный style lint внутри существующего Copy Critic / Description Intelligence.

---

## 4. ai-marketing-skills — feedback-to-source и autoresearch

**Репозиторий:** [ericosiu/ai-marketing-skills](https://github.com/ericosiu/ai-marketing-skills)  
**Лицензия:** MIT. При переносе кода сохранять уведомление об авторских правах и лицензию.  
**Изученные файлы:** `autoresearch/SKILL.md`, `autoresearch/autoresearch.py`, `content-ops/SKILL.md`, `content-eval/SKILL.md`, `eval/run-eval.ts`, `LICENSE`.

### Что реализовано хорошо

- Skills декомпозированы по задачам и имеют отдельные references/rubrics.
- Content Ops формирует замечания не только к тексту, но и к исходному skill, если слабость повторяется.
- При одобрении/отклонении предлагается записывать повторяющиеся паттерны в отдельный журнал.
- Autoresearch хранит все варианты, scores, rounds и rationale, а не только финальный текст.
- В autoresearch явно сказано: симулированный экспертный скоринг предназначен для pre-launch iteration, а не для post-launch A/B.
- Вызовы генерации/оценки батчатся для снижения количества запросов.

### Существенное ограничение

Autoresearch использует пять симулированных экспертов и усредняет их оценки. Сам README/skill указывает, что это simulated expert panel и что реальный трафик нужен для проверки. Средний балл и пороги 80/85/90 — субъективные эвристики. Это не статистическая оценка вероятности сделки и не свидетельство uplift. Workflow зависит от Anthropic API и может создавать заметные расходы при десятках вариантов и нескольких раундах.

Content Ops также использует большие панели (7–10 экспертов) и целевой балл 90. Увеличение числа судей не устраняет общий bias, корреляцию оценок и reward hacking.

### Что уже есть у нас

У нас есть Description Intelligence, пять критериев new-build acceptance, hard blockers, synthetic benchmark, редакторские эталоны, экспериментальный контур и performance learning. Наши документы уже запрещают трактовать synthetic scores как CTR/conversion evidence.

### Решение

**АДАПТИРОВАТЬ:**
- Feedback-to-source: повторяющиеся human-reviewed дефекты должны порождать конкретный change proposal для соответствующего skill/reference/prompt.
- Хранить историю «проблема → изменение правила → regression fixture → результат» с версией.
- Для каждой итерации указывать одну главную слабость и одно приоритетное исправление; не переписывать весь текст без необходимости.
- Батчинг можно использовать при будущем разрешённом API-контуре для снижения числа вызовов.

**НЕ БРАТЬ:**
- Экспертное среднее как hard acceptance gate.
- «85+ / 90+ = готово к публикации».
- Автоматическую эволюцию skills на основе одного synthetic score или одной субъективной оценки.
- Большие пачки из 50 вариантов, 3 раунда и cross-breeding как default.
- Дополнительные платные API-запросы сейчас. Live model calls не разрешены.

**Приоритет:** высокий для feedback-to-source как процесса; низкий для autoresearch engine до появления проверенного набора кейсов и разрешённого бюджета.

---

## 5. GEPA — reflective optimization и evaluator design

**Репозиторий:** [gepa-ai/gepa](https://github.com/gepa-ai/gepa)  
**Лицензия:** README указывает MIT; LICENSE содержит permissive MIT-style grant. Перед включением кода в распространяемый продукт сохранять LICENSE/copyright и отдельно подтвердить точную лицензионную совместимость.  
**Изученные файлы:** README, `.claude/skills/gepa-optimize-anything/SKILL.md`, `references/writing_evaluators.md`, `src/gepa/oa/engines/autoresearch.py`, LICENSE.

### Что реализовано хорошо

GEPA оптимизирует текстовые артефакты (prompts, configs, agent scaffolds) через цикл:
1. выбрать candidate;
2. запустить evaluator на примерах;
3. получить score и подробную диагностику;
4. сформировать гипотезу, почему candidate провалился;
5. изменить candidate;
6. сравнить результат и сохранить Pareto-оптимальные варианты.

Ключевая идея — evaluator возвращает не только число, но и Actionable Side Information: конкретные output, expected, error type, failed checks и объяснение. В документации отдельно предупреждается о reward hacking, стохастичности и winner's curse; рекомендуются детерминированные оценки, повторные samples при шумных моделях, validation и отдельный held-out test set.

### Что уже есть у нас

Есть synthetic benchmark, 9 buyer/angle cases, structured acceptance checks, provenance gates, angle conformance, regression tests и roadmap с разграничением synthetic behavior vs live business outcomes.

### Решение

**АДАПТИРОВАТЬ ПОЗЖЕ:**
- Принцип evaluator feedback: не только «оценка 6/10», а точная причина, пример, проваленный критерий и одно рекомендуемое изменение.
- Разделение train / validation / sealed holdout при будущем автоматическом улучшении prompts.
- Сравнение нескольких вариантов инструкций на одинаковом наборе кейсов.
- Multi-objective view для качества: фактическая точность, соответствие Buyer Brief, редакторское качество и стоимость/латентность могут конфликтовать.

**НЕ БРАТЬ СЕЙЧАС:**
- Не добавлять Python GEPA package в TypeScript backend.
- Не оптимизировать hard blockers как часть среднего балла: они остаются независимыми fail-closed gates.
- Не запускать сотни evaluator/model calls и не тратить API budget без отдельного разрешения.
- Не позволять optimizer менять SOURCE_POLICY, provenance, scope или publication approval rules.
- Не объявлять prompt улучшенным на основании только synthetic evaluator score без независимого holdout и human review.

**Условие возвращения к GEPA:** устойчивый benchmark, фиксированный held-out set, согласованная objective function, лимит расходов и явное разрешение на модельные вызовы.

**Приоритет:** стратегически высокий, но отложенный.

---

## Сопоставление с нашей системой

| Возможность | Наше текущее покрытие | Вывод аудита |
|---|---|---|
| Паспорт и provenance фактов | Property Passport, SOURCE_POLICY, LOT/BUILDING/COMPLEX scope | Не заменять; сильнее generic evidence extraction |
| Buyer JTBD / Brief | Buyer Brief, JTBD references, buyer-angle checks | Сохранить; дополнить только реальными verbatim signals позже |
| Strategy before copy | Strategy Copywriter; Strategy Map в текущей разработке | Продолжать текущую реализацию, не строить второй blueprint |
| Генерация вариантов | AI Copywriter, reviewed variants, angle conformance | Сохранить единый entrypoint |
| Критика текста | Copy Critic + Description Intelligence | Встроить точные fixes и локальный style lint, не добавлять второй score |
| Publication acceptance | 5 criteria / 10 points, threshold 9, hard blockers | Сохранить отдельным gate |
| Feedback to prompts/skills | Есть roadmap/benchmark, но нужен более формальный change loop | Добавить процесс proposal → approval → regression |
| Synthetic iteration | Synthetic acceptance and benchmark | Продолжать без live API; не выдавать за performance |
| Real-world learning | Creative Performance Learning + experiment infrastructure | Реальные выводы только из достоверных exposure/CRM/financial evidence |
| Automatic prompt optimization | Не включено | GEPA — поздний эксперимент, не runtime dependency |

## План действий

### Внедрить / уточнить сейчас — без новой архитектуры и API

1. **Strategy Map — продолжить текущую ветку разработки.** Он выполняет роль редактируемого стратегического артефакта до copy generation. Не создавать PromoAgent-подобный второй blueprint.
2. **Уточнить feedback-to-source workflow.** При повторяющейся проблеме Copy Critic формирует предложение изменения конкретного prompt/reference/skill; человек утверждает; изменение получает regression case. Не менять skills автоматически.
3. **Формат замечаний сделать конкретным.** Для каждой редакторской проблемы сохранять фрагмент, причину, точное исправление и severity. Использовать текущую critique infrastructure.
4. **Сохранить принцип staged repair.** Недостающий факт, неправильная стратегия и слабая формулировка должны направляться в разные части существующего pipeline.
5. **Никаких live API вызовов.** На текущем этапе только синтетические данные и детерминированные проверки.

### Адаптировать после загрузки реальных материалов

6. Построить buyer-language evidence library из разрешённых CRM-диалогов, интервью и обратной связи: дословная цитата + source ID + дата + scope + контекст + тип сигнала.
7. Добавить русскоязычный style lint на основе повторяющихся human-reviewed ошибок: AI-клише, пустые прилагательные, канцелярит, механические повторы и шаблонные CTA. Ложные срабатывания должны давать REVIEW, а не автоматический BLOCK.
8. Связать частоту buyer-language сигналов с корректными знаменателями и когортами. Не путать частоту упоминаний с доказанной эффективностью рекламной формулировки.

### Отложить до отдельного решения

9. GEPA / automated prompt optimization — после benchmark, holdout и утверждения API бюджета.
10. Массовое autoresearch с экспертными панелями — не внедрять как стандартный процесс.
11. Внешние Python-пакеты и новые runtime-сервисы — не нужны для текущей задачи.

## Что принципиально не брать

- Второй AI COPYWRITER, второй Strategy Engine или параллельный Copy Critic.
- Суммирование симулированных expert scores как разрешение на публикацию.
- Любые «AI detector» обещания, что можно надёжно определить машинное авторство по стилю.
- Автоматическое изменение production skills/prompts без human approval и regression.
- Частотность фраз конкурентов или покупателей как доказательство CTR/конверсии.
- Страх, искусственную срочность, фальшивый social proof, неподтверждённую доходность и выдуманные buyer emotions.
- Новые API расходы, live scraping и реальную публикацию в рамках этого аудита.
- Копирование кода/skill-файлов из репозитория без подтверждённой лицензии.

## Итоговая рекомендация

Оставить единую систему AI COPYWRITER и развивать её как **evidence-led, buyer-strategy-driven, critique-and-learning workflow**:

`Verified Passport → Buyer Brief / Buyer Evidence → Strategy Map → Copy Variants → Existing Critic + Acceptance Gates → Human Review → Measured Experiment → Approved Learning Record`

Open-source audit не требует немедленно добавлять новые пакеты или сервисы. Наибольшая ценность — дисциплина исследования до написания, промежуточная стратегия, точная критика и управляемое улучшение самих инструкций. Это можно встроить в текущую архитектуру без её усложнения.

**Статус:** аудит завершён на уровне выбранных исходников и архитектурного сопоставления. Код внешних репозиториев не переносился. Лицензионные условия не заменяют юридическую проверку перед коммерческим распространением.
