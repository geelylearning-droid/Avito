# Property inventory source contract

**Status:** Notion is approved as the controlled operator register for phase one. It is not, by itself, legal proof of agency ownership or a complete authoritative portfolio source.

## Purpose

The internal `properties` table is the canonical identity for a physical/commercial object inside this application. It is **not**, by itself, proof that the row belongs to the agency's current portfolio or that the portfolio is complete.

Before building an agency-wide property registry or using inventory completeness in autonomous decisions, the project must connect one explicitly selected company source of truth (CRM, property system, or a controlled operator-maintained registry). This document defines the minimum adapter contract without assuming a vendor or inventing an API.

## Separate entities and clocks

1. **Property** — one physical/commercial object. One property can have several legitimate Avito listing records over time, and occasionally more than one simultaneous listing that requires review.
2. **Listing** — one Avito publication lifecycle, identified internally and mapped to the external Avito item ID.
3. **Property lifecycle** — company truth such as AVAILABLE, RESERVED, SOLD or UNAVAILABLE.
4. **Listing lifecycle** — platform/publication state such as ACTIVE, EXPIRED, REJECTED or ARCHIVED. An Avito listing becoming absent does not prove that the property was sold or removed from the agency portfolio.
5. **Source observation** — what a source reported at a particular time. Observation time is not the same as when the underlying event occurred.

Never infer a property status transition from an Avito listing status alone.

## Required identity contract

Every property-source record must provide:

- stable source namespace/system key;
- stable source record ID that survives edits and exports;
- stable internal property ID after identity resolution;
- source observation timestamp;
- source event timestamp when the source exposes lifecycle events;
- source revision/version or equivalent ordering token when available;
- explicit source ownership/relationship semantics (agency-owned, represented/under contract, partner inventory, or other configured relationship);
- source status and a documented mapping to the canonical property lifecycle;
- factual attributes with field-level provenance where practical.

A mutable address, title, phone number, person name, or price is never a property identity. Address similarity may produce a human-review candidate; it must not silently merge two properties.

The same source record ID must be idempotent across retries. Conflicting identity mappings must be quarantined for review, not resolved by last-write-wins.

## Ownership and portfolio completeness

The connector must distinguish:
- a property record existing in a source;
- the agency having a current business relationship to that property;
- the property being currently marketable/available;
- the source export being complete through a known boundary.

A portfolio snapshot may be declared complete only when the source adapter can prove the full requested scope was exported (all pages/files/partitions, no unresolved errors, stable snapshot boundary). Record:
- source key and scope;
- sync run ID;
- started/completed timestamps;
- snapshot boundary or `completeThrough`;
- page/partition counts and record counts;
- completeness status: COMPLETE, INCOMPLETE or FAILED.

An incremental export cannot imply that omitted properties were removed. Absence can be considered only from a complete snapshot of the same scope, and should first create missing evidence. It must not immediately delete a property, mark it SOLD, or archive an Avito listing.

If no authoritative ownership source or completeness guarantee exists, agency portfolio coverage is UNKNOWN / NOT_CONFIGURED, never 0% and never 100%.

## Lifecycle history

The source adapter must preserve immutable lifecycle events when available:
- source event ID;
- property identity;
- previous and new source status (or an explicit initial state);
- occurredAt (business event time);
- observedAt (ingestion time);
- source record/revision;
- reason code only when supplied by the source.

Out-of-order events must not overwrite a newer current state. If the source provides only current-state snapshots, the adapter records observations and must not fabricate intermediate transitions or event dates.

Canonical status mapping must be explicit and versioned. Unknown source statuses remain UNKNOWN/needs-review; they are not coerced to AVAILABLE.

## Multiple listings and relisting

- Multiple Avito listings may map to one property.
- Re-publication creates or reactivates a listing lifecycle according to verified platform identity; it does not create a new property automatically.
- A new external Avito item ID is not sufficient evidence of a new physical property.
- A listing relink to another property requires an auditable correction with source evidence and must not rewrite historical lead/deal attribution.
- Duplicate active listings on one property are a review signal. They are not automatically invalid, but must be excluded from experiments where they can contaminate arms or cannibalize one another.

## Conflict resolution and authority

Authority is field-specific. For example, the company inventory source may own property availability, a verified property card may own factual attributes, Avito owns external item status and platform metrics, and CRM/accounting owns lead stages and margin.

Do not let an import overwrite fields owned by another source. Conflicts are surfaced with both provenance records and a resolution state. Operator corrections must also be attributed and auditable.

## Minimum acceptance tests before production use

1. Re-importing the same source snapshot is idempotent.
2. Duplicate source IDs with conflicting property identity are rejected/quarantined.
3. Incomplete pagination/export never marks omitted properties missing.
4. Two complete snapshots can create missing evidence without immediately changing property lifecycle.
5. AVAILABLE → RESERVED → SOLD history is retained in source order.
6. Late/out-of-order events cannot roll current status backwards.
7. Unknown status mapping blocks sellable inventory readiness.
8. One property with multiple Avito listings remains one property and several listing records.
9. A new Avito item ID does not silently create a new property.
10. Portfolio completeness remains unknown until the source explicitly guarantees the relevant scope.

