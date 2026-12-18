# Hook library for Avito real-estate listings

Use one pattern only after choosing one primary segment and the main trusted fact that addresses its concern. All placeholders must be populated from sourced facts. Never invent or leave placeholders in the public copy.

## Shared first-screen contract

- Segment / JTBD: one buyer scenario.
- Main fact: strongest trusted fact that reduces the selected concern.
- Key figure: exact figure from the property passport.
- Copy hook: first 200 characters with ЖК, correct Avito room count, total area, floor and at least three trusted facts.
- Cover overlay: derived from the same main fact and wording.
- Evidence: fact key, source and verification date.

## Five segment patterns

### 1. First home / first purchase — money and move-in cost

**Pattern:** «{ЖК}, {город/район}: {комнатность}, {площадь} м², {этаж} этаж из {этажность}. Цена — {цена} ₽. {подтверждённый факт об отделке/сроке}.»

Payment-first variant only with a complete current bank calculation: «Платёж — {сумма} ₽/мес. при взносе {сумма или %}, {банк}, ставка {ставка}, срок {срок}, тип платежа {тип}; расчёт на {дата}, условия {ограничения}.»

If no valid calculation exists, say «Расчёт платежа подготовим в чате» only when an operator, inputs and response SLA are confirmed. Never say «от X ₽» without the full assumptions.

**Bad → good**
- Bad: «Ищете квартиру, в которой будет комфортно жить, а не просто хранить вещи?»
- Good: «ЖК {название}, {город}: 1-комнатная, 42,6 м², 12 этаж из 17. Цена — 8 950 000 ₽; состав предчистовой отделки указан по спецификации.»
- Better only when verified: add delivery quarter, DDU/escrow and confirmed payment calculation.

### 2. Couple / two-person household — separate and shared spaces

**Pattern:** «{ЖК}: {площадь} м², {этаж} этаж. Отдельная спальня — {X} м², кухня-гостиная — {Y} м²; планировка сверена с {источник}.»

**Bad → good**
- Bad: «Идеальная квартира для молодой пары».
- Good: «42,6 м²: отдельная спальня 13,1 м² и кухня-гостиная 18,2 м². На плане показаны два разных пространства; формат комнатности уточняется по правилам Авито.»

### 3. Family use case — daily routes and room fit

**Pattern:** «{ЖК}, {район}: {комнатность}, {площадь} м², {этаж}. До {название школы} — {X} минут пешком; до {название сада} — {Y} минут по проверенным маршрутам от {дата}.»

**Bad → good**
- Bad: «Всё необходимое для семьи рядом».
- Good: «До школы № {номер} — {X} минут пешком, до детского сада № {номер} — {Y} минут; маршруты проверены {дата}.»

### 4. Move-up buyer — timing and transaction

**Pattern:** «{ЖК}, {город/район}: {комнатность}, {площадь} м², {этаж}. Передача корпуса — {срок}; схема сделки — {точная формулировка из документов}.»

**Bad → good**
- Bad: «Переезжайте без лишних хлопот».
- Good: «Срок передачи корпуса — IV квартал 2027; сделка по ДДУ с использованием эскроу-счёта» — only if both details are confirmed for this lot/building.

### 5. Investor / relocation / practical layout — evidence over promises

Choose the relevant sub-pattern; do not combine all audiences.

- Investor: «{ЖК}, {район}: {площадь} м², цена {цена} ₽, передача {срок}. Сценарий аренды оценивается отдельно по сопоставимым предложениям и расходам.»
- Relocation: «{ЖК}, {город}: {площадь} м², {этаж}; доступен видеопоказ {подтверждённый формат/слот}.»
- Layout-led: «{ЖК}: спальня {X} м², кухня-гостиная {Y} м²; размеры указаны в плане {источник}.»

**Bad → good**
- Bad: «Высоколиквидный актив с гарантированной доходностью».
- Good: «Цена — {цена} ₽; срок передачи — {срок}. Доходность не заявляется без подтверждённых данных об аренде, простое и расходах.»

## Do not publish a hook when

- ЖК, floor, total area or correct room format cannot be verified;
- the segment's main fact is missing;
- a figure exists only in an unverified draft/title;
- the first screen is padded with generic questions/adjectives;
- payment terms are incomplete;
- the hook and cover overlay promise different benefits.

Return NEEDS_DATA and ask the manager instead.
