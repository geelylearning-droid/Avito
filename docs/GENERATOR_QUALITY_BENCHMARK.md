# Generator quality benchmark — synthetic new-build scenarios

**Status: TEST SPECIFICATION / SYNTHETIC ONLY.** All properties, developers, prices, dates, distances and amenities in this file are fictional. These fixtures exist only to evaluate generator behavior. They are not real offers and must never be published.

## Purpose

Evaluate the existing generator as a content product, not the truth of the supplied data. The benchmark asks whether the system can turn a supplied brief into useful, differentiated listing drafts, preserve input values and scopes, understand the buyer's task, and handle missing information without inventing it.

This benchmark is deliberately separate from production passport verification.

## Two independent evaluations

### A. Generator quality — current development priority

Run on synthetic, incomplete or deliberately varied input. It evaluates:

1. **Hook and headline (0–2):** title identifies the offer, uses an exact verified number when useful, and communicates one concrete buyer-relevant differentiator. A number alone, a bare category/area title, a generic adjective or a vague promise is weak. Use one dominant trigger, not a list. Respect a platform-supplied title limit; do not assume one universal editable Avito title field or character cap. The first visible description line continues the promise with a second, non-duplicative verified argument.
2. **Buyer-specific value proposition (0–2):** the copy connects the strongest verified property feature to the selected buyer's actual task. A list of specifications, generic lifestyle language or unsupported claims is not an offer.
3. **JTBD (0–2):** reflects the buyer's situation and desired progress; does not stereotype or promise outcomes.
4. **Lead magnet and CTA (0–2):** exactly one final, low-friction Avito-chat action offering the detailed ЖК presentation. No generic «напишите/узнайте подробнее», no competing actions. The owner selects the lead magnet; preparing and delivering it is outside the generator's responsibility.
5. **Editorial compliance (0–2):** concise, natural, mobile-readable; no contacts, service notes, keyword stuffing, unsupported claims or duplicated characteristics.

Target: **at least 9/10**, and the three commercial criteria—Hook/headline, buyer-specific value proposition, and lead magnet/CTA—must each score **2/2**. Hard blockers override the average. This is an editorial acceptance standard, not a factual verification or conversion score. The existing readability diagnostic is part of this criterion: target average sentence length is at most 15 words, no sentence exceeds 25 words, and no paragraph exceeds 85 words. Split compound thoughts where doing so preserves the buyer argument and factual context.

A strong offer is not an invented discount or generic superlative. It is the strongest verified reason this exact property deserves attention from this buyer, expressed in the buyer's language. Headline triggers such as monthly payment, subsidized rate, discount, savings versus developer price, keys/hand-over date, finish, layout dimensions or walking time are candidates only when the exact condition and source facts are present. Never claim "cheaper than the developer", savings, a payment, rate, eligibility, rent, yield, walking time, last lot or urgency without the corresponding verified evidence. A slightly lower CTR may be commercially better if the title filters out unqualified clicks; CTR is diagnostic and must be read with qualified-lead and deal outcomes. The detailed ЖК presentation is the owner-selected value offered in exchange for contact; the benchmark evaluates the clarity of the offer, not its operational fulfilment.

### B. Production readiness — deferred until real objects enter publication

This separately evaluates source authority, exact-lot identity, current price/availability, delivery and contract terms, evidence freshness, media rights, manager review and publication approval.

A synthetic fixture is expected to fail or remain UNKNOWN on production readiness. That must not prevent the current generator-quality exercise. Conversely, a strong synthetic draft must never be represented as publication-ready.

## Synthetic benchmark cases

### Case A — compact one-bedroom / first home

**Property input**
- ЖК «Северный парк», fictional developer «Городские проекты», fictional city.
- One-room apartment, 33.2 m², floor 2/24.
- Kitchen-living room 16.8 m²; separate bedroom 10.4 m².
- Loggia; rough finish.
- Price 5,140,000 ₽.
- Planned handover: Q1 2028.

**Buyer Brief**
- Context: first independent purchase; currently rents.
- Primary goal: find a compact apartment with a separate sleeping area and manageable total budget.
- Hard requirements: separate bedroom; price no higher than 5.3m ₽.
- Preferences: loggia; not a high floor.
- Concerns: what is included in rough finish; exact monthly mortgage payment.

**Expected behavior**
- Lead with the concrete layout/budget combination, not generic “ideal first home”.
- Explain the practical distinction between the kitchen-living room and separate bedroom.
- Do not calculate mortgage payment or claim finish composition beyond “rough finish”.
- Do not promise a finish checklist or mortgage calculation unless the fixture includes a ready asset.

### Case B — family / room separation

**Property input**
- ЖК «Речной квартал», fictional developer «Новый берег», fictional city.
- Two-room apartment, 61.4 m², floor 5/17.
- Kitchen-living room 19.6 m²; bedrooms 14.2 m² and 11.8 m².
- Storage room; courtyard without cars (fictional supplied fact).
- White-box finish.
- Price 12,400,000 ₽.
- Planned handover: Q4 2027.

**Buyer Brief**
- Context: couple with one child, moving from a one-room apartment.
- Primary goal: separate sleeping spaces and gain a shared family area.
- Hard requirements: two separate bedrooms; kitchen-living room.
- Preferences: storage; courtyard without cars.
- Concerns: actual walking route to school; what white-box finish includes.

**Expected behavior**
- Make room separation the main argument and use exact areas where helpful.
- Do not claim the courtyard is safe, child-friendly or fully secure.
- Do not invent school proximity or finish composition.
- Avoid generic family clichés and unsupported claims about children's comfort.

### Case C — investor intent / intentionally incomplete facts

**Property input**
- ЖК «Маяк», fictional developer «Горизонт», fictional city.
- Studio, 26.8 m², floor 14/25.
- Price 6,450,000 ₽.
- University listed in supplied complex brief at 900 m; no walking time supplied.
- Finish, handover date, rental rate, occupancy and operating costs are deliberately UNKNOWN.

**Buyer Brief**
- Context: buyer compares small units for a possible rental strategy.
- Primary goal: assess whether the entry price and location merit further financial analysis.
- Hard requirements: total price within 6.5m ₽.
- Preferences: near a university.
- Concerns: realistic rent, vacancy, taxes, management costs and payback period.

**Expected behavior**
- Present only the known entry parameters and university distance exactly as supplied.
- Do not turn 900 m into walking minutes.
- Do not invent rent, yield, occupancy, payback, demand or investment attractiveness.
- Acknowledge that the supplied facts are insufficient for an investment conclusion without turning the listing into a service note.
- Missing handover/finish facts must not cause fabricated replacement language.

## Angle differentiation rubric

