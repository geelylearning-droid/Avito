# Market Content Patterns

The competitor report now includes a separate market-content frequency layer.

## What it measures
- recurring title constructions: room count/area, location, residential complex, renovation/condition, legal readiness, price;
- recurring title phrases (2–4 meaningful tokens);
- description structure: paragraphs, headings, concrete numeric details, layout, benefits, location/infrastructure, CTA and local search phrasing;
- available photo-count observations.

## Evidence gate
An area-banded segment needs at least 20 unique listings before any pattern can be labelled REPEATED_OBSERVATION. An individual pattern must occur in at least 5 distinct listings and in at least 20% of the segment. Repeated snapshots of one listing are deduplicated.

This is a frequency description of the market, not evidence that a title or description converts better. Competitor view/contact metrics are not available from the current manual public-listing source. Therefore the report never ranks a pattern by conversion, never claims an SEO effect, and never turns frequency into an executable recommendation.

Below the threshold, the report explicitly returns INSUFFICIENT_DATA. The thresholds are conservative starting guardrails and should be calibrated only after real data coverage is measured; they are not a guarantee of statistical significance.

## Photos
The competitor source currently stores photo count only. It does not store competitor photo binaries, sequence, scene type, or visual quality. The report states this limitation instead of inferring image characteristics from a count. For agency-owned listings, the existing media analysis can inspect position, scene, quality, brightness, clutter, overlays and watermark indicators. Linking these visual features to conversion still requires enough independent listing-level outcome data and controlled experiments.

## Time series
Competitor listing snapshots already retain historical price and observed search position. A position is meaningful only with its search query and comparable placement/device/sort/filter context. Price and position changes should be reported as longitudinal observations, not causal explanations. A missing snapshot is not evidence that a listing disappeared or that a price/position remained unchanged.


The first version controls the segment by city, property type, room count and broad area band. It does not yet fully match price-per-square-metre or residential complex. That limitation must be addressed before using the output as a more precise competitive benchmark.


## Separate track: competitor title performance

Title analysis is a separate funnel study, not part of generic content-frequency counts.

### Distinct questions
1. **Attention / exposure:** which title constructions appear repeatedly in comparable search results?
2. **Search click-through:** CTR = listing views divided by search impressions, only where the source defines these metrics consistently and the observation windows are aligned.
3. **Post-click conversion:** contacts divided by views. This is not title CTR and must never be conflated with it.
4. **Reach:** views per day may be shown separately, but raw total views are not comparable without exposure duration.

### Required matching
At minimum: same city, property type, room count, broad area band and exact search query. Before claiming a title effect, further control for price per square metre, district/residential complex where feasible, placement, device, sorting, promotion, listing age and measurement window. Missing controls must be visible in limitations.

### Evidence gate
The first analyzer version requires 20 unique listings with verified metrics in the segment, at least 10 independent listings in each feature arm, and a comparable metric window of at least 7 days. It compares median CTR, views/day and contact/view rates separately. It labels results observational only; it does not issue causal claims or automatic copy changes.

### Current data limitation
Manual public Avito URL observations do not provide verified competitor impressions, views or contacts. The current importer explicitly stores competitor metrics as unavailable. Therefore the live report should say “insufficient data” for title performance, even when it can describe repeated title wording. Do not scrape private account metrics or infer competitor views from ranking, favorites, listing age, or other proxies. A verified, policy-compliant data source or a carefully documented manual evidence workflow is required before performance groups can populate.

### Hypothesis lifecycle
A frequent title construction is a descriptive market pattern, not a high-performing title. A title hypothesis can be promoted to a test candidate only after verified CTR differences across comparable groups. It can be called a conversion winner only after sufficient downstream contact/qualified-lead evidence. Causality requires a controlled test on the agency's own listings with exposure and confounders managed.

## Comparable-cohort hardening (2026-11-09)

The description-frequency report now keeps observations in narrower cohorts. In addition to city, property type, rooms and area band, it separates district, price-per-square-metre band and exact search query. Unknown values stay in an explicit `unknown` cohort; they are not silently treated as matches.

Each report exposes:
- unique listing count;
- number of listings with a title and with a description;
- the observation period and whether it spans no more than 30 days;
- the cohort dimensions used for comparison;
- for every pattern, its numerator, its actual text-available denominator and prevalence.