## Database implementation gate

Do not add speculative ownership/history tables until the agency's actual source and export shape are selected. Once selected, implement only the tables and constraints needed by that adapter, with:
- namespaced source identities;
- immutable source observations/events;
- explicit ownership relationship and validity interval;
- source sync run/completeness evidence;
- deterministic identity resolution and conflict quarantine.

The current schema has a current `properties.status` field and Avito `inventory_observations`, but no property lifecycle event history or verified agency-ownership registry. The current inventory report therefore correctly exposes `agencyOwnershipVerification: NOT_CONFIGURED`.

## Implemented pre-persistence validation

`src/application/ingestion/property-inventory-contract.ts` implements a vendor-neutral structural validator for a source snapshot. It rejects incomplete snapshots that advance a completeness watermark, duplicate source record IDs, duplicate `(sourceNamespace, externalPropertyKey)` identities, missing namespaces, inconsistent complete-export counts, invalid timestamps and unknown relationship enum values. It distinguishes:
- `valid`: structurally coherent source evidence;
- `portfolioComplete`: complete export with verified agency relationship for every row;
- `sellableStatusCoverageComplete`: portfolio complete and every property has a mapped non-UNKNOWN lifecycle status.

This validator does not persist data, resolve identities, or prove that a source is authoritative. Those remain adapter and configuration responsibilities. A complete file from an unapproved source is not proof of agency portfolio completeness.


## Exact approved identity resolution contract (17.12.2026)

The application now defines a pure, vendor-neutral resolution contract in
`src/application/ingestion/property-identity-resolution.ts`. A mapping is keyed by
the full tuple:

`(sourceKey, sourceRecordId, sourceNamespace, externalPropertyKey)`

- `sourceKey`: technical/versioned adapter identity (for Notion, the property data-source namespace);
- `sourceRecordId`: immutable record ID in that source (for Notion, the page ID);
- `sourceNamespace`: business namespace declared by the selected company source;
- `externalPropertyKey`: stable business property key within that namespace.

Resolution requires exactly one `APPROVED` mapping with a well-formed approver UUID field, approval timestamp, canonical property UUID and exact passport UUID. The pure resolver validates metadata shape only; the future approval/persistence layer must verify that the actor was an active, authorized employee and append an immutable audit event. Missing references, no mapping, duplicates, pending/revoked mappings, incomplete approval audit or invalid targets fail closed. No address/title fuzzy matching, cross-namespace ID reuse, first/last-wins or automatic property creation is allowed.

The Notion mapper exposes this four-part reference only for non-quarantined records. Duplicate detection is scoped to `(sourceNamespace, externalPropertyKey)`, not the external ID alone; the same key in two different business namespaces is not a collision.

The bulk preparation worker now requires all four identity dimensions before calling its injected resolver. A lone `sourceId` is insufficient and blocks the row.

**This is an application contract and test-fixture boundary, not a live backend registry.** For phase one, Notion is the controlled operator register. The employee responsible for preparing/publishing the listing must explicitly confirm that the source record identifies the intended canonical property and the exact passport to be used. The confirmation must capture the employee identity, timestamp, decision and reason/evidence; a generic Notion select or the source's own `review_status` is not sufficient. The application must validate that the confirming employee is active, has the required role and current property grant. This confirmation establishes the object↔passport match only; it does not prove legal agency ownership or grant publication rights. Do not create a separate backend identity registry yet. When operational evidence justifies migration, move the same reviewed mapping and audit semantics into a backend registry. Every resolved property and passport is still rechecked against current employee grants, existing canonical property, passport binding, `REVIEWED` snapshot and PKP/evidence inside the authorized persistence transaction.


## Phase-one Notion operator verification workflow (approved 17.12.2026)

Notion is the controlled operator register for the first release. It is the operational source for intake and human review, not a legal ownership registry and not proof that the agency has the right to publish.

Before an object can enter generation/preparation, the employee responsible for that publication must confirm:
1. the source record refers to the intended canonical property (exact source identity; no fuzzy address/title matching);
2. the exact passport/document ID belongs to that canonical property and is the version to be used;
3. the available facts/evidence are sufficient for the intended listing workflow.

The review record must retain the authenticated employee identity, timestamp, decision (confirmed/rejected/needs clarification), exact passport reference and reason/evidence. The source's pre-existing `identity_status`, `review_status` or agency-relationship select is not an approval by itself. A Notion Person field may be displayed as supporting evidence but must not be trusted as the authenticated actor unless matched to an active Content Studio employee account and current role/property grant.

This is an object↔passport identity check, separate from legal agency ownership and separate from publication authorization. Failed, missing, stale or conflicting review blocks preparation. Changes to source identity or passport invalidate the prior confirmation and require re-review.

Phase one stores the operator workflow in Notion; no new backend identity-registry table or approval UI is required now. Backend remains responsible for authorization, exact canonical target checks, passport binding/status, PKP/evidence revalidation and safe persistence. A later backend registry migration is conditional on real operational evidence and must preserve reviewer, timestamp, decision, passport reference and audit history.
