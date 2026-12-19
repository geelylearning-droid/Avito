# Listing Conversion Intelligence

This module is the first evidence layer for listing-level conversion mechanics.

## Measured signals

- title structure and numeric detail;
- location signals in title/description;
- description CTA, hook and structure;
- semantic token diversity;\n- coverage of verified property facts inside the description;\n- interactions between conversion features, not only isolated features;
- cover/media strength and photo count;
- median CRM first-response time;
- Avito impressions, views and contacts;
- deterministic view-to-contact conversion.

## Evidence policy

Feature comparisons are observational only and always expose `causalClaimAllowed=false`. The report now shows both the raw cross-sectional delta and a separate property-segment-matched delta. Matching requires complete property metadata and controls simultaneously for property type, exact residential complex, exact room count, a 10 m² area band, total price relative to the segment median, and price-per-square-metre relative to the segment median. Both price dimensions use ±15% median bands inside the exact base segment. Missing any primary dimension (including total price or complex) removes that listing from the adjusted estimate; it remains visible in raw counts and unmatched coverage. The signal exposes the dimensions used for matching. Only strata containing both feature-present and feature-absent listings contribute to the adjusted estimate; unmatched listings are reported separately. A hypothesis can be raised only from a matched estimate with at least two matched strata and the configured minimum sample. If property metadata is missing or cohorts do not overlap, the adjusted estimate remains absent rather than pretending that the comparison controls for those differences. This deliberately prevents a cheap one-bedroom apartment, a more expensive three-bedroom apartment, a different price-per-square-metre band, or a more popular residential complex from being mistaken for a copywriting effect. They must move through the existing ladder before becoming knowledge: Observation -> Correlation -> Hypothesis -> Experiment -> Causal Evidence -> Validated Knowledge. Each listing is one independent unit in cross-sectional feature and interaction comparisons: repeated daily snapshots and historical content versions are reduced to the latest observation per listing. Longitudinal content versions belong in the experiment pipeline and must not inflate observational sample sizes.

Conversion performance is aligned to the active content version: metric windows wholly before that version was created are excluded, windows crossing a content-version boundary are excluded, and overlapping or malformed windows invalidate the observation. Window membership uses parsed timestamps (instants), not lexical ISO-string ordering, so offsets cannot move a CRM event into or out of the wrong period. Aggregate metrics are emitted only when every included window contains that metric; partial impression coverage is not presented as a complete total. Response-time features use CRM CONTACT events inside the actual measured windows only; contacts in gaps, outside the measurement period, or from other sources are not mixed into the response-time median. Missing response evidence remains unknown rather than being labelled slow.

Search-query and Avito ranking data are not fabricated. Semantic features are lexical observations only and are not presented as proven SEO/ranking factors.

## Daily cycle

The daily agent snapshots feature state for analyzed listings and persists it in `listing_conversion_feature_snapshots`, creating the dataset needed to discover which listing characteristics correlate with view-to-contact conversion before any automated mutation is allowed.


## SEO boundary

The current semantic layer measures verified-fact coverage and lexical diversity. It does **not** claim that a keyword improves Avito ranking, recommendation or free-search placement. Query-level SEO intelligence requires real search-query evidence or controlled experiments.


## Hypothesis layer

When an observational signal has enough comparable listing/content observations, overlapping property segments and a material matched conversion delta, the system may create an `OBSERVATIONAL_HYPOTHESIS`. Such a hypothesis is explicitly non-executable and cannot authorize spend, publication or content mutation. It must enter the existing experiment/evidence pipeline before becoming validated knowledge.


## Conservative minimum evidence

The production defaults now require at least 10 independent listings in each feature arm, at least 3 matched property strata, and at least 30 matched listings before an observational signal can become a non-executable hypothesis. Repeated snapshots and multiple content versions of the same listing count as one independent listing. Smaller samples return INSUFFICIENT_DATA. Tests may explicitly lower thresholds to exercise comparison mechanics, but production callers use the conservative defaults.

Even after this gate, the result is association only. It must not be described as a causal lift or as a proven SEO/ranking factor. A causal claim requires a separate controlled experiment with verified exposure and outcomes.


## Explicit analytics filters

The analytics core also exposes reusable filters for property type, residential complex, room count (one or several values), area range, price-per-square-metre range and total-price range. A requested filter excludes observations whose value is missing; missing data is not treated as zero or as a match. These filters can be combined with the automatic matched-cohort controls above. The current backend exposes the filtering primitive; a dedicated manager-facing filter panel is not claimed as implemented.


The read-only endpoint `GET /api/listing-conversion-intelligence` exposes these filters to analytics clients: `propertyType`, `complex`, repeated `rooms` parameters, `minAreaM2` / `maxAreaM2`, `minPricePerM2Rubles` / `maxPricePerM2Rubles`, and `minTotalPriceRubles` / `maxTotalPriceRubles`. It returns raw snapshot volume plus filtered independent-listing counts (daily snapshots are deduplicated to the latest observation per listing), raw and adjusted feature signals, observational hypotheses and explicit evidence-policy flags. Price inputs are accepted in RUB and converted to kopecks internally. The endpoint does not expose individual listing or CRM records.
