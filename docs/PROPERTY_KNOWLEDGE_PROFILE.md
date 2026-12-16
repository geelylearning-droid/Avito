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
4. A listing claim is eligible only when its source fact is confirmed, has fresh supporting evidence from an approved source (or a human-confirmed passport snapshot), has no trusted contradictory evidence, and is not expired. Unknown source-record mappings fail closed.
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

The review operation is exposed through a dedicated employee workflow on the stacked follow-up branch `feat/pkp-secure-review-workflow-p0`. Its API requires a short-lived HMAC assertion from a trusted reverse proxy; the assertion binds method, request target, body digest, one-time nonce, reviewer subject, permissions and property scope. Nonces are persisted by migration `0063_property_fact_review_nonces.sql` and replayed assertions are rejected. The server rejects client-supplied reviewer identity and writes the verified subject into the audit record. Without `CONTENT_STUDIO_TRUSTED_REVIEWER_SECRET`, the review API fails closed with 503. The UI displays individual facts, evidence and review history and requires a reason for confirm/reject. This does not yet authenticate every other Content Studio route; global API authentication remains a separate deployment requirement.

## Fact Verification Engine

`verifyFactForListingClaim` is the application-level gate used before a fact can support generated listing content. It evaluates the current fact and its evidence at a supplied point in time and returns explicit reason codes; it does not silently repair or promote records.

The gate requires:
- the fact status to be `confirmed`;
- at least one trusted supporting evidence item;
- registered automated sources to have `access_review_status='approved'`;
- passport-document evidence to have a latest human review with decision `confirm` and resulting status `confirmed`;
- no trusted evidence marked `contradicts`;
- evidence timestamps not to be in the future;
- the fact not to be past `valid_until`;
- field-specific evidence-age limits: price evidence defaults to 7 days, transport evidence to 90 days and individual features to 365 days; callers may override these policies.

Evidence linked only through an unmapped `source_record_id` is not treated as trusted yet. This is intentionally fail-closed until source-record provenance is mapped to the approved source registry. Unapproved sources cannot make a claim eligible even if a fact was mistakenly marked confirmed.

The verification result includes `eligible`, a list of machine-readable reasons, evidence counts and the evaluation timestamp. It is an assessment, not an automatic status mutation. Expired facts are ineligible immediately; a separate reconciliation can mark them stale.

The `/api/draft` route now checks every requested claim against the same property's PKP before invoking the copywriter. Client-supplied values must exactly match a stored fact; a fact must pass the evidence gate, have an auditable human confirmation and verification timestamp, and competing active values block the claim. Unsupported fields and arbitrary client-supplied provenance fail closed. Before invoking the copywriter, the route replaces form-derived provenance with provenance reconstructed from the verified PKP evidence. Passport import splits multiline feature and transport values into individual facts so they can be independently verified. A passport's initial employee review only confirms extraction; it does not make the imported PKP facts eligible for copy.

The `property_fact_reviews` audit table is protected by a database trigger against UPDATE and DELETE, so review decisions are append-only at the application database level.

## Current implementation slice

- Migration `0061_property_knowledge_profile.sql` creates the initial schema.
- `src/domain/property-knowledge.ts` contains pure reconciliation rules.
- `src/application/content/fact-verification.ts` checks evidence provenance, source approval, human passport review, contradictions, timestamps and expiry before allowing a listing claim.
- `tests/fact-verification.test.ts` covers approved and unapproved sources, passport review, contradictory evidence, freshness, missing evidence and fail-closed behavior.
- `migrations/0062_property_fact_reviews.sql` creates an append-only audit log for fact review decisions.
- `tests/property-knowledge.test.ts` covers conflict handling, no automatic confirmation, stale facts, rejected facts, group validation and claim eligibility.

## Next implementation steps

1. Complete CI validation and review of the secure employee fact-review slice in the stacked follow-up PR.
2. Configure a trusted reverse proxy to strip client identity headers and issue the signed assertion; until then the review API remains unavailable.
3. Add trusted source-record mapping and source-specific freshness policies.
4. Add transactional group-level conflict resolution and explicit supersedes links.
5. Add full migration-chain integration coverage against a clean PostgreSQL database.

## Explicit non-goals

No Avito or CRM connection, no automatic publication, no competitor scraping, no paid promotion actions, and no photo intelligence in this slice.
