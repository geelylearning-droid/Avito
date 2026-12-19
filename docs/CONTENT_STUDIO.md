# Content Studio

## Рабочий интерфейс подготовки объявлений

Запуск локального кабинета:

\`\`\`bash
npm install
OPENAI_API_KEY=... npm run content:studio
\`\`\`

Откройте \`http://127.0.0.1:4173\`. Порт и адрес можно изменить через \`CONTENT_STUDIO_PORT\` и \`CONTENT_STUDIO_HOST\`. Модель задаётся через \`OPENAI_MODEL\` (по умолчанию \`gpt-4.1-mini\`).

Кабинет принимает основные характеристики квартиры, подтверждённые особенности и транспортные факты, целевую аудиторию и лимит заголовка. Сервер передаёт факты модели, создаёт три разных варианта (факты, образ жизни, инвестиционный угол), проверяет claims и показывает редакторские замечания. Заголовок и описание можно править прямо в карточке и копировать.

## Границы текущей версии

- Сервер по умолчанию слушает только \`127.0.0.1\`; не выставляйте его в публичную сеть без аутентификации и TLS.
- API-ключ хранится только в переменной окружения сервера и не передаётся браузеру.
- При настроенном `DATABASE_URL` карточки объектов и версии текстов сохраняются в PostgreSQL; без базы история недоступна.
- Ручная правка создаёт новую версию со статусом `REVIEW`, не меняет исходные факты и не запускает повторную автоматическую проверку; перед публикацией требуется ручная проверка.
- Фото можно загрузить для разового AI-анализа, но сами изображения в Content Studio не сохраняются. Массового импорта, прямой публикации и изменения объявлений на Avito нет.
- Для привязки доступны только объявления Avito с внешним ID в опубликованных/активных статусах. Фиксация версии — ручная запись о фактическом размещении, а не отправка текста на Avito.
- Метрики Avito появляются после настройки и запуска синхронизации статистики; CRM-события — после поступления данных CRM. Ни одно из подключений не считается проверенным на реальных учётных данных в текущей среде.
- Статус PASSED означает прохождение текущих программных проверок фактов, а не гарантию юридического соответствия или конверсии.
- Индикатор «проверка текста пройдена» отражает только результат текущих проверок контента (`publicationReady`); он не является разрешением на публикацию. Перед любым размещением обязательно отдельное подтверждение ответственного сотрудника. Текущий Content Studio не публикует и не изменяет объявления на Avito.


## Анализ фотографий в Content Studio

В интерфейсе доступен блок «Анализ фотографий»: загрузка до 8 изображений JPEG, PNG, WEBP или GIF (до 4 МБ каждое). Модель оценивает качество, освещение, загруженность кадра, привлекательность и информативность, определяет тип сцены, наличие рекламного текста и водяного знака, а также даёт короткую рекомендацию по улучшению снимка.

Изображения передаются в OpenAI для анализа напрямую из памяти запроса. Content Studio не сохраняет загруженные фотографии. При выборе `NEW_BUILD` результаты анализа используются дополнительно в планировщике галереи; для других типов рынка доступен обычный разовый анализ. Результаты являются рекомендациями AI, а не доказательством того, что фотография повысит конверсию. Для выводов о влиянии фото на просмотры и контакты потребуется связать изображения с реальными метриками объявлений Avito.


## История объектов и версий объявлений

При наличии `DATABASE_URL` Content Studio сохраняет карточку объекта и все сгенерированные версии в PostgreSQL. Сотрудник может открыть список объектов, просмотреть историю вариантов и сохранить ручные правки версии. Редактирование автоматически переводит версию в статус `REVIEW`: изменённый текст нужно проверить заново, он не считается прошедшим первоначальную проверку.

Для включения сохранения настройте `DATABASE_URL`, примените миграции командой `npm run migrate` и запустите Content Studio. Без базы генерация и анализ фотографий продолжают работать, но история не сохраняется. Версии не публикуются в Avito.


## Сравнение и выбор основной версии

В истории объекта доступны сравнение двух вариантов заголовка и описания с выделением отличающихся фрагментов, а также выбор одного основного варианта. Выбор сохраняется в PostgreSQL в рамках объекта; одновременно выбранной может быть только одна версия. Это редакторское решение, а не доказательство лучшей конверсии. Для оценки эффективности выбранную версию позднее нужно связать с конкретным объявлением и периодом метрик Avito/CRM.


## Привязка версии к объявлению и фактические результаты

В истории объекта можно увидеть объявления Avito, заведённые для этого объекта. Сотрудник фиксирует версию как фактически используемую только после проверки её размещения. Это запись в нашей базе, а не команда публикации или изменения объявления на Avito.

Для каждого объявления сохраняется интервал использования версии: начало и окончание. При назначении следующей версии предыдущий интервал закрывается транзакционно. История не перезаписывается.

По каждому интервалу кабинет отдельно суммирует статистику Avito (показы, просмотры, контакты, расходы) и CRM-события (контакты и квалифицированные лиды). В расчёт конверсии попадают только окна статистики, целиком находящиеся внутри интервала версии. Окна, пересекающие границу смены текста, исключаются и показываются отдельно. Так нельзя ошибочно приписать старой версии часть результатов новой или наоборот.

Отсутствующие метрики не трактуются как нулевая эффективность. CRM-цифры отображаются только при наличии CRM-событий. Наблюдаемая разница между версиями сама по себе не доказывает причинный эффект: для этого потребуется корректный эксперимент с контролем цены, продвижения, времени и характеристик объекта.


Для CRM-периода дополнительно отображаются скорость первого ответа по контактным событиям: среднее время ответа, число контактов с заполненным временем ответа и доля таких контактов среди всех CRM-контактов. Это позволяет анализировать скорость обработки обращений рядом с результатами версии текста. Если CRM не передаёт время ответа, показатель остаётся пустым, а не считается нулём.


## New-build listing and gallery planning

The imported `avito-realty-listing` and `avito-newbuild-gallery` skill packages have been reviewed and consolidated into [New-build Content & Gallery](NEWBUILD_CONTENT_AND_GALLERY.md). The target workflow shares the same property facts, provenance and Buyer Brief across text and media planning, and explicitly distinguishes an individual lot, a complex-wide card and a multi-lot series.

**Current implementation:** for `NEW_BUILD`, the form exposes listing scope (`LOT`, `COMPLEX_CARD`, `MULTI_LOT_SERIES`), construction stage, separate complex facts and per-lot data. The gallery panel analyses image batches and collects media kind, subject scope, source, rights status, visualization label, source reference and capture date. The returned review shows the ordered media IDs, up to three cover concepts, missing-media requests and review issues. Each generated variant also gets a claim-to-media review: claims are resolved to the selected lot/complex facts, checked against expected media kind, subject scope, rights and vision assessment; mismatched image scene labels are flagged. These are review candidates, not proof of factual claims. The vision analyzer now extracts up to 20 legible text snippets and compares visible numeric tokens with verified facts in the same scope. Unmatched numbers and promotional-overlay flags are shown for operator review. This is model-assisted extraction, not guaranteed OCR; the original image and primary source remain authoritative. A successful empty text array is preserved as `NO_TEXT_DETECTED`, distinct from `NOT_ANALYZED` when extraction data is absent. The planner reuses existing Photo Intelligence output. For a series, the operator selects one lot for text generation; only that lot's verified facts are passed to the copywriter. A fact-based series review checks whether distinguishing facts appear in the selected lot's claims and flags values belonging to another lot. Content Studio also retains generated series drafts in the open page session and compares descriptions across different lot IDs using normalized three-word phrase overlap. The operator can optionally supply up to 50 drafts from an earlier session as JSON; the comparison retains those prior drafts plus all three current variants (up to 53 total). Uploaded image bytes are SHA-256 hashed server-side; exact duplicates across upload batches are identified and excluded using the existing Photo Intelligence duplicate helper. Strong text overlap is a review signal only; this lexical heuristic is not semantic similarity detection, can flag shared project boilerplate and can miss paraphrases. Complex-card generation excludes lot-specific numeric facts. The new-build fields and routing are isolated from resale and rental.

New-build intake also fails closed on duplicate lot/media IDs, repeated fact keys within one lot or complex, and empty/non-finite fact values. These checks prevent ambiguous mapping before copy generation.

The new-build workflow is an isolated NEW_BUILD-only workstream and may proceed while P1.2 live operator acceptance is deferred. It must not change resale or rental generation. Imported image limits and moderation details remain advisory until verified against current official Avito sources. Python scripts inside the imported archives are not runtime dependencies; required deterministic checks must be reviewed and ported to the existing TypeScript stack.

 
### Ограничение для новостроек

Для новостроек принят отдельный стандарт подготовки галереи: `docs/NEWBUILD_CONTENT_AND_GALLERY.md`. Планировщик теперь формирует порядок материалов, варианты обложек и матрицу серии на основе фактически загруженных и оценённых файлов. Метаданные применяются ко всей партии файлов; для разных типов (план, фасад, визуализация) загружайте отдельные партии. Загруженные изображения обрабатываются в текущем сеансе и не сохраняются как постоянный архив. Отметка о подтверждённых правах — подтверждение оператора, а не автоматическая юридическая проверка. Результаты AI-классификации, сопоставление утверждений с типами материалов и план галереи требуют проверки человеком. Система не считает фотографию доказательством площади, цены, юридических условий или характеристик проекта. Модель дополнительно возвращает до 20 читаемых текстовых фрагментов; числа сопоставляются с подтверждёнными фактами той же области объекта. Несовпавшие числа и рекламные оверлеи требуют ручной проверки. Это не гарантированное OCR: окончательная проверка выполняется по исходному изображению и первичному источнику.

## Учёт активного времени сотрудника

В верхней части Content Studio добавлен ручной таймер по этапам работы: сбор/нормализация данных, паспорт, генерация и проверка текста, фото, подготовка публикации, исправления. Таймер привязывается к сохранённому объекту и оператору Content Studio; одновременно у одного оператора может быть только одна активная сессия. Начало и завершение фиксируются серверным временем в append-only истории. По объекту отображаются суммарные секунды по этапам и последние сессии.

Это инструмент измерения активного времени, а не автоматическое распознавание действий или присутствия. Оператор должен останавливать таймер при перерывах и переключении на другую работу. Данные не заменяют baseline: сначала нужно измерить ручной процесс и определить единые правила учёта. Если DATABASE_URL не настроен или миграция 0058 не применена, учёт времени недоступен. Учёт времени не содержит ставок оплаты и сам по себе не рассчитывает экономию денег.
