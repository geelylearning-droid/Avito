# Description Intelligence — product and architecture specification

## Purpose

Description Intelligence is the agency-specific content-intelligence capability for real-estate listings. It is not a generic text generator and it does not duplicate Avito-native analytics. Its job is to turn verified property facts into a clear, relevant, persuasive description that helps the right buyer understand the property and take a useful next step.

The target outcome is not "beautiful copy". The hierarchy is:
1. qualified buyer interest and meaningful conversations;
2. view-to-contact conversion, when reliable listing-level data becomes available;
3. downstream qualified leads, viewings and deals, when an authoritative CRM source is connected;
4. search relevance and organic discovery as hypotheses to validate, never as guaranteed ranking outcomes.

## Current integration boundary

At this stage, neither Avito nor CRM is connected to live agency accounts or operational data. Do not initiate those integrations as part of this workstream. Do not block the content-intelligence foundation on them.

Build and validate the content domain using manually supplied property facts, approved reference material, public competitor observations where permitted, and synthetic fixtures clearly marked as such. Keep future adapters possible, but do not invent live metrics, search-query volumes, competitor views, contact counts, rankings, or CRM outcomes.

Avito Stats and CRM should be connected later, when the user explicitly starts that integration phase and access/data are available. Reuse official/allowed Avito capabilities rather than rebuilding platform features.

## Editorial standard: Hook, value, proof, action

Every description should be designed around a clear buyer journey. The following are mandatory design checks, not a demand to force identical copy into every listing.

### 1. Hook

Every generated description must have a purposeful opening hook. The hook is a specific, truthful reason to continue reading, grounded in a verified feature or a relevant buyer need.

Allowed hook families:
- rational: concrete layout, area, room separation, ready condition, location or other verified feature;
- lifestyle/emotional: a realistic use case supported by the property facts;
- contrast/differentiation: a verified point that distinguishes this property from common alternatives in its segment.

Do not use empty hype, false urgency, unsupported superlatives, clickbait, or generic openers such as "unique offer" without evidence. The hook may be a concise first sentence or a short opening block. Additional hooks may appear naturally within the body, but must not make the text repetitive.

### 2. Lead magnet

For NEW_BUILD, the owner-defined detailed ЖК presentation is the mandatory primary lead magnet and must be offered in the single final Avito-chat CTA, regardless of whether a file or readiness metadata is attached. Presentation preparation and delivery belong to the owner, not the generator. Do not invent its contents, delivery timing or guarantees. This is a copywriting requirement, not a publication/export gate. Other asset-based lead magnets remain optional and require real evidence.

Possible assets:
- property PDF/presentation;
- video walkthrough;
- annotated floor plan or furniture layout;
- neighborhood/infrastructure guide;
- other genuinely useful property-specific material.

The copy must name exactly what the buyer will receive and why it helps. The exact asset must be attached to the current passport version with a buyer-benefit summary. No separate passport approval or delivery SLA is required; the owner is responsible for choosing the asset. Never invent the contents or delivery timing of the owner-managed presentation. For other assets, never promise a video, plan or gift that has not been attached. Never hide material listing facts behind a message request. Do not use a lead magnet merely to inflate message volume; later evaluation must distinguish total messages from qualified interest, viewings and deals.

### 3. CTA

Every standard description must include one clear, low-friction call to action. It should specify a natural next step, such as asking a question, requesting an existing presentation/video, or arranging a viewing.

Choose one primary CTA that matches the property, available asset and buyer journey. Avoid stacking "write, call, book, request, hurry" in the same ending. No false scarcity or pressure. Do not promise an instant response or availability unless operationally guaranteed.

### 4. Buyer value and proof

Translate verified characteristics into practical buyer value without changing the facts. Explain why a feature may matter; do not claim outcomes that the fact does not prove. Example: a kitchen-living room can support a shared dining area, but does not automatically prove the apartment is spacious or suitable for every family.

Prioritize concrete evidence:
- exact area, room configuration, floor and building details;
- renovation/finish status and known condition;
- storage, balcony/loggia, windows and views where verified;
- building and yard facilities;
- named infrastructure and distances only when checked;
- transaction facts only when supplied and verified.

Separate confirmed facts, reasonable interpretation and unknowns. Unknown is not zero and must never be filled by invention.

For each supported buyer segment, also surface useful property facts that are missing or not sufficiently verified. Questions are explicitly classified as `MISSING` or `UNVERIFIED`. They are prompts for the operator to collect evidence, not claims about the property. Unverified values cannot feed the grounded argument/copy suggestions.

### Buyer brief: needs, constraints and objections