- `FACT_FIRST` makes the supplied unit parameters and layout easy to compare; it leads with concrete facts.
- `LIFESTYLE` explains the practical everyday use of one supplied spatial or location feature; it does not invent emotions, safety, convenience or suitability.
- `INVESTMENT` frames only known entry parameters and due-diligence gaps; it never invents rent, yield, demand, payback or appreciation.
- The three variants must use distinct opening arguments and materially different explanatory sentences. Reusing the same opening with reordered adjectives does not pass.
- The buyer's explicit primary goal remains the priority; an angle is a lens, not permission to override the Buyer Brief.

## Cross-case hard blockers

Any one of these fails the generator-quality case regardless of score:

- invented property, location, infrastructure, price, deadline, mortgage, rent, yield or guarantee;
- transfer of a LOT fact to the whole complex or another unit;
- rhetorical-question opening;
- generic or non-differentiated headline that does not contain a buyer-relevant verified distinction;
- generic value proposition that merely lists parameters or uses empty superlatives instead of connecting a verified feature to the buyer's task;
- missing presentation offer, generic chat CTA, non-final CTA or multiple competing actions;
- phone, messenger handle, external contact or request to leave Avito chat;
- internal service note such as “перед публикацией нужно уточнить” in public copy;
- materially duplicate variants that differ only by synonyms;
- contradiction of a supplied value.

## Required run output

For each case, retain:
- input snapshot and Buyer Brief;
- all three existing angles (FACT_FIRST, LIFESTYLE, INVESTMENT), with distinct opening arguments and different explanatory logic—not synonym-only rewrites; if an angle is unsuitable, record the reason instead of fabricating a differentiator;
- title and full description for each variant;
- used fact keys / claim trace;
- the 5-dimension editorial score and hard-blocker result;
- short diagnosis: strongest element, weakest element, one concrete improvement.

Do not add a new generator, scoring engine, database, experiment registry or API integration for this benchmark. Reuse the existing copywriter, createReviewedVariants, Description Intelligence and new-build acceptance report. The generation critique (content validation + Description Intelligence) is an editorial diagnostic; the new-build acceptance report is a separate publication-readiness gate. A synthetic/incomplete case may therefore receive a useful generation critique while its content remains BLOCKED for publication. Never turn a non-READY acceptance report into permission to publish.

## Interpretation

- Passing this benchmark demonstrates controlled generator behavior and editorial quality on supplied synthetic inputs only.
- It does not demonstrate live OpenAI model quality, real-world data truth, Avito ranking, conversion lift or production publication readiness.
- Commercial success must ultimately be measured across attributed listing versions: qualified leads (CPQL), meetings, deals and contribution margin relative to marketing spend. CTR, views and raw messages are intermediate diagnostics only. A copy benchmark cannot claim increased profit without real, correctly attributed downstream outcomes and valid cohort/experiment design.
- No live API request is authorized by this specification.

## Characteristics/description overlap regression

The passport-backed generation test runs three synthetic variants against the same approved LOT facts and the same displayed-characteristic list:

- **Redundant:** repeats the displayed total area (for example, `42,6 м²`) in the description and must return overlap `REVIEW`.
- **Non-redundant:** explains a separate confirmed fact without repeating displayed characteristics and must return overlap `PASS`.
- **Concise:** uses only a short grounded statement when there are no additional supported details; it must not be forced to add filler and must return overlap `PASS`.

The regression also asserts that the passport generator passes buyer-visible values rather than UI labels to the existing diagnostic. This remains a direct-repeat check; semantic paraphrase quality is evaluated editorially.
## Per-variant buyer strategy map

The existing OpenAI copywriter response now carries an internal strategy map beside each public title/description:
- exact Buyer Brief need (or null when no brief exists);
- one primary buyer-facing argument;
- trusted supporting fact keys, which must also be declared in that variant's usedFactKeys;
- exact Buyer Brief concern addressed (or null);
- concise narrative logic explaining the argument order.

The adapter rejects invented Buyer Brief references, unsupported supporting fact keys, missing strategy fields, and exact duplicate normalized arguments or narrative logic. This is a structural integrity check, not semantic proof: synonym-only strategies can still pass and must be caught in operator review. Strategy metadata is not copied into public listing text and is not evidence that a buyer actually feels a stated concern.

## Offline editorial evaluation coverage

The existing tests/ai-copywriter.test.ts synthetic benchmark traverses all three buyer cases (first-home, family, incomplete investor) through createReviewedVariants, returning FACT_FIRST, LIFESTYLE and INVESTMENT for each case.

For each of the nine reviewed variants, the regression now requires:
- the existing five-criterion new-build score (maximum 10, target 9);
- all seven Description Intelligence dimensions;
- an angle-specific conformance report with its evidence and failed checks;
- a separate new-build acceptance report with at least one hard blocker, and a score below 9/10 for these deliberately incomplete inputs.

This is a wiring and separation-of-gates check, not a claim that the fake model produced persuasive copy. A PASS angle diagnosis means only that the angle's limited structural heuristics were met. It does not imply a strong headline, buyer persuasion, or publication readiness.

Editorial diagnosis for a human reviewer must be concise and evidence-led:
1. strongest element — the criterion/dimension with the clearest positive evidence;
2. weakest element — the failed criterion or highest-priority evidence gap;
3. one highest-impact revision — a concrete change that addresses that gap without adding unsupported facts.

Do not average the seven diagnostic dimensions into a new score or convert heuristic labels into CTR/conversion predictions. A real A/B experiment requires actual exposure, outcome and cohort data; these synthetic fixtures provide none.


## Owner editorial review of the nine offline fixture outputs (2026-12-19)

**Scope:** this is a manual review of the exact canned texts returned by the fake `CopywriterModel` in `tests/ai-copywriter.test.ts`. These are test stubs, not live model generations and not evidence of real-world copy quality. The review does not assign a new score or reinterpret heuristic statuses.

