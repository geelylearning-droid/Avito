# Title-only controlled experiments

## Purpose

Test one title construction at a time on comparable agency listings. The first iteration deliberately keeps the description identical between control and variant. This isolates the title more cleanly than changing the whole listing at once.

## Planning protocol

- Provide each candidate listing's control and proposed variant content versions.
- The description must be identical in both versions; only title may differ.
- Candidates are stratified by city, property type, room count, 10 m² area band and 50,000 ₽/m² price band.
- Within each stratum, a seeded SHA-256 ordering creates matched pairs. One listing in each pair is assigned to CONTROL and the other to VARIANT.
- Each listing appears once. Duplicates, invalid records and unpaired leftovers are excluded.
- At least 10 matched pairs are required before the plan is labelled READY.

The planner produces assignments only. It does not publish, edit, or reassign any Avito listing. An operator must inspect the proposed titles and perform any approved change.

## Evaluation protocol

- Each assigned listing must have exactly one metric record for the same, complete window.
- The window must start at or after assignment and last at least 7 days.
- Each arm must contain at least 10 independent listings and 1,000 impressions.
- Primary metric: CTR = views / impressions.
- Guardrail metrics: contacts / views and CRM-qualified contacts where CRM coverage exists.
- A two-proportion z-test is calculated for CTR. A nominal p < 0.05 plus positive lift and no >10% relative decline in contact rate is required to label the variant statistically significant.
- A directional lift without statistical significance is not a winner.

## Limitations

The 10-listing / 1,000-impression threshold is a minimum screening gate, not a power calculation. The z-test does not adjust for multiple testing, repeated peeking, or residual differences between properties. Assignment is at listing level, not user level. Avito Stats here provide listing-level aggregate metrics, not CTR attributed to an individual search query; the result cannot prove query-specific CTR or organic SEO ranking. Promotion, photos, price, description, response speed, and other variables must remain stable. Any material protocol violation invalidates the comparison.

This first version is an experiment engine and protocol, not a production automation. It does not yet persist experiment plans or automatically publish variants. It must not be used to claim that Avito's algorithm rewards a specific title pattern or that organic SEO ranking improved.

## Local API

The Content Studio server exposes two local endpoints:

- `POST /api/title-experiments/plan` with JSON `{ "experimentId": "...", "seed": "...", "candidates": [...] }` returns a reproducible balanced assignment plan.
- `POST /api/title-experiments/evaluate` with JSON `{ "plan": <returned plan>, "metrics": [...] }` evaluates the recorded experiment windows.

Candidate records require `listingId`, `city`, `propertyType`, `rooms`, `areaSqm`, `priceRub`, control/variant version IDs and titles, and both descriptions. Metric records require listing ID, arm, assignment timestamp, exact window start/end, impressions, views, contacts, and CRM coverage/qualified count.

The server does not persist these API payloads. Keep the returned plan with the operator's experiment log and only submit metrics exported from verified Avito Stats / CRM windows. Persistence, a guided UI, and integration with the publication workflow remain separate future work.
