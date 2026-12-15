# Property Knowledge Profile (PKP)

Status: initial implementation slice

## Purpose

PKP is the canonical, auditable knowledge layer for one property. It separates:
- facts about the unit, building, residential complex, location and transaction;
- evidence and source provenance;
- verification state and freshness;
- generated listing claims that must map back to eligible facts.

It is not a competitor-copying engine and does not publish listings.

## Data model

- `property_knowledge_profiles`: one profile per existing `properties.id`.
- `knowledge_sources`: source registry, including access mode and explicit access review.
- `property_facts`: atomic facts with scope, normalized value, verification status and optional expiry.
- `property_fact_evidence`: source/evidence records attached to an individual fact.

Scopes are `unit`, `building`, `complex`, `location`, and `transaction`.

Fact states are `confirmed`, `pending_review`, `conflict`, `rejected`, `stale`, and `unknown`.

## Safety and verification rules

1. AI confidence is not proof and cannot promote a fact to `confirmed`.
2. A disagreement between candidate values for the same property/scope/field marks the candidate group `conflict`; the system does not silently choose a winner.
3. Expired confirmed facts become `stale`.
4. A listing claim is eligible only when its source fact is confirmed, has at least one evidence record, and is not expired.
5. Every fact retains scope. A building-level fact must not be presented as a unit-level fact.
6. Automated collection must not use a source until its access review is approved. Public sources and explicitly authorized sources are allowed; authentication bypass, CAPTCHA bypass and hidden endpoints are out of scope.
7. Missing information remains unknown. Do not infer property attributes from generic market patterns or competitor wording.

## Passport integration

The existing DOCX/PDF extraction and employee-review flow is reused. The `POST /api/passport/review` route now:
1. persists the employee-reviewed passport snapshot using the existing review gate;
2. ensures the property's PKP profile exists;
3. imports each supported reviewed field as a `pending_review` fact with its original passport-document evidence pointer;
4. uses property-scoped origin keys so retrying the same import is idempotent and a corrected value creates a new fact rather than overwriting history.

The parser also exposes all distinct candidates for a field. If a passport contains conflicting values, the import route removes that field from the one-value suggestions and surfaces the alternatives to the employee; ambiguous values are not imported into PKP. Unknown/missing values remain absent.

Synthetic fixtures cover a structured table, free text, and an incomplete passport with conflicting area, price, building floors and window orientation.

## Human fact review

The persistence layer now supports explicit `confirm` and `reject` decisions for a single fact. Every decision requires a reviewer identifier and a non-empty reason and is written to the append-only `property_fact_reviews` audit table.

A confirmation requires at least one evidence record. Before confirming, the store checks for competing active values for the same property/scope/field. If another value exists, the attempted confirmation and the competing facts are marked `conflict`; the reviewer must reject or otherwise resolve the competing value and explicitly review the retained fact again. A rejection is never silently reversed.

This review operation is currently a backend persistence capability only. It is intentionally not exposed as a public HTTP action until the application has a trusted authenticated reviewer identity and authorization checks. Passing a reviewer ID supplied directly by an unauthenticated client would not be an acceptable audit trail.

## Current implementation slice

- Migration `0061_property_knowledge_profile.sql` creates the initial schema.
- `src/domain/property-knowledge.ts` contains pure reconciliation and claim-eligibility rules.
- `tests/property-knowledge.test.ts` covers conflict handling, no automatic confirmation, stale facts, rejected facts, group validation and claim eligibility.

## Next implementation steps

1. Add repository methods for profiles, source registry, facts and evidence using parameterized SQL.
2. Add transactional fact review commands with actor, timestamp and review note.
3. Add source snapshot ingestion with idempotency and provenance.
4. Import synthetic passport fixtures into the PKP without treating extracted suggestions as confirmed facts.
5. Add integration tests against a temporary PostgreSQL database and test the complete migration chain.
6. Connect the existing passport review flow to PKP only after the repository and migration tests pass.

## Explicit non-goals

No Avito or CRM connection, no automatic publication, no competitor scraping, no paid promotion actions, and no photo intelligence in this slice.