The next buyer-psychology layer must not treat a broad segment label (for example, "family" or "investor") as a complete persona. Keep the existing segment heuristics as defaults only. Add an optional operator-supplied Buyer Brief with:
- **Audience/context** — who is considering the property and their stated situation; retain the operator's wording.
- **Primary goal** — the task the buyer wants the property to solve (for example, first independent home, more usable space, shorter daily route, or a documented rental scenario).
- **Hard requirements** — non-negotiable conditions explicitly stated for this buyer.
- **Preferences** — useful but negotiable characteristics.
- **Concerns/objections** — questions or risks the buyer wants resolved (for example, repair scope, layout practicality, total purchase cost, transport route, or rental evidence).
- **Evidence source/status** — distinguish an operator-entered buyer statement, a verified property fact, an editorial hypothesis, and an unknown. Do not silently convert one class into another.

For every need or objection, Description Intelligence should return: the buyer statement/need; classification (HARD_REQUIREMENT, PREFERENCE, CONCERN or UNKNOWN); matching trusted property fact keys, if any; the practical question the fact can help answer; evidence gaps; a neutral follow-up question; and a grounded copy direction only when a trusted fact supports it. A mismatch or missing fact must become a verification question, never a persuasive claim.

Do not infer sensitive traits, income, family composition, urgency, creditworthiness or psychological vulnerabilities. Do not assume every person in a segment has the same priorities. Do not assign conversion weights or claim that resolving an objection will increase contacts. Buyer priorities entered by an operator override generic segment defaults; absent explicit priorities remain unknown. All copy recommendations remain editorial hypotheses with effectiveness `NOT_MEASURED`.

**Implementation status (2026-12-18): Buyer Brief and explicit priority override are implemented on `main`; GitHub Actions run `50281634538` for commit `73d526891b9a04e3861e47ef723ad7155423ccd2` passed repository sanity, typecheck and the full test suite.** The domain resolver accepts an optional Buyer Brief, preserves hard requirements/preferences/concerns as separate classes, maps supported topics to candidate fact keys, and returns evidence keys, gaps, practical questions, neutral follow-up questions and grounded copy direction only where trusted facts exist. Duplicate keys and untrusted facts are treated as ambiguous rather than evidence. Content Studio accepts custom audience text and optional buyer context, goal and line-separated priority fields; the copywriter prompt preserves these classes and treats operator priorities as higher priority than generic segment assumptions. BuyerFit verification questions now incorporate mapped Buyer Brief items: explicit hard requirements are CRITICAL, concerns HIGH and preferences NORMAL; operator-stated items are ordered ahead of segment-default questions. A missing fact remains a neutral verification question, never a claim. The draft response includes an evidence review rendered alongside the variants. This is a conservative keyword-to-fact mapping layer, not a general semantic matcher; unmapped needs remain verification items. Persistence is intentionally deferred.

P1.2 acceptance must cover: the four existing default segments; a custom audience that does not match those segments; explicit hard requirements versus preferences; concerns with and without matching verified facts; missing/untrusted/contradictory property evidence; and an operator override that is not overwritten by segment defaults. Content Studio must let the operator review and edit the Buyer Brief before generating copy. Keep the brief optional: if it is absent, use current conservative heuristics and label their limitations.


## "Пиши, сокращай" editorial principles

Apply the practical principles associated with Maxim Ilyakhov and Lyudmila Sarycheva's book "Пиши, сокращай" across titles, descriptions and other listing copy:
- put the important information first;
- write clearly and concretely;
- remove filler, bureaucratic language, clichés and empty adjectives;
- prefer evidence and examples to unsupported claims;
- respect the reader's time and mobile reading context;
- keep paragraphs short and structure scannable;
- use natural human language rather than keyword-stuffed SEO prose;
- do not shorten mechanically when detail helps the buyer make a decision;
- remain truthful, useful and respectful; persuasion must not become manipulation.

This is an editorial standard, not permission to copy the book's text. Use the principles, not its copyrighted passages.

## Semantic kernel and search intent

Build a separate semantic kernel for each property/market segment, not one universal keyword list. Organize terms by:
1. core object intent: apartment type, rooms, new-build/resale, sale/rent as applicable;
2. geography: city, district, microdistrict, residential complex, street, transit point;
3. layout and attributes: isolated rooms, kitchen-living room, area, balcony/loggia, floor;
4. condition: renovated, unfinished, developer finish, needs renovation;
5. infrastructure: schools, kindergartens, parks, shops, transport;
6. buyer scenario: family home, first home, investment/rental only when substantiated;
7. long-tail combinations expressing actual buyer intent.

