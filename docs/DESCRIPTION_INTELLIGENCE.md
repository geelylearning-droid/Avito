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

A lead magnet is an optional conversion aid, not a mandatory paragraph. Use it only when a real, ready-to-send asset exists and provides additional value beyond the basic listing facts.

Possible assets:
- property PDF/presentation;
- video walkthrough;
- annotated floor plan or furniture layout;
- neighborhood/infrastructure guide;
- other genuinely useful property-specific material.

The copy must name exactly what the buyer will receive and why it helps. The asset must exist, be approved, and be deliverable by the operator. Never promise a video, presentation, plan or other gift that has not been created. Never hide material listing facts behind a message request. Do not use a lead magnet merely to inflate message volume; later evaluation must distinguish total messages from qualified interest, viewings and deals.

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

## Quality evaluation

Use a diagnostic score, not a conversion forecast. Suggested dimensions:
- search-intent relevance;
- strength and truthfulness of the hook;
- clarity of property value and factual completeness;
- trust and objection handling;
- natural semantic coverage;
- readability and information hierarchy;
- CTA clarity;
- lead-magnet usefulness and actual availability, when one is proposed.

Critical blockers override the score: invented facts, misleading promises, inaccurate location, prohibited content, unsupported urgency, unready lead magnet, keyword spam or material contradictions. A high score cannot compensate for a critical blocker.

The lead magnet is optional and must not reduce the score when no relevant asset exists. Hook and CTA are required design checks; their form must remain natural.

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



## Buyer fact priority rules

Buyer-segment verification questions are ordered by editorial priority: CRITICAL, HIGH, then NORMAL. Each question also declares whether the fact is a hard requirement for evaluating the stated scenario, a buyer preference, or an optional signal. The UI must show the priority rationale so an operator understands why a question is surfaced first.

These labels are workflow heuristics, not measured conversion weights or universal truths about every buyer. They are segment-specific defaults and should be overridden by explicit buyer requirements when those are collected. A missing fact is never inferred from the priority assigned to its question.
