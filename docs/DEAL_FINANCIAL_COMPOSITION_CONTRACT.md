# Deal financial composition contract

## Purpose

Define a transparent calculation of agency contribution margin per closed deal. This contract is deliberately separate from legacy CRM/accounting fields named `revenueKopecks` and `marginKopecks`: their historical source semantics are not sufficient to infer a component breakdown.

## Canonical components

All amounts are integer RUB kopecks, non-negative and source-backed:

- `commissionRevenueKopecks`: commission/revenue recognized by the agency for the deal, not the property's sale price.
- `directDealCostsKopecks`: deal-specific external costs paid by the agency.
- `managerCompensationKopecks`: manager compensation attributable to this deal.
- `partnerPayoutKopecks`: payout/commission payable to an external or internal partner, when not already included in another category.
- `otherAgencyCostsKopecks`: other explicitly defined deal-attributable costs not represented above.

The categories must be mutually exclusive. The source mapping must state whether amounts are gross/net of VAT and how taxes, refunds, reversals, cancellations, chargebacks and delayed settlements are recognized. Costs must not be duplicated across categories.

## Formula

`agencyContributionMarginKopecks = commissionRevenueKopecks - directDealCostsKopecks - managerCompensationKopecks - partnerPayoutKopecks - otherAgencyCostsKopecks`

A negative result is valid and must be retained. The calculation is a deal contribution measure, not net profit: shared rent, general payroll, marketing overhead outside the separately reported Avito spend, taxes on agency profit and other unallocated overhead are excluded unless an approved accounting policy explicitly allocates them.

## Completeness and unknown values

Every component must be present to calculate contribution margin. Explicit zero means the source confirms no amount for that category. An omitted/null component means unknown and makes the composition `INCOMPLETE`; it must not be treated as zero. Invalid, fractional, negative or unsafe integer values are rejected.

The current pure calculator does not ingest or persist financial records. It returns no margin for incomplete compositions and never falls back to legacy `marginKopecks`.

## Compatibility with existing financial outcomes

Existing `revenueKopecks` and `marginKopecks` remain unchanged and retain their existing source-defined meaning. They must not be silently mapped to commission revenue or recalculated contribution margin. A migration to component-level persistence requires a selected CRM/accounting source, a documented mapping, historical backfill rules, and reconciliation of the component sum against the authoritative per-deal outcome.

The independent accounting reconciliation contract remains valid for its existing normalized totals. Component-level reconciliation is a later integration step and must compare like-for-like categories from both sources; a matching total does not prove the correctness of each component.

## Governance and production gate

Before enabling a live adapter, document:
1. the source system and stable shared deal ID;
2. the definition and recognition date of agency commission revenue;
3. the mapping for every cost category and proof that categories do not overlap;
4. VAT/tax treatment and reversal/cancellation handling;
5. completeness watermarks and historical correction semantics;
6. the accounting owner who approves the mapping.

Until these are confirmed, component calculations are a reusable domain capability only. They do not upgrade current CRM margins to verified accounting evidence, change SHADOW mode, or authorize publication, promotion, payments or accounting corrections.