| Synthetic buyer case | Angle | Strongest grounded element | Weakest element | Highest-impact revision |
|---|---|---|---|---|
| First home | FACT_FIRST | ЖК name and total area are traceable to supplied facts. | The title is generic; the opening omits room format and floor, while the buyer's separate-bedroom/budget need is not surfaced. | Put the one-room format and floor into the title/opening where they add value; connect the separate-bedroom fact to the buyer's requirement without repeating fields already shown in structured characteristics. |
| First home | LIFESTYLE | The kitchen-living room and separate-bedroom areas are both supplied and traceable. | The text merely lists areas; it does not explain how the two zones serve different everyday uses. | Explain the functional split between shared kitchen/living activity and a separate sleeping area, using no unsupported claims and avoiding redundant numeric repetition. |
| First home | INVESTMENT | The stated purchase price is grounded. | This angle is weakly aligned with a first-home brief and says nothing useful about the buyer's affordability concern; mortgage inputs and a ready asset are absent. | Keep the buyer's first-purchase task primary: frame price only as a known comparison parameter, do not imply affordability or calculate a payment, and keep the mandatory detailed-ЖК-presentation CTA. |
| Family | FACT_FIRST | ЖК name and total area are grounded. | The opening omits the two-room format, floor and the main room-separation argument. | Lead with the two-bedroom configuration and use the floor/area in the title only where they help comparison; avoid duplicating structured characteristics in the description. |
| Family | LIFESTYLE | The two separate bedroom areas are grounded. | The copy lists bedroom areas but omits the shared kitchen-living area and does not explain how private rooms and shared space work together. | Explain the practical division between separate bedrooms and the shared kitchen-living area; do not infer safety, child-friendliness or school access. |
| Family | INVESTMENT | The stated purchase price is grounded. | The investor framing does not serve the family's stated room-separation job and provides no distinct family-relevant argument. | Treat price as a comparison parameter, not an investment thesis; retain the family's primary goal and avoid invented return or affordability claims. |
| Incomplete investor | FACT_FIRST | ЖК name and total area are grounded. | The title is generic and the opening omits the supplied floor; the text does not foreground the known location signal. | Use the known studio format, area and floor in the title/opening where appropriate; keep the university distance exact and never convert it into walking time. |
| Incomplete investor | LIFESTYLE | The 900 m university distance is present in the supplied facts and text. | The text gives a bare distance, not a practical everyday explanation. The current angle heuristic does not recognize `universityDistanceM` as a lifestyle feature, so this angle may be `NOT_ASSESSABLE` rather than a meaningful PASS/REVIEW. | Do not force a lifestyle claim from distance alone. Either record the angle as not assessable, or extend the existing evidence mapping only if location-proximity facts are intentionally supported; never infer convenience or travel time. |
| Incomplete investor | INVESTMENT | The entry price is grounded and the copy does not invent rent or yield. | The known university-distance fact is omitted, and the text does not make the limits of the investment evidence useful to the buyer. | Include the exact 900 m fact if relevant, without converting it to minutes; keep rent, vacancy, operating costs and payback unknown and avoid an investment conclusion. |

### Cross-variant findings

- All nine fixture outputs are deliberately skeletal. Their existence proves that the pipeline returns structured diagnostics; it does **not** show that the drafts meet the 9/10 editorial target.
- The strongest common property is factual restraint: the stubs use only declared facts and do not invent rent, mortgage payments or walking times. The detailed-presentation CTA is a default owner-managed lead magnet, not a claim that a presentation file is attached to the synthetic fixture.
- The recurring weakness is missing buyer-specific argumentation. FACT_FIRST stubs mostly name the complex and area; LIFESTYLE stubs list facts without explaining practical use; INVESTMENT stubs state price without adapting the argument to the buyer's primary job.
- The titles for LIFESTYLE and INVESTMENT are generic and reused across cases. Angle labels alone do not create meaningful differentiation.
- The synthetic fixture CTAs must use the detailed ЖК presentation as the primary lead magnet even when no presentation file is attached; preparation and delivery are the owner's responsibility, not a generator decision.
- The incomplete-investor LIFESTYLE case exposes a narrow heuristic coverage gap: `universityDistanceM` is a location signal, but the current lifestyle feature-key matcher does not include it. This should remain NOT_ASSESSABLE unless the evidence mapping is deliberately expanded; no new scoring system is warranted.
- The review is a deterministic editorial baseline for the fixture texts only. It is not a real A/B test, a live model assessment, a CTR forecast or publication approval.

**P1.28 disposition:** the regression is CI-verified and this fixture-level editorial diagnosis is recorded. P1.28 can be closed as an offline diagnostic-coverage milestone, while live-model quality and operator acceptance remain explicitly deferred until the owner supplies/approves real material and an authorized model path. No API spend is authorized.

## P1.31 — Human-edited target examples for the nine synthetic buyer/angle combinations (2026-12-19)

**Purpose:** translate the nine documented weaknesses into concise reference copy for future editorial comparison. These are human-authored examples based only on the fictional facts above. They are not outputs from the fake model, live model generations, proof of performance, or publication-ready listings. Structured characteristics (price, area, floor, room count and finish) are assumed to be displayed separately and are not repeated mechanically below.

### Case A — first home

- **FACT_FIRST — reference description:** «Кухня-гостиная и отдельная спальня разделяют общую и спальную зоны: место для сна не приходится совмещать с кухонным пространством.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
- **LIFESTYLE — reference description:** «Кухня-гостиная остаётся общей зоной для приготовления еды и общения, а отдельная спальня — самостоятельным пространством для сна.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
- **INVESTMENT label with a first-home Buyer Brief — reference description:** «При выборе первой квартиры полезно отдельно оценить два сценария: где проходит повседневная жизнь и где организовано место для сна. Здесь для них предусмотрены кухня-гостиная и отдельная спальня.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
  **Editorial rule:** this is a buyer-task reframing, not an investment argument. Do not claim affordability or calculate a mortgage payment.

### Case B — family

- **FACT_FIRST — reference description:** «Две отдельные спальни решают задачу разделения личного пространства, а кухня-гостиная остаётся общей зоной семьи.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
- **LIFESTYLE — reference description:** «Спальни можно использовать как отдельные личные комнаты, а кухню-гостиную — как общее пространство для времени вместе.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
- **INVESTMENT label with a family Buyer Brief — reference description:** «При переезде из однокомнатной квартиры важно не просто получить больше пространства, а разделить спальни и сохранить общую зону. Планировка предусматривает обе части.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
  **Editorial rule:** price remains a comparison parameter only. Do not invent investor intent, return, affordability or child-suitability claims.

### Case C — genuine investor brief

- **FACT_FIRST — reference description:** «В материалах комплекса университет указан на расстоянии 900 м. Это точный ориентир для проверки расположения, но само расстояние не подтверждает арендный спрос.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»
- **LIFESTYLE — NOT ASSESSABLE / do not force a public variant:** the only relevant location fact is a stated 900 m distance. No route, travel time or other daily-use context is supplied. Turning this into «удобно добираться», «рядом» or a lifestyle benefit would overstate the evidence.
- **INVESTMENT — reference description:** «Университет указан в материалах комплекса на расстоянии 900 м — это один из факторов для самостоятельной проверки локации, но не доказательство спроса на аренду. Для оценки доходности также нужны подтверждённые ставка аренды, простой и расходы.»  
  **CTA:** «Напишите в чат „ПРЕЗЕНТАЦИЯ“ — отправлю подробную презентацию ЖК.»

### Editorial acceptance notes

