# Lead-magnet system for real-estate listings

**Purpose:** choose, validate and deliver a useful buyer outcome that earns a relevant conversation. A lead magnet is not automatically a PDF, presentation or file. It can be a verified selection, comparison, calculation, plan, video, map or a bounded expert service.

This workflow is shared by copywriting and CTA. It is currently optimized for the Avito chat journey. Other marketplaces may use different delivery and contact mechanics; those must be checked against each platform's current official rules and actual operating data.

## 1. Definition: buyer outcome, not a file

A lead magnet must solve one specific buyer task at the buyer's current decision stage. Describe it as:

**Buyer question → useful result → evidence/data needed → delivery format → next optional step.**

Examples:
- “Which apartments fit my budget?” → a dated shortlist of currently available lots with prices and key parameters.
- “Can I fit our family into this layout?” → a dimensioned plan and a concise room-use explanation.
- “What will the payment be?” → a preliminary calculation with explicit bank/program assumptions and eligibility caveats.
- “How does this project compare?” → a fair, like-for-like comparison with dated sources.
- “What is actually around the building?” → a map with named, verified facilities and clearly defined routes/distances.

A generic brochure or presentation is not automatically a strong magnet. The system should use the attached project context to explain its concrete buyer value for the exact object or project.

### Current MVP selection rule — owner decision

For NEW_BUILD, the system automatically selects one concrete buyer benefit in this order:
1. Detailed ЖК presentation or an evidence-based catalogue of Voronezh developers.
2. The best currently available mortgage comparison/calculation, once its live data is connected.
3. Real viewing booking, once an actual schedule and fulfilment process is connected.

The manager does not choose offers or run A/B tests. In the current MVP, a presentation attached to the exact passport scope with a concise buyer-benefit description is sufficient; no separate passport approval, rights-confirmation form, owner assignment or delivery SLA is required. The model may use attached project context to express why the presentation is useful, but must not invent its contents or promise a delivery time. If no qualifying offer is attached, omit the lead magnet or use a truthful ordinary chat CTA. Never block generation, editing, saving or export.



## 2. Distinguish a lead magnet from a commercial offer

Do not collapse all conversion mechanics into one category.

| Type | What it is | Examples | Additional control |
|---|---|---|---|
| Information asset | A prepared item that helps evaluate | Dimensioned plan, finish specification, project presentation, video, area map, cost checklist | File/version and scope; the owner is responsible for rights and freshness, without a separate system approval step in the MVP |
| Personalized result | Work performed for this buyer | Shortlist under budget, mortgage estimate, comparison, layout fit check | Inputs, data sources, calculation method, responsible operator |
| Expert interaction | A bounded service or experience | Call with mortgage specialist, approved viewing, transaction-stage explanation | Availability, scope, consent, schedule, SLA |
| Transaction incentive | A commercial condition that changes the deal | Reservation, price fixation, discount, trade-in benefit | Written current terms, eligibility, legal/financial approval; never imply availability without proof |

A reservation or price fixation is not merely a harmless lead magnet. It is a transaction commitment with conditions and potential legal/financial consequences. Treat it as an offer requiring separate approval, not as an ordinary free download.

## 3. Start with the buyer's job and readiness

Use the buyer's stated need when available. Otherwise, make a cautious hypothesis and offer the lowest-friction useful step. Do not infer personal characteristics or readiness from age, family status or other demographic stereotypes.

| Buyer stage / task | Main uncertainty | Suitable result |
|---|---|---|
| Early exploration | What should I look at? | Concise checklist, verified project facts, area overview |
| Budget discovery | What can I afford? | Shortlist under a stated budget; preliminary payment scenarios |
| Layout evaluation | Will the space work? | Dimensioned plan, room measurements, furniture/layout notes if supported |
| Project comparison | What are the real differences? | Like-for-like comparison of 2–3 projects/buildings/lots |
| Offer validation | What is available and on what terms now? | Dated availability/price check and written terms |
| High intent | Can I inspect or proceed? | Confirmed viewing/video slot, transaction steps, reservation terms if approved |
| Post-purchase | How do I accept/use the property? | Handover/acceptance checklist, after-sales guide |

