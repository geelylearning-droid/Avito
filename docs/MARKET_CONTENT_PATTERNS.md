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