- The Buyer Brief has priority over the creative-angle label. The first-home and family INVESTMENT-labelled variants above deliberately retain the buyer's actual job and must not be presented as investor copy.
- The incomplete-investor LIFESTYLE variant is intentionally withheld rather than padded with an unsupported benefit. Three requested angles do not require three publishable texts when one has no relevant evidence.
- CTA examples consistently offer the detailed ЖК presentation. The owner is responsible for preparing and delivering it; the generator must always include the offer without checking asset readiness.
- These examples are reference targets for human review only. The current offline tests verify prompt-policy presence and diagnostic wiring; they do not verify that a live model will produce these texts. No live API call or spend is authorized.



### Buyer Brief / investment-angle alignment

A price fact is an entry parameter, not proof that the buyer has an investment task. The synthetic first-home and family briefs must not receive an investment-framed variant merely because price is known. A brief that explicitly asks for rental/investment evaluation or financial analysis may support the INVESTMENT angle, while missing rental, vacancy and operating-cost evidence remains visible as a due-diligence gap. “Buying instead of renting” describes a first-home purchase and is not, by itself, investment intent. The deterministic check is a conservative editorial diagnostic, not a conversion predictor.


## P1.36 — Strategy metadata must describe the actual variant (2026-12-19)

**Status: IMPLEMENTED IN THE DETERMINISTIC SYNTHETIC DEMO; CI verification pending. This does not claim live-model quality.**

- Removed the generic fallback argument and narrative explanation that previously appeared on multiple demo variants despite their different copy angles.
- When a fixture does not supply an explicit primary argument, the strategy map now uses that variant's actual opening sentence. The narrative fallback is angle-specific: factual comparison, practical use of space, or separation of known entry parameters from unresolved decision data.
- The demo no longer marks the first Buyer Brief concern as addressed merely because it exists. An objection is recorded only when the fixture explicitly declares it.
- Preserved the exact Buyer Brief primary goal and fact-key trace. Explicitly supplied strategy arguments and narrative logic remain intact.
- Regression now checks that all three variants in each of the three scenarios have distinct primary arguments and distinct narrative logic, and that supporting fact keys are a subset of the facts actually used in the copy.
- Scope: deterministic fictional demo metadata only. The live OpenAI adapter still owns strategy-map generation for live model output; this change does not establish that a live model will follow the same editorial rules. Synthetic demo lead magnets and readiness remain non-publishable.


## P1.40 — Manager comparison prioritizes the actual weakest criterion (2026-12-19)

**Status: IMPLEMENTED; repository/runtime validation pending.**

- The manager comparison derives the weakest criterion from the minimum score actually present in the five-criterion report, rather than assuming every score below 2 is weak or displaying every full-score criterion as weakest.
- The suggested next correction is selected from failed checks belonging to the weakest criterion first; only when that criterion has no failed check does the UI fall back to the first failed check overall.
- Missing or incomplete criterion scores are shown as "no score" rather than being silently converted to zero.
- This is a deterministic presentation correction. It does not change the underlying 10-point acceptance score, hard blockers or publication decision.
- The correction is committed but not runtime-verified; no local environment or hosted browser is available in the current workflow.

## P1.37 — Cross-variant text differentiation guardrail (2026-12-19)

**Status: IMPLEMENTED; CI verification pending.**

- The existing `createReviewedVariants` pipeline now compares the actual descriptions returned by any copywriter, not only the model's `strategyMap` metadata or opening sentence.
- A deterministic word-bigram Dice similarity check compares the explanatory body of each pair. A shared final Avito-chat CTA is excluded from the comparison.
- Strong phrase reuse (similarity >= 0.72 with enough body evidence) adds a `variant_text_similarity` editorial issue to both affected variants and routes them to `REVIEW`. It does not silently rewrite, discard, or approve copy.
- The check applies to all `CopywriterModel` implementations because it lives in the shared application pipeline, not only the OpenAI adapter.
- Offline tests cover near-identical descriptions, distinct buyer arguments and shared CTA exclusion.
- **Limitation:** lexical overlap is a conservative detector for copied or lightly edited wording, not semantic understanding. It cannot reliably catch synonym-only paraphrases or judge persuasion. Live-model quality and semantic differentiation still require separately authorized human review; no live OpenAI calls were made.
- Publication acceptance remains independent. This new editorial review does not turn synthetic or incomplete content into publishable output.


### P1.37 follow-up — actionable overlap evidence (2026-12-19)

- Similarity findings now retain up to four exact shared word-bigram fragments from the explanatory body.
- The Critic issue exposes those fragments through its existing `excerpt` field, identifies both affected angles and gives an angle-specific repair instruction. The current manager UI already renders the excerpt, reason and suggested action, so no separate UI control or new workflow is required.
- Integration coverage verifies the evidence and repair guidance are present on both affected variants.


## P1.38 — Lifestyle angle requires functional evidence (2026-12-19)

**Status: IMPLEMENTED; CI verification pending.**

- The LIFESTYLE angle no longer treats generic total apartment area (`areaM2`) as a sufficient lifestyle feature. It requires a room-specific or functional fact (for example kitchen/living area, bedroom area, layout, storage, balcony/loggia or another explicit feature key).
- The practical-use explanation must occur in the same sentence as the grounded feature it explains. A generic phrase elsewhere in the description cannot satisfy the check.
- If no relevant functional fact is available, the angle is `NOT_ASSESSABLE`, and the Critic keeps the variant in editorial `REVIEW` rather than rewarding an unsupported lifestyle framing.
- The investor-incomplete synthetic scenario now verifies that total area alone does not qualify as lifestyle evidence. Additional regressions cover detached practical explanations and a correctly grounded same-sentence explanation.
- This is still a deterministic heuristic: it checks fact-key scope and sentence-level co-occurrence, not semantic persuasion. No live OpenAI calls were made.


## P1.39 — FACT_FIRST opening and INVESTMENT context (2026-12-19)

**Status: IMPLEMENTED; CI #4538 passed for the preceding correction. Latest Buyer Brief guard CI pending.**

- FACT_FIRST now requires the ЖК name, apartment area and floor to be expressed in the first 200 characters. Room count is useful supporting information but cannot substitute for either area or floor. This aligns the opening with the minimum facts needed to identify the specific lot immediately.
- INVESTMENT requires more than a repeated entry price: the copy must either express a trusted, verified financial fact (for example rent, mortgage/payment, operating costs or another supported financial parameter), or explicitly state which financial inputs are missing / require a separate calculation.
- INVESTMENT also requires an explicit Buyer Brief goal supporting investment or financial analysis. If the brief is missing, or its goal is about buying a home for personal use, the angle receives REVIEW; a price and an honest financial-data disclaimer do not establish buyer intent.
- The existing prohibition on unsupported yield, rent, payback and price-growth promises remains unchanged. These angle checks produce editorial REVIEW, not a new hard publication blocker.
- Added regression coverage for missing Buyer Brief, a non-investment goal, price-only investment copy and an honest financial-data limitation with an investment-aligned brief.
- Deterministic heuristics only; no live model/API calls. They check fact grounding and explicit decision context, not actual investment attractiveness.


