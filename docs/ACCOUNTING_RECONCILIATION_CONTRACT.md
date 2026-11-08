# Independent accounting reconciliation contract

## Purpose and boundary

CRM-imported margin is an operational financial input, not independently verified accounting evidence. The accounting reconciliation path compares normalized per-deal outcomes from CRM with a separately connected accounting/ERP source. It never silently replaces CRM values and never treats an absent row as zero.

No named accounting system, API, export, credentials, or live adapter is assumed by this contract. The schema is adapter-neutral. A source remains `UNVERIFIED` until an operator documents and approves its authority in `accounting_source_registry`.

## Normalized source record

The initial contract accepts one finalized financial outcome per deal per accounting source:

- stable `sourceKey` identifying the accounting connector;
- stable `sourceRecordId` identifying the source outcome record;
- exact `dealId` shared with the agency CRM;
- `occurredAt` for the deal recognition/closing date;
- `revenueKopecks` when the source provides it;
- `marginKopecks` as the agency contribution margin using an agreed accounting definition.

The source adapter must document how it calculates agency margin, which costs and commissions are included, how reversals/cancellations are represented, and whether the record is final or subject to later adjustments. If the accounting system cannot supply a stable shared deal ID, the system must not match by person name, amount, date proximity, or fuzzy text.

The one-outcome-per-deal contract is deliberate. If the source only exposes journal lines or multiple cash movements per deal, an adapter must aggregate them deterministically into a versioned per-deal outcome before ingestion; individual journal lines must not be mistaken for separate deals.

## Source authority

A source is `UNVERIFIED` by default. `VERIFIED` requires an explicit verification timestamp and a reference to the approved source/definition. A numerical match with CRM does not verify source authority. The registry status is an operator governance decision, not an automated inference.

## Completeness

`accounting_financial_sync_state.complete_through` means the source guarantees all finalized deal outcomes through that timestamp have been exported, including zero and negative margin outcomes and corrections/reversals. Import time, latest changed row, or latest deal date is not a completeness watermark.

The watermark is independent from CRM lead and financial watermarks. Reconciliation is complete only when the accounting watermark reaches the required boundary. Missing rows before that boundary remain unknown.

## Reconciliation outcomes

- `NOT_AUTHORIZED`: source is not explicitly verified, even if every amount matches.
- `INCOMPLETE`: source watermark does not cover the required boundary.
- `DISCREPANCY`: missing/extra deals, duplicate identities, date mismatches, or differing amounts exist.
- `RECONCILED`: source is verified, completeness covers the required boundary, and every per-deal record matches.

Revenue is compared when supplied by both sides; presence on only one side is a discrepancy. Margin is required on both sides. Deal date must match as an instant. Duplicate CRM or accounting deal identities are ambiguous and block reconciliation.

Reconciliation is diagnostic only. It does not overwrite CRM values, book journal entries, or authorize promotion spend. Any correction must retain source identity and use the existing financial revision audit trail.

## Integration gate

Before implementing a live connector, select the actual accounting system and confirm:
1. supported API/export mechanism and permissions;
2. stable deal identifier shared with CRM;
3. margin definition and treatment of costs, VAT, commission, reversals and cancellations;
4. record finality and correction semantics;
5. completeness guarantees and historical backfill limits;
6. security, data minimization and audit requirements.

Until these are proven, the accounting tables remain an integration contract and no CRM margin is described as independently verified.


## Agency-scope identity

Accounting outcomes must carry at least one stable agency scope key: `listingId` or `propertyId`. The database enforces that at least one is present and validates supplied IDs against the agency listing/property tables. The daily report compares accounting records only for the current agency inventory scope (and includes exact known CRM deal IDs), so unrelated accounting deals from another business unit are not incorrectly reported as missing CRM records. If neither scope key can be supplied, the record is not eligible for agency reconciliation; do not guess by amount, person, or date.


## Reporting period visibility

Every daily reconciliation report includes the exact comparison period `comparisonPeriod.from` through `comparisonPeriod.to`. Counts and discrepancy totals describe only this interval; they must not be presented as all-time totals. The accounting completeness watermark remains a separate field and must cover the report's upper boundary before status can become `RECONCILED`.
\n\n## Daily agency economic summary\n\nThe daily SHADOW report may expose a portfolio roll-up with separate observed Avito spend, directly cohort-attributed contribution margin, and their difference on listings where both values are known. These are partial-coverage aggregates: the report includes the number of listings with and without each value and the number of comparable listings. They must not be described as a complete agency P&L when coverage is incomplete. The net figure is contribution margin after Avito advertising spend, before any other agency overhead not already included in the agreed contribution-margin definition. It is descriptive cohort evidence, not causal incremental profit and not independently accounting-verified unless the accounting source reconciliation is `RECONCILED`. ROMI-eligible totals remain restricted to the existing full-cohort eligibility rules.\n