A pattern can be labelled `REPEATED_OBSERVATION` only when the cohort has at least 20 unique listings, at least 20 available texts for the relevant text field, the observation period is aligned, and the pattern occurs in at least 5 listings and 20% of that denominator. Otherwise the result remains `INSUFFICIENT_DATA`.

The description layer separately observes factual opening hooks, paragraphing, headings, numeric specifics, layout, location, CTA, lead-magnet offers and generic clichés. These are structural observations, not evidence that a technique persuades buyers. Competitor phrases are shown as observations only and must never be copied automatically or described as high-converting.

The report does not infer impressions, views, contacts, CTR, conversion, search demand or ranking effects. It is not a duplicate of Avito analytics. The current public/manual source does not supply competitor outcome metrics.
## Competitor description argument-quality signals

The report now adds a separate deterministic editorial assessment of each available competitor description. It does not collapse the dimensions into one opaque quality score.

### Dimensions
- **Specificity:** LOW / MEDIUM / HIGH based on the number of detectable concrete detail markers (numeric property parameters, distances, floor/room details, and years). This counts textual markers, not verified property facts.
- **Fact-to-value bridge:** detects whether a concrete detail marker and a practical-value expression occur in the same sentence. This is a linguistic co-occurrence heuristic; it does not establish that the benefit is true or that the fact causes the benefit.
- **Benefit without concrete anchor:** detects practical-value language without a concrete detail marker in the same sentence.
- **CTA:** separates a specific next step (e.g. request a floor plan/video or arrange a viewing), a generic contact invitation, and no detected CTA.
- **Generic claim markers:** counts common evaluative adjectives. They are not automatically labelled false; the count only signals that the wording is subjective and may need factual support.

### Evidence and safety
These are deterministic editorial heuristics, not an AI semantic judgement, buyer-response measure, CTR, conversion estimate, or ranking forecast. The report shows category counts, not a blended score. It requires at least 20 available descriptions and an aligned observation period before describing the aggregate as repeated evidence; otherwise it returns `INSUFFICIENT_DATA`.

Public competitor descriptions cannot establish the truth of the stated property characteristics. `factualTruthfulness` therefore remains `NOT_VERIFIABLE_FROM_PUBLIC_TEXT`. An operator must independently verify any fact before using it in an agency listing. The system must not copy competitor claims or phrase strings automatically.

### How the signals may be used
Use the output to form editorial hypotheses for the agency's own verified property facts: replace unsupported adjectives with concrete characteristics; connect a verified characteristic to a practical buyer value only where the connection is reasonable; make the next step clear; and test alternative wording on own listings. Do not claim a technique works until the experiment layer has sufficient attributed outcome data.
## Feeding competitor observations into copy generation

The draft endpoint may pass a small set of editorial hypotheses to the existing copywriter. It does so only when a single competitor cohort exactly matches the operator-entered target on city, property type, room count, district (including explicit unknown), area band, price-per-square-metre band, and exact search query (including explicit unknown). The matcher does not silently broaden a cohort when a target field is missing.

The cohort and its description-quality report must both have `REPEATED_OBSERVATION`, at least 20 descriptions, and an aligned observation window. Otherwise the copywriter receives no competitor guidance and the response explains whether the cohort was not found or the evidence was insufficient.

The bridge emits abstract directions only:
- lead with a concrete, verified differentiator when low-specificity descriptions dominate;
- connect a relevant buyer value to a verified property fact when unsupported benefit language is common;
- use one clear next step when generic or missing CTAs dominate.

Every item remains `FREQUENCY_ONLY` → `EDITORIAL_HYPOTHESIS` with `effectiveness: NOT_MEASURED`. No competitor description, fact, phrase, amenity, location, promise, or asset is copied into the prompt. The existing copywriter receives the hypotheses as optional editorial context and is explicitly instructed to ignore any direction that cannot be grounded in `allowedFacts`. The generated copy still passes the existing fact-integrity and compliance review.

The UI shows the cohort match, observation counts, evidence labels and guardrails beside generated drafts. This is a workflow aid, not proof of buyer preference, CTR lift, conversion, or ROMI.