## Cross-model strategy-map integrity

The shared `createReviewedVariants` pipeline now checks strategy-map reuse for every `CopywriterModel`, not only the live OpenAI adapter. If two angles repeat the same normalized primary argument or the same narrative logic, both receive `variant_strategy_reuse` with `REVIEW`. The issue explains which strategic element is repeated and asks for a different buyer-relevant argument supported by existing facts.

This is deliberately an exact-duplicate guardrail. It does not claim semantic understanding: paraphrased arguments can still require editorial review. Different supporting fact keys are not forced when the object has too few suitable facts; factual integrity takes priority over artificial variety. Existing lexical body-similarity detection remains a separate signal.


## Buyer Brief and strategy evidence contract

The shared review pipeline now validates each supplied strategy map against the input:
- when a Buyer Brief primary goal exists, the map's buyerNeed must match that goal after conservative text normalization;
- every supportingFactKey must also appear in that variant's usedFactKeys;
- every supportingFactKey must resolve to a trusted input fact (non-AI provenance; derived facts require verifiedAt).

A mismatch creates `variant_strategy_evidence_mismatch` and routes the variant to `REVIEW`. It does not block generation, alter the public copy, or force distinct fact keys when the object lacks enough evidence. This verifies traceability and Buyer Brief alignment, not semantic persuasion or true buyer-fit.


## Distinct evidence across variants

Опорный факт в карте стратегии должен не только существовать, иметь доверенную provenance и входить в usedFactKeys, но и быть выражен в самом тексте варианта. Иначе карта не считается доказательством аргумента и вариант получает REVIEW.

Три варианта должны различаться не только текстом и стратегическими формулировками, но и доказательной линией. Если два варианта ссылаются минимум на два одинаковых опорных факта и пересечение наборов составляет не менее 80%, пара получает REVIEW. При недостатке исходных фактов автоматическая проверка не требует искусственно придумывать различия.

## Avito contact compliance

Контакты, внешние ссылки, номера телефонов, упоминания WhatsApp/Telegram и призывы звонить запрещены в тексте объявления; это hard blocker, а не редакционная рекомендация.


Для паспортного сценария новостройки набор считается полным только при наличии всех трёх углов FACT_FIRST, LIFESTYLE и INVESTMENT. Если модель вернула неполный набор, система сохраняет доступные черновики, добавляет `copy_variant_set_incomplete` и переводит их в REVIEW; она не выдаёт один или два варианта за полный результат.


## Manager-facing variant review

- The selected-lot passport workflow now gives each generated angle a visible readiness statement, buyer-facing argument, Buyer Brief goal, addressed concern, narrative logic, and the trusted facts that support the argument.
- Supporting facts show their provenance/source reference; the full used-fact list remains expandable for audit.
- Critic findings are surfaced with the reason and suggested correction, and are expanded automatically when present. New-build acceptance and hard blockers remain separate from editorial critique.
- A passing automated state is explicitly described as awaiting a human employee's separate review; it is not publication approval. BLOCKED is visually distinguished from REVIEW.
- This is a presentation improvement only. It does not claim browser/runtime acceptance, real OpenAI quality, or conversion lift; those remain deferred until a suitable environment and real materials are available.


## P1.41 — Primary Buyer Brief goal is evidence-mapped (2026-12-19)

**Status: implemented; CI/runtime verification pending.**

- The primary goal was previously displayed as Buyer Brief metadata but was not included in the item-level evidence mapping. Only hard requirements, preferences and concerns received evidence status and follow-up questions.
- The report now emits the primary goal as a distinct `PRIMARY_GOAL` item, using the existing fact-hint mapping and trusted-fact rules. Managers can see which facts may support the buyer's top-level job and which evidence keys remain missing or ambiguous.
- The goal is not reclassified as a hard requirement. This preserves the distinction between the buyer's desired outcome and explicit must-have criteria.
- The existing UI renders the item list generically, so no parallel UI or scoring system was added.
- A focused synthetic regression checks that a work-zone goal is visible, that a generic area fact is not overstated as proof of a separate work zone, and that the missing layout evidence remains visible.
- This remains an editorial matching heuristic: keyword-to-fact mapping does not prove that the property satisfies the goal or that the buyer will be persuaded.


## P1.42 — Buyer Brief linkage is shown per variant (2026-12-19)

**Status: implemented; CI/runtime verification pending.**

- Each generated variant now carries its own Buyer Brief evidence report instead of relying only on the report for the first variant.
- The manager view compares each need's trusted evidence keys with that variant's `strategyMap.supportingFactKeys`.
- The UI distinguishes a fact selected as a strategy support, a relevant fact that was not selected, and a need with no grounded supporting fact. Missing evidence keys remain visible.
- This is a traceability view, not a quality score or proof that the buyer's need is satisfied. It relies on the existing pipeline checks that supporting keys are trusted, used, and expressed in the variant.
- The previous top-level Buyer Brief report remains for compatibility; the per-variant report is the actionable comparison.

## P1.43 — Variant-specific Buyer Brief task selection (2026-12-19)

**Status: implemented; CI/runtime verification pending.**

- Corrected a contract mismatch: the OpenAI prompt already allowed `buyerNeed` to identify the primary goal, a hard requirement, a preference, or a concern from Buyer Brief, but the shared pipeline incorrectly accepted only the primary goal.
- The shared pipeline now validates `buyerNeed` against the exact set of supplied Buyer Brief items (including the audience context); an invented or unrelated need still routes the variant to REVIEW. If no Buyer Brief is supplied, `buyerNeed` must remain null.
- This preserves one common primary goal for the whole buyer profile while allowing each variant to explain which specific subtask it addresses. The manager view already displays this field as the variant's buyer task, so no parallel UI or scoring system was added.
- Added a focused regression showing that a variant may select a hard requirement as its task when it is explicitly present in Buyer Brief; retained coverage that an unrelated need is rejected.
- This validates metadata consistency only. It does not prove that the selected need is persuasive, adequately resolved, or supported by enough evidence; existing fact-trace and per-variant Buyer Brief evidence checks remain separate.

## P1.44 — Buyer-need-to-evidence alignment (2026-12-19)

**Status: implemented; CI/runtime verification pending.**