Post-purchase material may be useful for nurture and service, but it is usually mismatched to a first-contact CTA from a person choosing a new-build apartment. Match the magnet to the current job.

## Owner-defined default offer order for NEW_BUILD

Use this hierarchy before consulting the broader buyer-outcome library below. It is the product owner's explicit choice, not a generic brainstorm:

1. Detailed presentation of the advertised ЖК or a current, evidence-based Voronezh developer catalogue.
2. Comparison/calculation of the best currently available mortgage offer for the buyer's evidenced situation.
3. Real viewing booking, only with confirmed property access, a responsible person and an actual time slot.

Select one offer only. The system chooses; the manager does not compare options or run A/B tests. The broader library below contains research candidates, not permission to invent extra default CTAs. A specific deliverable may be promised when its exact asset is attached to the passport and the buyer benefit is described. A delivery timeframe may be mentioned only if supplied. This is an optional offer-quality rule, not a prerequisite for creating or exporting the listing. Current MVP simplicity rule: a presentation is configured by attaching the exact passport artifact and describing what the buyer receives. No separate passport approval, owner confirmation, rights checklist or delivery SLA is required; the owner is responsible for choosing the asset. Catalogue, mortgage service and viewing booking remain future offers until their data/process sources are connected. Never guarantee mortgage approval or imply a viewing slot exists without confirmation.

## 4. Lead-magnet library by buyer outcome

### A. Inventory and budget fit

**Strong candidate:** a shortlist of 3–5 actually available lots under a stated budget, with price, area, room format, floor, building/phase and handover terms where relevant.

Required:
- current inventory source and checked timestamp;
- explicit filters and scope;
- each selected lot's identity and current availability;
- full price and price conditions, not a teaser amount presented as total cost;
- comparable fields across rows;
- responsible person who can refresh the selection.

Do not promise “3–5 options” until a real query shows that many suitable lots. If only one or two fit, say so. Do not fabricate “hidden” or “exclusive” inventory.

### B. Plan and spatial understanding

**Strong candidate:** exact-lot floor plan with dimensions and room labels, optionally accompanied by a concise explanation of how zones connect.

Required:
- exact building/section and LOT identity;
- correct plan revision and units;
- distinction between measured dimensions, declared area and illustrative furniture;
- no invented furniture fit or usable area;
- rights/permission to share the plan.

A plan without dimensions may still be useful, but do not describe it as a measured plan.

### C. Mortgage and purchase-cost calculation

**Strong candidate:** a transparent preliminary scenario, not a promise of approval or a “guaranteed low rate”.

Required for each calculation:
- calculation date;
- selected bank and program, where known;
- lot price and price basis;
- down payment and amount;
- term, rate and payment type;
- additional fees/insurance/conditions if included or excluded;
- eligibility assumptions and caveat that the bank makes the final decision;
- named calculator/operator and reproducible calculation record.

If the user has not supplied required inputs, ask only for the minimum needed to calculate. Never assume family-program eligibility, subsidy eligibility, bank approval or a particular rate. A range may be more honest than a single number when assumptions are uncertain.

### D. Like-for-like project comparison

**Strong candidate:** a table comparing the selected ЖК/building with 2–3 alternatives on criteria that matter to the buyer.

Possible criteria:
- price of comparable available lots;
- building/phase and commissioning vs key-transfer dates (keep them distinct);
- finish package;
- plan and area;
- parking and storage;
- verified transport/nearby facilities;
- documented purchase terms.

Required:
- same date window and comparable lot types;
- primary sources where available;
- explicit “not disclosed / not verified” cells instead of guesses;
- no selective omission of material disadvantages;
- no unsupported “best”, “cheapest” or ranking language.

If comparable alternatives cannot be verified, offer a narrower comparison rather than presenting an incomplete table as objective.

### E. Location and daily-life map

**Strong candidate:** a focused map for a stated buyer task, not a generic pin dump.