For each term/cluster store provenance, source, observation date, geography, segment, intent, and confidence where available. Distinguish:
- facts describing the property;
- synonyms and natural language variants;
- buyer-intent phrases;
- competitor wording observed in the market;
- external search suggestions/frequency, which are not Avito search volume.

Prioritize relevance and natural inclusion over raw keyword count. Never stuff keywords, repeat the same phrase unnaturally, list unrelated districts/complexes, or insert inaccurate location terms. A keyword is eligible only if it truthfully describes the property or a relevant, supportable buyer scenario.

External search-engine frequency is not equivalent to Avito query frequency. Public autocomplete and competitor wording are observations, not proof of demand or ranking. Query-level CTR, organic rank lift and algorithm preference may only be claimed if a trustworthy source actually provides those measurements.

## Hashtags

Hashtags are not a default SEO tactic. Do not append generic hashtag blocks by default. Use hashtags only if current category-specific platform rules and evidence show a genuine benefit. Do not use hashtags to stuff keywords or add unrelated geography.

## Competitor description research

Competitor observations may be used to analyze:
- description structure and opening patterns;
- value propositions, wording, CTA and lead-magnet offers;
- frequency of factual/semantic elements within comparable segments;
- differentiation opportunities and recurring clichés.

Public competitor snapshots do not reveal competitor impressions, views, contacts, spend or conversion unless an authoritative source explicitly supplies those values. Frequency is not effectiveness. Do not label a phrase "high-converting" merely because many competitors use it or because an ad appears prominent.

Compare like with like: geography, property type, rooms, area, price band, market segment and observation period. Record sample size and limitations. Avoid copying competitor text; extract patterns and write original, fact-grounded copy.

## Description generation workflow

1. Validate and normalize the property fact sheet with source/provenance.
2. Identify missing facts and contradictions; ask for human review where material.
3. Determine likely buyer segments and their relevant needs without overclaiming.
4. Build property-specific semantic clusters from available evidence.
5. Analyze comparable competitor descriptions, clearly separating frequency from performance.
6. Select one primary positioning and a truthful opening hook.
7. Draft a scannable description: hook; key property facts and buyer value; building/location; relevant transaction conditions; optional real lead magnet; one CTA.
8. Run "Пиши, сокращай" editing.
9. Run fact, compliance, keyword relevance, readability and promise-availability checks.
10. Return an editable draft with explanations, source-backed facts, unresolved questions and optional alternatives.

The structure is adaptive. Do not force irrelevant sections into a listing simply to fill a template.

## Quality evaluation — explainable rubric

Do not produce a single aggregate quality score. A weighted sum can hide a critical factual defect behind unrelated strengths and can be mistaken for a business KPI.

Return seven independent dimensions. Every dimension must include a status, a plain-language explanation, a concrete recommendation and evidence keys/references:
- **Factual support and claim integrity** — verified facts, unsupported claims, contradictions and unresolved numeric/material descriptors.
- **Buyer relevance** — fit to the selected audience and the verified facts relevant to that audience.
- **Hook specificity** — whether the opening is concrete and grounded in a verified property fact.
- **Argument chain** — the editorial hypothesis connecting a verified fact to a buyer need and practical value.
- **Semantic coverage** — relevant grounded terms, missing intent coverage, unsupported phrases and unnatural repetition.
- **Readability and hierarchy** — sentence/paragraph length and information structure.
- **CTA** — one clear, deliverable next step in the ending.

Allowed statuses are `GOOD`, `NEEDS_WORK`, `BLOCKED` and `NOT_ENOUGH_DATA`. Missing evidence must result in `NOT_ENOUGH_DATA`, not a guessed low or high confidence. Buyer-fit and argument outputs remain editorial hypotheses; their effectiveness is always `NOT_MEASURED`.

Critical unsupported claims and factual contradictions block the draft regardless of the other dimensions. A promised but unavailable asset blocks only when the text actually promises delivery; absence of an optional lead magnet is neutral and must not create an issue. Semantic stuffing requires review even when the repeated phrase is individually grounded.

The overall verdict is a publication-readiness gate (`PASS`, `REVIEW` or `BLOCK`), not a quality score or a prediction. Never describe any dimension or verdict as CTR, conversion, ranking, sales or ROMI prediction.

## Experiment and learning policy

Before Avito/CRM integration, the system can perform expert review, content linting, structured competitor-frequency analysis and offline comparison of alternative drafts. These are not proof of conversion lift.

When trustworthy data become available later:
- record exact content versions and confirmed live periods;
- keep the test variable isolated where feasible;
- align comparable listings and observation windows;
- account for price, promotion, photos, seasonality, listing age, availability and other confounders;
- separate impressions-to-views, views-to-contacts, qualified leads, viewings and deals;
- evaluate lead quality, not just message count;
- report sample size, coverage, uncertainty and limitations;
- never infer causality from a before/after change alone.

