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

The planner produces assignments only. It does not publish, edit, or reassign any Avito listing.

**Product-direction note (2026-12-19):** this is the current legacy operator-managed implementation, not the target manager experience. The manager must not be responsible for planning A/B tests, assigning variants, entering metrics or choosing a conversion winner. The intended product direction is system-managed experimentation and learning; the manager's role is limited to object-fact confirmation and the required approval of a concrete listing change. Until authoritative variant-delivery and outcome evidence is available, no conversion winner may be claimed and this workflow must not be promoted as a manager task.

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

This is an operator-controlled experiment workflow, not autonomous publication. Plans, assignments, status, evaluation and immutable lifecycle events are persisted in PostgreSQL. The system does not publish variants or change Avito listings. It must not be used to claim that Avito's algorithm rewards a specific title pattern or that organic SEO ranking improved.

## Local API

The Content Studio server exposes the following local API:

- `GET /api/title-experiments` — list persisted experiments.
- `GET /api/title-experiments/:id` — plan, current activations and immutable event history.
- `POST /api/title-experiments/plan` with `{ "experimentId": "...", "seed": "...", "candidates": [...] }` — create and persist a reproducible plan. Only READY plans with at least 10 matched pairs are persisted.
- `POST /api/title-experiments/:id/start` — start only after every planned version is the active, operator-confirmed assignment for its listing. It checks `listing_content_assignments` against the saved plan and snapshots each assignment ID and activation timestamp so later edits cannot rewrite the experiment's attribution history.
- `POST /api/title-experiments/:id/evaluate` with `{ "metrics": [...] }` — evaluate the persisted plan. Each metric's `assignedAt` must exactly match the active assignment timestamp recorded in PostgreSQL.

The Content Studio page includes a basic operator panel for creating plans from candidate JSON, reviewing assignments and events, checking/starting an experiment, and submitting one aligned metrics window as JSON. The normal Content Studio "Зафиксировать применение" action is how an operator records a version after confirming it is actually live on Avito. That action itself does not publish or modify the Avito listing.

Candidate records require `listingId`, `city`, `propertyType`, `rooms`, `areaSqm`, `priceRub`, control/variant version IDs and titles, and both descriptions. Metric records require listing ID, arm, assignment timestamp, exact window start/end, impressions, views, contacts, and CRM coverage/qualified count.

Metric records require listing ID, arm, exact assignedAt from the activation list, exact common window start/end, impressions, views, contacts, and CRM coverage/qualified count. The evaluation endpoint rejects assignment timestamps that do not match the confirmed active version. Store and append-only application event history are persisted; activation timestamps are snapshotted; metrics are submitted from verified Avito Stats / CRM exports. Automated metric collection and publication workflow integration remain future work.

The local Content Studio currently binds to `127.0.0.1` by default. Do not expose this unauthenticated operator interface publicly; use an authenticated, TLS-protected deployment before remote access.