Possible contents:
- named schools, childcare, shops, parks, transit stops and healthcare;
- actual route mode and measurement date;
- walking/drive distances or times only when measured with a defined method;
- construction/road changes and planned facilities clearly separated from operating facilities.

Do not infer quality, school ranking, safety, commute convenience or availability from proximity alone. Map providers and source dates must be recorded.

### F. Finish, specification and additional costs

**Strong candidate:** exact finish specification or a transparent list of what is included and what the buyer may need to add.

Required:
- exact building/phase/lot applicability;
- current developer specification or approved document;
- distinction between “черновая”, “предчистовая”, “чистовая” and actual listed contents;
- planned vs installed status;
- separate estimates from confirmed contractual costs.

A “hidden costs” checklist can be a useful general educational asset, but do not claim that a particular cost applies to this buyer unless verified.

### G. Video and visual inspection

**Strong candidate:** dated footage of the exact apartment, showroom, building progress or approved visit route.

Required:
- exact subject and filming date;
- actual footage vs render/visualization clearly labeled;
- rights/permission;
- known limitations (sample unit, show apartment, construction site);
- safe and approved access if a visit is offered.

### H. Legal and transaction guidance

**Strong candidate:** a checklist of documents/questions or an explanation of the documented purchase process.

Required:
- clear educational scope, not a guarantee or substitute for legal advice;
- current source/version and qualified reviewer where necessary;
- exact distinction between general guidance and a legal conclusion about a specific contract.

### I. Reservation, price fixation, discount, trade-in

These are commercial incentives, not default lead magnets. Offer only when there is a current written program and exact terms:
- who grants it;
- eligible lots/buyers;
- duration and start/end date;
- required payment/documents;
- whether price is truly fixed and what can change;
- cancellation/refund terms;
- approval owner.

Never use “only today”, “last chance”, “fix the price for 3 days” or “free reservation” without a current, applicable, documented basis.

## 5. Prioritization: choose the best available magnet

Do not choose the most impressive-sounding item. Score candidates using a simple 0–2 diagnostic (not a conversion prediction):

1. **Buyer relevance:** does it solve the buyer's current question?
2. **Specificity:** is it tied to this exact lot/project and stated filters?
3. **Evidence quality:** are its facts sourced, scoped and current?
4. **Readiness:** does the asset/result already exist or can the team reliably produce it?
5. **Delivery ease:** can it be delivered in the promised channel and time?
6. **Decision value:** does it help compare, calculate, inspect or take the next step?

Use the score only to compare internal candidates. It is not a forecast of conversion and must not override blockers. Any critical failure in identity, factual integrity, legal terms, rights or delivery readiness disqualifies the magnet regardless of score.

Preferred selection rule:
- first choose the buyer's most important unresolved question;
- then select the highest-value deliverable that is already verified and deliverable;
- if none exists, identify the missing operational asset and do not invent an offer;
- use one primary magnet in one CTA. Avoid a buffet of five competing offers.

## 6. Asset readiness and registry contract

Before publishing a magnet, record:

| Field | Required meaning |
|---|---|
| assetId | Stable identifier |
| assetType | Information asset / personalized result / expert interaction / transaction incentive |
| title and buyer task | What it is and which decision it helps |
| project/building/lot scope | Exact subjects it applies to |
| version | File or calculation version |
| createdAt / checkedAt | Creation and latest validation times |
| source/evidence references | Provenance for factual contents |
| owner / approver | Responsible person and approval |
| rightsStatus | Permission to share/use media or document |
| deliveryChannel | Avito chat or another explicitly approved channel |
| deliverySLA | Realistic service time, not marketing aspiration |
| eligibility / limitations | Conditions and exclusions |
| status | DRAFT / IN_REVIEW / READY / EXPIRED / WITHDRAWN (asset lifecycle only; not passport fact statuses) |

Asset lifecycle statuses are separate from passport fact statuses and publication readiness. Do not mark an asset READY solely because its file exists.

### Readiness gate