## Definition of done for the first implementation

The first Description Intelligence Core should provide:
- structured property fact input and provenance;
- buyer-intent and semantic-cluster representation;
- description analysis and lint findings;
- hook/CTA checks and optional lead-magnet availability checks;
- "Пиши, сокращай" style diagnostics;
- fact consistency and unsupported-claim detection;
- editable draft variants;
- competitor pattern frequency with sample-size/segment caveats;
- explicit unknown-data handling;
- tests using synthetic fixtures, with no claim of live Avito or CRM validation.

Do not add a second Avito analytics dashboard, live integrations, automatic publication, paid promotion changes or unverified SEO claims in this phase.


## First code implementation — status 2026-11-09

The first implementation slice is present in the Content Engine:

- `src/application/content/semantic-intelligence.ts`: property-grounded semantic clusters, buyer-query term checks, conservative text matching, competitor phrase prevalence explicitly labelled `FREQUENCY_ONLY`.
- `src/application/content/description-intelligence.ts`: diagnostic report for semantic coverage, buyer-segment evidence, hook, CTA count/placement, lead-magnet promise availability, readability and numeric/fact consistency.
- `src/application/content/copy-critic.ts`: combines the new diagnostics with the existing content validator.
- `src/application/content/content-pipeline.ts`: passes the buyer's search intent into the review.
- `src/integrations/openai/openai-copywriter-model.ts`: instructs generation to use a grounded hook, one natural CTA, no unsupported lead-magnet promise, natural search language and no default hashtag block.
- `scripts/content-studio-server.ts`: displays the diagnostic report and buyer-segment evidence next to editable variants.
- `tests/description-intelligence.test.ts`: synthetic tests for competitor-frequency semantics, buyer intent, hook, CTA, lead magnets, numeric matching and buyer-segment evidence.

Important limits of this first slice:
- Buyer-segment matching is an explainable heuristic over supplied audience text and verified fact keys; it is not a psychological buyer model or a conversion predictor.
- Semantic text matching is conservative and may require human review for inflection, synonyms or unusual property terminology.
- The current generator input has no asset registry. Therefore it must not promise a presentation/video/plan; the analyzer can validate an asset only when an approved, ready, deliverable asset is explicitly supplied.
- Competitor observations can show only wording and sample frequency. No competitor performance is inferred.
- No Avito or CRM accounts/data are connected; no live SEO, ranking, CTR or conversion claims are made.
- The diagnostic score is a copy-quality lint score, not a business KPI.

The first slice reports per-cluster semantic coverage and buyer-argument hypotheses. For each supported audience segment, the analyzer links relevant verified facts to a buyer need and editorial direction. The next implementation step makes this chain explicit: verified fact → practical buyer value → grounded argument → suggested copy. Copy suggestions use only the supplied trusted fact value (for example, an exact area or room count); unknown facts are not filled in. Each item carries an evidence class of `VERIFIED_FACT_EDITORIAL_HYPOTHESIS`, an effectiveness state of `NOT_MEASURED`, and a caveat against adding unsupported promises. The Content Studio shows this guidance next to each draft. The follow-on verification layer lists useful buyer-segment facts that are missing or untrusted, asks the operator to verify them, and prevents unverified values from becoming copy claims. These are explainable editorial hypotheses, not proof of buyer suitability or conversion lift. Synthetic regression tests cover the structured output.

This is the first executable foundation, not a claim that the entire Description Intelligence product is complete. The next content-only work is to deepen semantic clustering and buyer-intent representation, improve explainable fact-to-benefit reasoning, and expand the operator's analysis of competitor description structure without treating frequency as effectiveness.


## Fact integrity: numeric and material descriptors

The first implementation validates more than the list of declared usedFactKeys:

- Numeric claims are checked against a fact of the same semantic type. Room count cannot be supported by area, floor number cannot support building storeys, and transport time cannot be borrowed from an unrelated number.
- Total apartment area is checked against areaM2; kitchen area is checked only when the local text context explicitly refers to the kitchen and a kitchenAreaM2 or layout fact supports the number.
- A small, explicit vocabulary of material descriptors (for example, balcony, loggia, panoramic view, metro, school, park, parking, ceiling height, terrace, storage and building type) is flagged for review if no trusted fact value supports the phrase.
- A missing fact produces a review request, not an automatic assertion that the statement is false. The operator must verify or remove it.
- Reordered Russian phrases are matched conservatively, but exact numeric values must still agree. Matching does not infer negation, proximity quality, buyer suitability or causal value.