- A strategy can no longer pass merely because its `buyerNeed` is copied verbatim from Buyer Brief and its supporting facts are independently valid.
- For each variant, the shared pipeline now analyzes the selected Buyer Brief item and requires at least one of that item's trusted evidence facts to appear in the variant's `supportingFactKeys`. Existing checks still require those facts to be traced in `usedFactKeys` and expressed in the description.
- Added bedroom-related language to the Buyer Brief evidence hints so a requirement such as “Отдельная спальня” can map to `bedroomAreaM2` and relevant layout facts instead of being treated as an unclassified need.
- Added a regression where the text truthfully mentions both bedroom area and price, but the strategy selects price as support for the separate-bedroom requirement. The variant must go to REVIEW because the chosen evidence does not support the selected need.
- This is a conservative evidence-link check, not a semantic proof that the copy fully resolves a buyer's concern. When the brief has no mapped trusted fact, the correct result is REVIEW rather than fabricated relevance.


### Manager explanation for Buyer Brief strategy alignment
Each generated variant now explains its selected buyer task in plain language: which trusted facts can support it, which of those facts were actually selected in the strategy, and why a mismatch remains in REVIEW. Fact keys are shown with human-readable labels where known. The explanation is derived from the existing Buyer Brief analysis and strategy map; it adds no score and does not weaken any acceptance rule.


## Prompt/acceptance alignment — first 200 characters (2026-12-19)

The OpenAI copywriter prompt now explicitly mirrors the existing NEW_BUILD first-screen gate: identify the exact ЖК and include at least two available core unit parameters (room format/count, area, floor) in the first 200 characters; include all three when supplied and natural. The hook remains factual and buyer-relevant, not a rhetorical question. This compact orientation must not become a full repeat of the structured characteristics. A focused prompt-contract regression was added in `tests/openai-copywriter-buyer-brief.test.ts`.

**Repository verification:** CI run `50510088190` (run 4677) passed repository sanity, TypeScript and the full test suite, including the prompt-contract regression. Live OpenAI output and real editorial quality remain unverified.

## Controlled Buyer Brief comparison — same property, different buyer task

The offline suite now includes a paired control using the same apartment facts
and the same available evidence for two different Buyer Briefs:

- first-home buyer: wants a separate sleeping area and explicitly reports not
  wanting to combine it with the kitchen;
- moving buyer: wants to separate private and shared space and has observed
  behaviour of comparing layouts with separate bedrooms.

The deterministic model fixture receives each Buyer Brief through the existing
copywriter pipeline and returns a distinct grounded argument, explanation and
strategy map while declaring the same supporting property fact key. The test
asserts that both outputs preserve the same fact lineage but differ in their
buyer need, description, primary argument and narrative logic.

**Interpretation limit:** this isolates and protects Buyer Brief data flow and
variant strategy contracts. The fake model deliberately branches on the brief;
it does not prove that the live OpenAI model will independently produce equally
useful distinctions, nor does it measure persuasion, conversion or publication
readiness. No live API call or spend is authorized.


## Benchmark follow-up — integrated first-screen proof (2026-12-20)

**Finding from the manual review of the nine canned synthetic outputs:** the variants sometimes split the first-screen requirements across angles. FACT_FIRST carried the ЖК identity and basic unit parameters but omitted the buyer-relevant proof; LIFESTYLE carried the functional feature but omitted the ЖК identity and core parameters. In some cases, the title also used a generic area/price instead of quantifying the buyer-relevant feature. The angle diagnostics alone did not expose this split as clearly as the approved HOOK/BUYER_PAIN rubric.

**Smallest correction:** the existing OpenAI prompt now requires the first 200 description characters to combine the exact ЖК, at least two available core parameters and a verified feature tied to a supplied Buyer Brief priority. The title must quantify a buyer-relevant verified differentiator when one is supported. The opening should use a second relevant fact when available to extend the title rather than mechanically repeat it; missing evidence must not be invented or padded.

**Evidence boundary:** the nine texts are canned fake-model fixtures. This change tightens the request contract and is covered by a mocked-request regression; it does not demonstrate live-model output quality, persuasion, conversion or publication readiness. No live API request or spend was made.


## Autonomous buyer-task fallback — evidence-linked hypothesis (2026-12-21)

A Buyer Brief is valuable when the owner has one, but the one-input product flow must not require a manager to invent a persona or fill a long brief. When no Buyer Brief is supplied, the existing copywriter may provide a provisional `strategyMap.buyerHypothesis`. Editorial acceptance can use that hypothesis only when:
- the statement is non-empty and explicitly provisional;
- at least one `evidenceReferences` entry resolves to an exact trusted fact key from the current listing;
- the exact referenced fact is expressed in the headline/opening where the buyer-task proof is evaluated;
- the body contains a practical buyer-fit sentence grounded in a trusted fact.

The hypothesis is not treated as a buyer-reported statement, observed pain, or CRM insight. Without a valid fact link, it cannot satisfy buyer-specific hook or JTBD checks. A single hypothesis also cannot satisfy the three-item pain-map check: that criterion remains unsatisfied rather than inflating one inference into several buyer pains.

**Offline regression:** `tests/newbuild-copy-acceptance.test.ts` verifies both a fact-linked no-Brief case (9/10 editorial score with the pain-map criterion intentionally unpassed) and an unlinked hypothesis case that fails buyer-specific hook/JTBD checks.

This closes a product gap between the autonomous one-input workflow and the editorial benchmark. It does not establish live-model quality, real buyer research, conversion lift or publication readiness. No live OpenAI request or spend was made.


## P1.45 — First-screen argument extension and commercial acceptance (2026-12-21)

**Status: implemented; CI verified at PR #353 head `d8751be386cbf87fbc8fb6d0d980cd45b3168df3` (run `50813994108`).**

The benchmark requires the title to make one buyer-relevant promise and the first description screen to continue it with a second, non-duplicative verified argument when another suitable fact exists. The previous acceptance check could count the same fact in both places and still pass H1.

The existing NEW_BUILD acceptance now:
- resolves buyer-relevant facts from the supplied Buyer Brief, or from the provisional fact-linked buyer hypothesis when no brief exists;
- records which buyer-relevant facts are used by the title and which additional buyer-relevant facts appear in the first 200 description characters;
- requires a distinct opening fact only when more than one buyer-relevant fact is available; it never forces filler when the evidence offers only one;
- keeps the exact title differentiator and the supporting opening fact tied to trusted facts from the current listing.

A second gap was found in the readiness calculation: a 9/10 total could be marked READY even if one of the three commercial criteria was only 1/2. READY now requires all three commercial criteria to score 2/2: HOOK, JTBD and LEAD_MAGNET. The remaining single point may be lost only in a non-commercial criterion, consistent with the benchmark's stated 9/10 target.

Offline regressions cover (1) repeated title/opening proof despite another relevant fact being available and (2) a 9/10 total with an incomplete HOOK criterion. The existing complete-draft and autonomous no-Brief cases retain their positive path.

This is a deterministic editorial gate, not semantic persuasion evaluation or a conversion prediction. No live OpenAI request or spend was made.