A magnet is READY only when:
- the target project/building/LOT identity is correct;
- all factual claims are supported by usable facts within exact scope and freshness;
- dynamic price, availability, mortgage and promotion data have current checks;
- the asset exists or a bounded service has a confirmed owner/capacity;
- it is approved for external sharing and rights are clear;
- contents match the promise in the CTA;
- channel, delivery process and realistic SLA are confirmed;
- material caveats and exclusions are visible.

If the offer is not configured, omit that offer from the copy and use a truthful ordinary CTA or no CTA. A missing lead magnet may be noted as optional setup information, but it must never mark the listing NOT_READY or block generation, editing, saving or export. Do not promise the magnet as an available deliverable until its exact asset is attached.

## 7. Avito delivery profile

For Avito, default to a low-friction in-platform conversation and fulfil the promised value in the chat when the platform and file type permit it. Do not send the buyer to an external site or messenger as a workaround for a missing asset. Check current official Avito rules before publication; this document does not establish current moderation policy.

Good CTA shape:
“Напишите в чат Авито «ПОДБОР» — подготовлю подборку доступных квартир до {бюджет} с ценой, площадью и корпусом. Актуальность проверю на дату отправки.”

This wording is allowed only if the operator has access to a current inventory and can actually prepare the selection. If no suitable lots exist, say so and offer an honest alternative.

The first response must fulfil the promise before qualification:
1. acknowledge the exact request;
2. send the promised plan/selection/calculation/comparison or state honestly what is unavailable;
3. explain date, scope and material caveats;
4. only then ask one lightweight question needed for the next useful step.

Do not replace the promised deliverable with “оставьте телефон” or a sales interrogation.

## 8. Other marketplace profiles: hypotheses, not established rules

The research supplied suggests different content depths for Avito, Cian and Yandex Realty. Treat these as testable channel hypotheses, not fixed facts about all users.

| Platform | Initial hypothesis | What to test |
|---|---|---|
| Avito | Short, immediately useful in-chat result: plan, current availability, shortlist, preliminary calculation | Promise fulfilment, qualified dialogue, view-to-contact, contact-to-viewing |
| Cian | More detailed comparison and property/project research may fit users actively comparing real estate | Whether comparison assets increase qualified leads and viewing rate |
| Yandex Realty | Narrow, project/building/parameter-specific offers may fit search/filter intent | Lead quality and conversion by project, region and inventory |

Do not assert that one platform always has hotter users, lower CPL, higher intent or a particular demographic. Channel performance depends on region, class, campaign, inventory, price, listing quality, attribution and the agency's response process. Use actual reconciled CRM/account data. Before implementing platform-specific contact or file-delivery mechanics, verify each platform's current official rules.

## 9. Measurement and experiment design

Do not optimize for the number of people who request a file. Measure whether the magnet helps the right buyer move forward.

Track, where available:
- eligible listing views / exposures (define the denominator precisely);
- contacts and unique conversations;
- magnet requests;
- promise-fulfilment rate and time-to-delivery;
- qualified leads (with explicit qualification definition);
- viewing/video-show rate;
- reservation and transaction outcomes;
- cost per qualified lead and cost per transaction;
- opt-outs/complaints and manager workload.

Experiment rules:
- change one major variable at a time (magnet, CTA wording or audience/lot scope);
- compare similar periods, inventory, prices and traffic conditions;
- use random assignment only if the platform actually supports and verifies it;
- otherwise call it an observational or quasi-experimental comparison, not a clean A/B test;
- wait for a suitable outcome-maturity window;
- report absolute counts and denominators, not only percentages;
- do not claim causal lift from a before/after comparison;
- a rise in contacts is not success if qualification, showings or sales deteriorate.

No universal target conversion, CPL or lead-quality benchmark is defined here. Use the user's actual baseline and segment-specific economics.

## 10. Output contract for copywriting and CTA

Return:
1. buyer task and assumed readiness (mark as hypothesis if inferred);
2. selected magnet type and exact deliverable;
3. why it is the best available option;
4. asset ID/version, scope, checked date and evidence;
5. readiness result and missing conditions;
6. one final buyer-facing CTA;
7. exact first manager reply that fulfils the promise;
8. one qualification question to ask only after delivery;
9. measurement metric for subsequent evaluation.