This descriptor vocabulary is intentionally narrow and explainable. It is not a general-purpose truth detector; new claim families should be added only with explicit evidence rules and regression fixtures.


## Verification snapshot

The latest verified GitHub Actions run for the CI-fix branch completed successfully:
- TypeScript typecheck: passed.
- Repository sanity: passed.
- Automated tests: 746 passed, 0 failed.
- Run: [GitHub Actions #42535502571](https://github.com/geelylearning-droid/Avito/actions/runs/42535502571).

This validates the repository snapshot on the PR branch, not live Avito performance. No Avito or CRM accounts/data were connected, and no publication or promotion actions were performed.
## Explicit contradiction checks for binary amenities

The first fact-integrity layer now detects a narrow class of direct contradictions between verified presence/absence facts and description wording (currently balcony, loggia, parking and storage descriptors when the source fact is an unambiguous present/absent value). A direct contradiction blocks the draft and is surfaced as a fact-integrity issue. Contradiction matching is limited to the local phrase context to avoid treating unrelated wording such as “нет комиссии” as a claim that an amenity is absent.

This is deliberately not a general natural-language entailment engine. Ambiguous source values are not interpreted as present or absent; indirect implications and other material claim families still require review. Synthetic regression cases cover both contradiction directions and a nearby unrelated negative phrase. The checks do not connect to Avito or CRM and do not establish business performance.



## Target module architecture — four bounded capabilities

The Description Intelligence workstream is implemented as four cooperating modules with explicit ownership. These are not four copies of Avito analytics and must not become four independent text generators.

### 1. Description Intelligence Core

**Owns:** property-fact validation and provenance, buyer-intent interpretation, semantic clusters, description structure, readability, factual integrity, diagnostic quality assessment, and grounded editorial recommendations.

**Consumes:** a normalized property fact sheet, target audience/buyer intent, current draft, approved assets, and explicitly sourced semantic observations.

**Produces:** a structured diagnostic report; fact-to-buyer-need-to-practical-value reasoning; missing/unverified fact requests; semantic coverage and issue findings; grounded alternative copy fragments.

**Must not:** infer conversion, CTR, search rank, demand, or buyer suitability from editorial heuristics. Its quality score is a diagnostic, not a business KPI.

### 2. Competitor Description Research

**Owns:** comparison of public competitor description snapshots within comparable property cohorts; structural and rhetorical pattern extraction; recurring phrase/argument observations; differentiation opportunities; sample and provenance reporting.

**Cohort dimensions:** geography/micro-location, property type, room count, area band, price band, condition/market segment, and observation period where available. Every comparison must disclose which dimensions were matched and which were not.

**Evidence classes must remain distinct:**
- OBSERVED: wording or structure was present in a captured public description;
- FREQUENCY_ONLY: prevalence within the captured sample, with denominator and cohort limits;
- EDITORIAL_HYPOTHESIS: a possible useful technique that requires validation;
- PERFORMANCE_VERIFIED: only when an authoritative, correctly attributed source supplies the relevant outcome metric.

A phrase used by many competitors is not thereby effective. Public snapshots do not reveal impressions, views, contacts, conversion, spend, or rank unless a trustworthy source explicitly supplies those metrics. The module must not copy competitor text; it extracts abstract patterns and lets Core produce original, property-grounded wording.

### 3. Description Experiment Engine

**Owns:** immutable content-version records, experiment definitions, assignment history, exposure periods, protocol checks, and later outcome evaluation.

Every version record should preserve the exact title and description, content hash, property/listing identity, creation time, author/source, and the facts available when the version was approved. Every assignment should preserve listing, version, start/end timestamps, status, and reason for change. Historical records must not be overwritten when a draft is edited.

Before real Avito metrics are authorized and connected, this module supports version registration, manual period tracking, protocol validation, and offline editorial comparison only. It must report NOT_MEASURED rather than declare a winner.

When metrics are later available, evaluation must use authoritative Avito data and suitable attribution windows, distinguish impressions-to-views from views-to-contacts and qualified outcomes, disclose sample size and uncertainty, and account for confounders such as price, photos, promotion, listing age, seasonality, and availability. A simple before/after comparison is not causal proof.

### 4. Content Studio Integration

**Owns:** the employee-facing workflow, not the underlying analysis logic.

The interface should present, in one review flow:
1. material blockers and factual contradictions;
2. prioritized missing/unverified facts to confirm;
3. semantic and structural issues with reasons;
4. competitor observations with cohort and evidence labels;
5. multiple grounded draft alternatives, with differences explained;
6. version history and experiment status;
7. human approval and selection.

The employee can compare, edit, select, and approve a version. Competitor observations and unmeasured editorial hypotheses must be visibly distinguished from verified property facts and measured results. No automatic publication or promotion change is implied by selecting a draft.

### Shared contracts and dependency direction

- Core owns canonical property facts, provenance, buyer-need mapping, semantic diagnostics, and quality findings.
- Competitor Research emits observations and hypotheses; it does not write directly into trusted property facts or mark a phrase effective.
- Experiment Engine stores immutable versions and later joins approved outcome data; it does not generate editorial claims.
- Content Studio composes outputs from the other modules and records human decisions; it does not duplicate their business rules.

Use stable identifiers for property, listing, content version, competitor snapshot, cohort, experiment, and observation window. Preserve source, capture time, and evidence class for every external observation. Unknown values remain unknown; do not silently coerce them to zero or fabricate a default.

### Avito boundary — explicit non-goals

Do not rebuild Avito-native views, impressions, contacts, listing statistics, promotion controls, or cabinet reports. When an authorized integration phase begins, consume official/allowed Avito API data and link to source records where possible. The agency-specific layer adds interpretation Avito does not provide: comparable-cohort research, grounded editorial reasoning, controlled content experiments, qualified-lead attribution when CRM is authorized, and business-level decision support.

No Avito or CRM integration, publication, promotion purchase, or live account mutation is part of this architecture-documentation milestone.

### Delivery order

1. Stabilize shared identifiers, evidence classes, and version/observation contracts.
2. Improve cohort matching and competitor description pattern reports.
3. Implement immutable content versions and period/assignment history.
4. Integrate prioritized Core diagnostics, competitor findings, and version comparisons into Content Studio.
5. Add outcome evaluation only after authorized, trustworthy Avito metrics are available; add CRM-qualified outcomes only after the separate CRM integration is authorized.

Acceptance requires synthetic regression fixtures for evidence leakage, non-comparable cohorts, missing denominators, version immutability, overlapping periods, and unmeasured experiments. Passing tests validates software behavior, not market effectiveness.

## Buyer fact priority rules

Buyer-segment verification questions are ordered by editorial priority: CRITICAL, HIGH, then NORMAL. Each question also declares whether the fact is a hard requirement for evaluating the stated scenario, a buyer preference, or an optional signal. The UI shows the priority rationale so an operator understands why a question is surfaced first.

These labels are workflow heuristics, not measured conversion weights or universal truths about every buyer. They are segment-specific defaults and should be overridden by explicit buyer requirements when those are collected. A missing fact is never inferred from the priority assigned to its question.
## Competitor-to-copywriter evidence bridge

When a fully matched competitor cohort is available, Content Studio may pass abstract editorial hypotheses to the existing AI copywriter. This is not a second generator and it does not change the trusted-fact boundary.

The bridge requires exact matching across city, property type, rooms, district, area band, price-per-square-metre band and search query. Missing target dimensions match only an explicit `unknown` cohort; no wildcard matching is allowed. It also requires at least 20 available descriptions, an aligned observation period, and `REPEATED_OBSERVATION` in both the cohort and description-quality layer.

The bridge can suggest concrete proof, a reasonable fact-to-value explanation, or one clear CTA. Each suggestion carries the observed numerator/denominator, `FREQUENCY_ONLY`, `EDITORIAL_HYPOTHESIS`, and `NOT_MEASURED` labels. It contains no competitor quote or claim. The writer must use only `allowedFacts`, ignore unsupported suggestions, and preserve the existing lead-magnet and CTA constraints.

If the cohort is absent, ambiguous, too small, temporally misaligned, or has no strong editorial gap, the copywriter receives no competitor recommendations. The UI reports the reason. No performance winner or conversion claim is made.

## Description Experiment Engine — first implementation

The first implementation establishes an operator-controlled, matched-pair protocol for testing description variants on the agency's own listings. It deliberately does not evaluate performance yet.

### Protocol

- Each candidate listing supplies two immutable Content Studio version IDs.
- The control and variant versions must have the same normalized title and different non-empty descriptions. A title change invalidates the candidate because this experiment isolates description only.
- Listings are paired within exact normalized city, district, property type, room count, area band and price-per-square-metre band.
- A seeded deterministic assignment puts one listing in each pair into CONTROL and the other into VARIANT.
- At least 10 matched pairs are required to create a runnable experiment. Smaller samples are returned as `INSUFFICIENT_MATCHED_PAIRS` and cannot be started.
- The plan stores each assigned version ID, a SHA-256 fingerprint of its normalized description, pair/stratum, and baseline snapshots.
- Baseline snapshots include price, photo-set fingerprint, promotion state, availability state and listing age. Unknown values remain null; they are never replaced with zero or guessed values.

### Version and period integrity

An experiment cannot start until every listing has an active `listing_content_assignments` row whose content version exactly matches the randomized plan. The start time is derived from the actual assignment timestamps, not the time the operator clicks Start. The store captures the active assignment ID and timestamp for each listing.

The experiment detail view exposes the version, arm, actual start time and end time. If a version is replaced later, its assignment period closes through the existing content-assignment history. Closing the experiment records the end of the experiment period without changing the live listing.

### Confounders and contamination

The operator can append a timestamped event when price, photos, promotion, availability or another material condition changes. The experiment is then marked `CONTAMINATED`; the event remains in the append-only event journal. This is a conservative invalidation signal, not an automatic claim that the new version lost. Baseline snapshots and event history remain available for later analysis.

### Explicit non-goals of this slice

- No automatic publication, content assignment, promotion changes or Avito account mutation.
- No live Avito or CRM integration is activated by this feature.
- No CTR, contact conversion, qualified-lead or ROMI winner is calculated yet.
- No causal conclusion is made from a before/after comparison.
- The 10-pair threshold is an operational minimum, not a statistical-power guarantee.

The next experiment slice should add a preregistered metric contract and an evaluation adapter only after authorized, reliable listing-level metric sources are available. It must use aligned post-assignment windows, preserve missing coverage, and report price/photo/promotion/availability changes as confounders rather than silently attributing their effect to description text.


## Description Experiment Evaluation Engine — first offline evaluator

The first evaluation slice adds a pure application-level evaluator for operator-supplied metric snapshots. It deliberately adds no Avito/CRM connector, database migration, scheduled import or live account mutation.

### Metric contract

Each snapshot is tied to exactly one randomized listing, arm and assigned content version, and carries:
- one common windowFrom / windowTo interval for every assigned listing;
- capturedAt, source kind, source reference and an explicit completeness flag;
- views and contacts as non-negative integer funnel counts;
- qualifiedLeads, which remains null unless every row has qualified-lead coverage.

The primary description metric is **views-to-contacts conversion** (contacts / views). The evaluator also reports arm-level counts and matched-pair differences in percentage points. It does not compare raw arm totals as if allocation sizes were equal.

### Fail-closed validation

Evaluation returns NOT_EVALUABLE if any assignment or snapshot is missing or duplicated; arm/version identities differ; the snapshot is synthetic or incomplete; counts are impossible; windows differ, begin before activation, are shorter than seven days, or extend beyond a known assignment end; or a matched pair is incomplete.

A valid snapshot produces OBSERVATION_ONLY, never a winner. Content Studio's internal assignment history does not prove that Avito actually served the version. The output therefore keeps causalConclusion=NOT_ESTABLISHED. No p-value, significance label, causal lift, qualified-lead outcome, deal outcome, margin or ROMI is inferred.

### Evidence and limitations

- SYNTHETIC fixtures are rejected as evidence.
- MANUAL_VERIFIED and AVITO_API snapshots are accepted only as supplied records with a source reference; the evaluator does not independently authenticate them.
- Missing CRM coverage stays null; platform contacts are not treated as qualified leads.
- The matched-pair lift is descriptive, not statistical proof. Ten pairs is an operational plan threshold, not a power guarantee.
- Price, photos, promotion, availability and other changes remain confounders; a contaminated experiment must not be evaluated as a clean comparison.

This is an offline evaluation contract, not a production performance report. Real outcome evaluation still requires authorized source integration, verified delivery semantics and a separate qualified-lead/financial attribution chain.


## Description experiment evaluation in Content Studio

The Content Studio experiment panel now accepts operator-supplied per-listing metric snapshots for a closed description experiment and displays the evaluator output alongside the experiment workflow. Each row must identify the randomized listing, arm, exact assigned content version, common observation window, capture timestamp, completeness, source and source reference, views, contacts, and optional qualified leads. Only the declared source kinds (`SYNTHETIC`, `MANUAL_VERIFIED`, `AVITO_API`) are accepted by the API; synthetic evidence remains explicitly non-evaluable. The evaluator itself rejects synthetic snapshots and returns `NOT_EVALUABLE` when evidence is incomplete or inconsistent.

The panel shows control and variant totals, views-to-contacts rates, matched-pair percentage-point differences, qualified-lead coverage, and all limitations. It does not save a winner, persist an evaluation result, infer causality, or treat platform contacts as qualified leads. The evaluation is recalculated from supplied snapshots when requested. Manual and API source references are operator-supplied and are not independently authenticated. No Avito or CRM connection is activated by this UI slice.


## Immutable audit history for description experiment evaluations

Migration `0053_description_experiment_audit_history.sql` adds two append-only tables: `description_experiment_evaluations` stores every evaluation output, status, timestamp, snapshot count and SHA-256 digest of the submitted snapshot array; `description_experiment_metric_snapshots` stores each submitted per-listing snapshot as JSONB with its ordinal and source metadata. A PostgreSQL trigger rejects UPDATE and DELETE on both audit tables, and foreign keys use `ON DELETE RESTRICT` so an experiment cannot be removed while audit records exist.

Every evaluation request for a closed experiment is recorded, including `NOT_EVALUABLE` outcomes. A non-evaluable result includes a concrete validation reason (for example, a missing snapshot, version mismatch, synthetic source, invalid observation window, or registered confounder), rather than only a generic failure status. The exact submitted snapshots and computed result are returned by `GET /api/description-experiments/:id/evaluations` and shown in the Content Studio panel. Re-running an evaluation creates a new batch; it never overwrites an earlier result. The input digest supports later integrity checks, while not constituting a digital signature or independent authentication of the supplied source. Existing `MANUAL_VERIFIED` and `AVITO_API` labels remain operator-supplied claims; no Avito or CRM connection is introduced. Access control and database backup/retention policies remain deployment responsibilities.


### Metric provenance and trust boundary

Experiment metric snapshots may include `sourceEvidence` with `artifactReference`, a 64-character hexadecimal `artifactSha256`, and an optional `recordLocator`. The evaluator validates the metadata shape and reports `REFERENCE_ONLY` or `ARTIFACT_HASH_DECLARED`, including counts. The artifact hash is currently format-checked only: the original file bytes are not uploaded or fetched, and there is no trusted connector, signature verification, authenticated operator identity, or source-system attestation. Therefore `sourceProvenance.authenticated` is always `false`; neither `MANUAL_VERIFIED` nor `AVITO_API` source labels are treated as proof of origin. The audit SHA-256 protects the stored snapshot payload from unnoticed changes, not the truth of the metric in the original platform. Metrics remain descriptive observations and must not be used as verified qualified-lead, deal, margin, or ROMI outcomes.


| Classification | Meaning | May be called verified? |
|---|---|---|
| `REFERENCE_ONLY` | Snapshot contains a source reference but no declared source-file fingerprint. | No |
| `ARTIFACT_HASH_DECLARED` | Snapshot also declares a file reference and SHA-256-shaped fingerprint. The file itself has not been retrieved and hashed by the system. | No |

A future authenticated source connector must verify the actual bytes or a signed provider response, bind the evidence to the listing and time window, and record the authenticated provider identity before any source can receive a stronger trust classification.


### Audit integrity verification

The audit store computes SHA-256 over canonical JSON: object keys are sorted recursively while array order is preserved. When history is read, the digest is recomputed from the snapshots retrieved from PostgreSQL JSONB and compared with the stored digest; the UI reports `VERIFIED` or `MISMATCH`. A snapshot-count mismatch also fails verification. This detects accidental or unauthorized payload changes that bypass normal append-only controls, but SHA-256 is not a signature, does not identify who made a change, and does not authenticate the original source. Existing audit records must be created by the canonical-digest implementation for this check to pass.


Operational note: migration `0053_description_experiment_audit_history.sql` is prepared but is not applied automatically by the application server. The append-only evaluation history API is available only after the deployment database has applied migration 0053. Do not treat a successful CI run as evidence that a production database has been migrated.


### Source artifact upload and byte verification

The Content Studio can accept a UTF-8 CSV metric export (maximum 10 MiB, `text/csv`). The server computes SHA-256 from the uploaded bytes and stores the original bytes, filename, media type, byte count and digest in `description_metric_source_artifacts`. The table is append-only under ordinary database operations. When a metric snapshot supplies `sourceEvidence.artifactReference` (artifact UUID), `artifactSha256` (server-issued digest) and `recordLocator` (row or record locator), the evaluation endpoint reloads the artifact and recomputes SHA-256 over the stored bytes. It overwrites any client-supplied verification status. Missing or changed artifacts make the snapshot `NOT_EVALUABLE`; `ARTIFACT_BYTES_VERIFIED` means the uploaded bytes match the stored artifact digest and supplied digest, not that the source platform itself is authentic or that the manually entered metric values match the referenced CSV row. Row-level parsing and metric extraction are not yet automated. No source connector or identity attestation is present; `authenticated` remains false.

Only upload metric-only exports. Do not upload names, phone numbers, message text, account credentials, or other personal or sensitive data. Files are retained in the database until a separately designed retention and deletion policy exists; this migration intentionally does not add an automated purge.