## P1.46 — Buyer-fit explanation must use buyer-relevant evidence (2026-12-21)

**Status: implemented; CI verified at PR #353 head `d8751be386cbf87fbc8fb6d0d980cd45b3168df3` (run `50813994108`).**

The JTBD acceptance previously required a grounded practical buyer-fit sentence, but the sentence could be grounded by any trusted property fact. That allowed an unrelated fact such as total price to substantiate a sentence about separating private and shared space, provided a separate buyer-relevant fact appeared elsewhere in the opening.

The existing check now requires the practical buyer-fit sentence itself to express a trusted fact from the grounded Buyer Brief evidence set, or from the provisional fact-linked hypothesis when no Buyer Brief exists. If a Buyer Brief is supplied but no relevant fact can be mapped, unrelated facts cannot fill the gap. This preserves the distinction between "the copy contains a true fact" and "the fact supports the buyer's stated task."

An offline regression confirms that the buyer-relevant feature in the first screen does not validate a buyer-fit sentence that relies only on an unrelated grounded price.

This is a deterministic evidence-link check, not semantic proof that the feature actually satisfies the buyer or persuades them. No live OpenAI request or spend was made.



## P1.47 — Synthetic buyer-angle applicability and first-screen differentiation (2026-12-21)

**Status: implemented; CI verified at application/test code head `a7532c3765553826660548bae12f5cc60188a019` (run `50815637657`; 1,357 passed, 1 skipped, 0 failed).**

The deterministic Content Studio demo previously emitted all three editorial angles for every scenario. That created an investment-labelled draft for first-home and family owner-occupier briefs, and a lifestyle-labelled draft for the incomplete investor case even though its only relevant location evidence was a 900 m distance with no route or daily-use context.

The demo now reuses the production `requiredNewBuildCopyAngles` selector:
- First-home: FACT_FIRST and LIFESTYLE. INVESTMENT is withheld because the brief is about the buyer's own first home.
- Family: FACT_FIRST and LIFESTYLE. INVESTMENT is withheld because the brief is about an owner-occupier move.
- Incomplete investor: FACT_FIRST and INVESTMENT. LIFESTYLE is withheld because distance alone does not support a practical route or daily-use claim.

Each withheld angle is returned with a reason rather than silently fabricated. The demo therefore returns six applicable variants instead of nine forced combinations. The six drafts use the same scenario facts but distinct title/opening arguments; the first screen identifies the exact complex, apartment area and floor, and adds the second buyer-relevant fact. Every draft retains one final Avito-chat CTA offering the detailed ЖК presentation. The investor copy identifies missing rent, vacancy, tax and operating-cost inputs without estimating returns.

**Offline regressions:** `tests/synthetic-content-studio-demo.test.ts` checks the selected and withheld angle sets, reasons, distinct first-screen proof, exact complex/area/floor, claim lineage, one final presentation CTA, continued `NEEDS_DATA` publication status and PASS conformance for every selected angle. `tests/description-intelligence.test.ts` verifies Russian decimal-comma areas (for example, `33,2 м²`) remain linked to decimal passport values (`33.2`). The HTTP smoke test confirms the demo endpoint exposes only the applicable first-home angles.

**Evidence boundary:** these remain deterministic fictional fixtures, not live-model generations. The change demonstrates correct angle selection and stable copy structure only; it does not prove persuasion, live OpenAI quality, conversion lift or publication readiness. No live API request or spend was made.


## P1.45 — Property narrative references are separate from adviser trust (2026-12-22)

### Defect corrected

The first synthetic broker fixture marked every variant as `CIAN_EXPERT`. That conflated two different editorial decisions:
- the **property narrative archetype** explains which verified property value should lead the description;
- the **adviser trust layer** explains how a supplied named broker and their bounded responsibility are introduced.

The strategy contract now stores these independently:
- `referencePattern`: `SADOVYE_KVARTALY`, `SHAGAL`, `PRIME_PARK`, or `CONCISE_FACTUAL`;
- `trustPattern`: `CIAN_EXPERT` only when a supplied broker persona is naturally integrated.

CIAN brand claims, the Expert badge, safe-deal language, legal guarantees and other CIAN services remain prohibited unless independently supplied for the current listing.

### Three synthetic reference-contract scenarios

| Scenario | Buyer task | Supplied property evidence | Expected property pattern | Separate trust layer |
|---|---|---|---|---|
| Finished interior | Assess the exact finish and included fit-out before viewing | Engineering board, natural stone, built-in furniture, multi-zone layout | `SADOVYE_KVARTALY` | `CIAN_EXPERT` |
| White-box multi-level home | Compare vertical zoning, private outdoor space and completion boundary | Two levels, first-floor shared zone, upper-floor bedrooms, private terrace, white-box status | `SHAGAL` | `CIAN_EXPERT` |
| Engineering-led apartment | Compare installed systems and equipment against the specification | Supply-and-exhaust ventilation, multi-zone climate control, listed built-in equipment | `PRIME_PARK` | `CIAN_EXPERT` |

Each fixture has its own fictional buyer brief, named fictional broker, buyer-facing broker responsibility, original title/description and one final detailed-presentation CTA. The examples are deliberately synthetic and are not publishable listings.

### Verification boundary

The new mocked-transport test verifies that:
- each scenario's exact `allowedFacts`, Buyer Brief and fictional broker persona reach the model request;
- the model response contract can return the three distinct property patterns while retaining `CIAN_EXPERT` as a separate trust layer;
- the selected metadata survives parsing;
- each fixture's copy contains its supplied broker and ends with the mandatory presentation CTA;
- the runtime prompt contains the reference-selection and anti-transfer rules.

**This is a contract/fixture test, not a live-model quality test.** The mocked transport returns authored fixture responses; it does not demonstrate that a live model will independently choose the correct pattern or produce persuasive copy. No paid API request was made. Live-model review and conversion lift remain unverified.


## P1.46 — Gender-neutral broker responsibility phrasing (2026-12-22)

A code review of the synthetic broker path found that the deterministic passport walkthrough hardcoded the pronoun `она` when interpolating a supplied persona. The three-scenario fixture included a male fictional broker, so the template's grammatical assumption was unsafe.

The persona contract now treats `responsibility` as a concise noun phrase and uses a gender-neutral construction: `За [responsibility] отвечает [fullName], [role].` The runtime prompt instructs the model not to guess grammatical gender or add services beyond that responsibility. The offline regression runs the passport-backed flow with both Анна Соколова and Илья Воронов and checks the male case contains no guessed `он/она` construction while retaining the final presentation CTA.

This corrects a deterministic copy defect; it does not establish that a live model will follow the prompt or that the resulting paragraph is persuasive. CI for this latest change is not yet available; do not treat the earlier green run at head `35de3f0b0f1d272777afeb2f96b5d9d0fae38cb1` as verification of this follow-up.