If no READY magnet exists, say so. Offer a safe next step only if it is operationally supported. A draft can be prepared for internal review, but cannot be marked publication-ready with an unfulfilled lead-magnet promise.

## 11. Research limits and source notes

The research supplied by the user is useful for generating candidate mechanics, but its platform-specific performance claims and CPL figures are not treated as verified benchmarks.

- RAISH, “Лид-магнит для застройщиков и девелоперов: ТОП-50…” (accessed 2026-12-18): useful idea library with examples including plans, calculators, inventory, comparisons, maps and cost guides. It is a marketing article, not a controlled comparative study: https://raish.ru/blog/lid-magnit-dlya-zastrojshchikov-i-developerov-top-50-ceplyayushchih-prodayushchih-primerov
- HSE report, “Исследование рекламных стратегий российских застройщиков” (fieldwork 1 June–9 August 2024; 30 depth interviews): supports high competition, use of classifieds and growing attention to lead quality. It does not establish that one named lead magnet works best on each platform: https://www.hse.ru/mirror/pubs/share/1019250132.pdf
- REPA, “Где продавать новостройки в 2025…” (9 September 2025): industry commentary on channel mix and the author's/client experience. Its Cian/Avito/Yandex comparisons are directional observations, not a universal controlled ranking: https://repa-pr.ru/gde-prodavat-novostrojki-v-2025-razbor-rabotajushhih-reklamnyh-kanalov/
- Novostroikino, “Лидогенерация для застройщиков: каналы и стоимость лида в 2026 году” (5 March 2026): contains market estimates but is published by a property portal with its own commercial interest; its CPL definitions and figures differ from those in the supplied research. Do not import its numbers as project benchmarks: https://novostroikino.ru/questions/lidogeneratsiya-dlya-zastroyshchikov-kanaly-i-stoimost-lida-v-2026-godu/
- The supplied Ignite Digital and Workspace links were not independently accessible during this review; their platform-specific claims remain unverified.
## 12. Classified-platform research update (2026-12-18)

### What the second research synthesis adds

Adopt these mechanisms as design principles:
- Lead with the buyer's concrete uncertainty about this listing/project: total price, required cash/down payment, payment scenario, actual availability, layout, delivery date, project comparison or current construction state.
- Make the result tangible and bounded. A short in-chat answer or preview can precede a fuller file, but the preview must itself provide useful value.
- Use a small shortlist (often 3–5) as a presentation convention only when the verified result set supports it. It is not a universal cognitive limit and must not hide relevant alternatives.
- Show a checked/updated date for volatile data and distinguish price-check date, inventory-check date, calculation date and source publication date.
- Fulfil the promise before asking qualifying questions. Ask one question only when it materially improves the next step.

Do not encode these as facts: “80% of lead magnets fail”; all classified users are hot/warm; finance calculators are the universal conversion leader; naming a PDF/table makes an offer “3x more valuable”; a 3–5 option set always outperforms a larger set; “send in 2 minutes” or “within 5 minutes” as universal conversion thresholds; any platform-wide buyer psychology, demographic, CPL or conversion ranking without comparable primary data.

### Evidence interpretation

A 2024 DOM.RF/VTSIOM survey of people who bought housing in 2022–H1 2024 identifies cost and location as major choice factors; for new-build buyers, subsidized mortgage availability was an important factor. It reports 47% searched independently through listings and an average new-build search duration of about one month. This supports specific financial, location and inventory information, but contradicts the simplistic claim that all classified visitors are already hot. Source: https://opis-cdn.tinkoffjournal.ru/mercury/Analytical_review_Portrait_of_those_who_bought_a_house_from_Dom-rf.pdf

A 10,000-person survey reported by Avito Real Estate/Avito Advertising and published by РИАМО in February 2025 identifies price, district infrastructure, location and seller reliability among important factors; 44% named classifieds/marketplaces and developer websites/apps among sources of new-build offers. This is relevant to buyer questions, but is not a randomized test of lead-magnet formats. Source: https://riamo.ru/news/nedvizhimost/rossijane-perechislili-glavnye-faktory-pri-vy-bore-zhilja-v-novostrojke/

Choice-overload research is conditional, not a rule of five. The 2010 meta-analysis found a near-zero average effect with substantial variation; the 2015 review/meta-analysis identified moderators including task difficulty, set complexity, preference uncertainty and decision goal. Therefore, 3–5 options is a useful compact-shortlist hypothesis, not a universal psychological law. Sources: https://academic.oup.com/jcr/article-abstract/37/3/409/1827647 and https://onlinelibrary.wiley.com/doi/full/10.1016/j.jcps.2014.08.002

### Artifact naming vs outcome language

Name the deliverable when the format clarifies what the buyer will receive (e.g. “таблица расчёта на 1 листе”, “планировка с размерами”). Do not assume a document label itself increases perceived value. Lead with the buyer outcome, then name the format: “Покажу платёж и первоначальный взнос по этой квартире в трёх сценариях — в короткой таблице с датой расчёта.” The result is the value; the file format is the delivery wrapper.

### Two-stage delivery contract

1. Immediate useful preview: send the promised key figures, plan image, comparison excerpt or concise answer in the platform's permitted communication surface.
2. One lightweight follow-up: ask a single question that changes the next result (e.g. minimize monthly payment or total overpayment).
3. Full asset or next step: send a heavier file or propose a viewing only if relevant, permitted and operationally ready.

Never make the preview an empty teaser that withholds the promised value. Do not demand a phone number before fulfilling the first promise. Do not promise a full PDF if the platform or account cannot deliver that file type.

### Platform policy is a hard gate, not a copywriting preference

Yandex Realty: current official chat rules prohibit repeated same-type spam, offering real-estate assistance/services, redirecting to other messengers, sending links to third-party sites, and sending photos unrelated to the listing. Therefore, do not automatically transplant generic service CTAs such as “закажите персональный подбор/ипотечную консультацию” into Yandex chat. Keep communication directly related to the published listing and check the exact account/product workflow before offering a deliverable. Official rules: https://www.yandex.ru/support/realty/ru/rules/requirements-chats. Official ad rules also require current/accurate listing data and restrict advertising/contact details in the description: https://yandex.ru/support/realty/ru/rules/requirements-ads

Cian: the current rules revision dated 04.12.2026 prohibits sending in Cian Chat information/images without a direct and immediate relation to the listing, including service offers or use of other communication channels/services. A deliverable must be genuinely and directly about the advertised property; no generic service pitch or off-platform redirect. Re-check the current rules at publication time: https://www.cian.ru/legal-documents/pravila_polzovaniya_sajtom_cian_0

Avito: the official rule page could not be independently retrieved in this research pass. Do not treat secondary articles as authoritative. Keep the existing conservative rule (no external contact workaround; use platform-native contact/delivery only where available) and require current official-rule verification before deployment.

### Asset-specific safeguards

- Mortgage scenarios: show input assumptions, program/bank, date, rate, down payment, term, payment method and exclusions; do not state eligibility or approval as fact. A comparison of family mortgage, installment and standard mortgage is valid only if all three are currently available to this exact buyer/lot and sourced.
- Closed inventory / chessboard: use only with authorized, current access. Mark checked date/time, source, lot IDs and status. Never call public inventory hidden or imply exclusive access without proof. Do not disclose confidential internal or personal data.
- Competitor comparison: include source/date and comparable lots; disclose unknowns and material drawbacks. “Honest” is a quality requirement, not a marketing adjective.
- Anti-render video: label filming date, exact subject and whether it is the target floor/lot, a show unit, another phase or a visualization. A video from a different completed phase cannot prove finish quality in an unfinished phase.
- Location map: distinguish operating from planned infrastructure; record route mode, measurement date and source. Future development plans require official planning evidence.
- On-site visit: confirm access authorization, safe route, responsible host, time slot and what can actually be viewed. Do not promise direct construction-site access or “no office” unless confirmed.
- No fixed 2-minute/5-minute SLA without measured staffing capacity and an approved service standard.