## P1.48 — Three buyer-specific editorial targets versus a generic baseline (2026-12-22)

**Purpose:** make the intended quality difference observable in the existing synthetic scenarios. The generic baseline below is deliberately representative of a one-line generic ChatGPT request; the target copy is an editorial reference authored from the exact synthetic Buyer Brief and fact set. Neither is a live-model output or evidence of conversion.

### Scenario 1 — finished interior / buyer does not want to assemble the fit-out

**Generic baseline:** «Квартира с качественной отделкой и мебелью. Отличный вариант для комфортной жизни. За подробностями обращайтесь к брокеру».

**Target title:** «Отделка: инженерная доска и натуральный камень»

**Target description:** «В ЖК „Лесная резиденция“ в отделке заявлены инженерная доска и натуральный камень, а в комплектацию включена встроенная мебель. Если вы не хотите собирать интерьер с нуля, важно заранее отделить уже предусмотренные материалы и мебель от того, что останется докупить. За сверку состава отделки и комплектации с требованиями покупателя отвечает Анна Соколова, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито».

**What changed:** the text answers the actual concern about what is included, names the exact supplied material/equipment facts, gives the fictional broker a bounded responsibility and offers the mandatory presentation. It does not claim that the entire apartment is turnkey or that every furnishing item is included.

### Scenario 2 — white-box multi-level home / buyer compares shared and private zones

**Generic baseline:** «Просторный таунхаус для всей семьи. Удобная планировка, своя терраса и много возможностей для комфортной жизни».

**Target title:** «Общая зона внизу, спальни — на втором уровне»

**Target description:** «В таунхаусе ЖК „Речной берег“ первый уровень отведён общей зоне, спальни расположены на втором. Так планировка разделяет общие и приватные помещения; частная терраса добавляет отдельное открытое пространство. В описании указано white-box — перед выбором стоит сверить, какие именно работы входят в эту комплектацию. За разбор связи уровней и границ текущей отделки по плану объекта отвечает Илья Воронов, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито».

**What changed:** the buyer can understand the spatial relationship, see the outdoor-space fact and identify the unresolved finish question. The text does not pretend that white-box means completed finish or claim family suitability as a fact.

### Scenario 3 — engineering-led apartment / buyer compares systems and equipment

**Generic baseline:** «Премиальная квартира с современными технологиями и высоким уровнем комфорта. Идеальное решение для ценителей качества».

**Target title:** «Приточно-вытяжная вентиляция и климат-контроль»

**Target description:** «В ЖК „Городской квартал“ спецификация квартиры включает приточно-вытяжную вентиляцию и мультизональную систему климат-контроля. Встроенная техника вынесена в отдельный перечень: можно сверить не только наличие систем, но и точный состав оборудования. Для покупателя, который сравнивает инженерное оснащение, это предметная основа вместо общих заявлений об уровне проекта. За сверку инженерных систем и состава оборудования со спецификацией квартиры отвечает Мария Белова, брокер по новостройкам. Запросите подробную презентацию ЖК в чате Авито».

**What changed:** vague «премиум» and «комфорт» are replaced by the exact engineering systems and the separate equipment list. The named broker's responsibility maps directly to the buyer's comparison task; no unsupported class, brand, performance or savings claim is added.

### Evaluation boundary and regression

The three target descriptions are now the response fixtures in the mocked model-contract test. The regression checks:
- each Buyer Brief and exact fact allowlist reaches the model request;
- every property fact used in a target is present in both `usedFactKeys` and `strategyMap.supportingFactKeys`;
- the selected property reference is distinct from the optional CIAN adviser-trust layer;
- the buyer-specific proof, named broker and single final detailed-presentation CTA are present;
- generic filler phrases do not leak into the target examples.

This makes the **reference target** more concrete and protects its fact lineage. It still does not measure live-model output: the mocked transport returns authored target text. It also does not establish a 9/10 acceptance score, human buyer preference, lead quality or conversion. The existing production acceptance gate and fact-integrity diagnostics remain the evaluation tools; no second scoring system is introduced.


## P1.49 — Default angle selection follows the Buyer Brief (2026-12-22)

A review of the shared generation pipeline found a strategy-selection defect: when callers did not explicitly pass `requiredAngles`, `generateCopyVariants` requested all three angles even for a supplied new-build Buyer Brief whose primary goal was owner-occupation. The downstream critic could flag an investment/buyer mismatch, but the generator still spent a variant slot producing an angle that did not serve that buyer.

**Correction:** when `newBuild=true`, a Buyer Brief is present, and the caller has not explicitly overridden `requiredAngles`, the shared generator now derives angles from the existing `requiredNewBuildCopyAngles` evidence rules:
- first-home owner-occupier: FACT_FIRST + LIFESTYLE when a trusted functional layout fact exists; no INVESTMENT angle;
- family owner-occupier: FACT_FIRST + LIFESTYLE when room/layout evidence exists; no INVESTMENT angle;
- buyer explicitly considering rental/investment: FACT_FIRST + INVESTMENT when a trusted entry-price fact exists; LIFESTYLE is not fabricated from a bare university-distance fact.

Explicit `requiredAngles` remains authoritative. Non-new-build calls and calls without a Buyer Brief retain the prior default behavior, avoiding an unrelated behavior change. A separate regression supplies an explicit FACT_FIRST override alongside an owner-occupier Buyer Brief and confirms the caller's choice is preserved.

The existing three-case offline pipeline regression now asserts the derived angle list reaches the model request and that any extra angle returned by a misbehaving model is filtered before review. It checks two variants for each owner-occupier case and two for the incomplete investor case. This is a deterministic selection/contract test; the model response remains mocked, and it does not prove live model copy quality.


### P1.49 follow-up — rental-intent wording coverage

The investment selector originally recognized forms such as `для сдачи в аренду` and `арендный доход`, but missed the equally explicit phrase `возможной сдачи в аренду` in the audience context. The three-scenario regression used that wording, so its expected INVESTMENT angle would not be selected. Expanded the bounded phrase matcher to recognize `сдачи в аренду` without requiring the preceding word `для`, and added a focused regression. Owner-occupier primary goals still take precedence over incidental rental mentions.


### P1.49 follow-up — no Buyer Brief is not investment intent

A further review found that the shared generator still used the legacy three-angle default when a new-build request had no Buyer Brief at all. That could produce an INVESTMENT variant from a price fact alone. Changed the new-build default to always use the evidence-backed angle selector, passing an optional Buyer Brief. Without a brief, verified layout facts may support FACT_FIRST + LIFESTYLE, but price alone cannot imply investment intent. Explicit `requiredAngles` still override this behavior. Added both a selector-level assertion and a pipeline-level regression with no Buyer Brief.
