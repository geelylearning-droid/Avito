# Analytics intake architecture gap audit

**Date:** 2026-12-19  
**Branch:** `main` at `fa013672d3bfaeccc5fa09b970853bb29ab697da`  
**Scope:** read-only inspection of existing ingestion, attribution, cohort, metric-quality and experiment code. No live Avito account, CRM, API credentials or production database were accessed.

## Executive decision

The analytics research does **not** justify a second ingestion pipeline, CRM, cohort engine, analytics database or experiment store. Most of the required mechanics already exist in the repository. The important gap is evidence from real, authorized sources: current Avito account scope and Stats behavior, a complete CRM event-history export with stable source IDs, and authoritative proof of which creative variant Avito actually delivered.

The current roadmap hold remains valid: do not expand P1.20 with generic-learning/media adapters, a unified learning UI or new creative snapshot entities until P1.15 passport-backed listing generation passes real-LOT operator acceptance. This audit is architecture discovery only and does not reopen live Avito/CRM integration.

## Requirement-to-owner map

| Analytics requirement | Existing owner / implementation | Status | Actual remaining gap |
|---|---|---|---|
| Avito Stats intake | `scripts/sync-avito-stats.ts`; `syncAvitoStats`; `runTrackedAvitoStatsSync`; `PostgresAvitoStatsStore`; `PostgresAvitoStatsSyncRunStore` | Implemented in code | Live account authorization, current official API contract, account/item coverage and real sync reconciliation are unverified. |
| Listing ↔ Avito item identity | `listings.external_item_id`; Stats store resolves tracked listing IDs and persists exact returned item identity | Implemented, fail-closed | Current tracked-listing query is scoped to active/published states. Verified historical inventory/ownership snapshots are not available for portfolio-level historical claims. |
| Metric windows and spend | `metric_windows`; Avito impressions, views, contacts, total spend and promo spend; window boundaries and capture timestamp | Implemented in code | Actual data freshness, coverage and spend reconciliation must be demonstrated against the authorized account. Missing spend remains UNKNOWN. |
| CRM event intake | `scripts/import-crm-batch.ts`; `parseCrmBatchPayload`; `PostgresCrmIngestionStore`; `docs/CRM_IMPORT_CONTRACT.md` | Adapter-neutral import implemented | No named CRM connector is assumed. Need a real export contract and a representative event-history file; mutable current-status exports are insufficient for acquisition cohorts. |
| Lead identity and attribution | Stable `sourceRecordId`; `originatingContactSourceRecordId` for later pipeline events; `leadSourceRecordId` for deals; PostgreSQL validates stage, person, chronology and compatible listing/property identity | Implemented in code | Real CRM must preserve these IDs and links. Unlinked legacy events may be imported but cannot support cohort attribution. |
| CRM completeness and maturity | Separate `leadsCompleteThrough` and `financialsCompleteThrough` watermarks; 90-day maturity policy in economic snapshot and financial contract | Implemented in code | Watermark guarantees and 90-day horizon need calibration against real CRM/accounting exports and actual agency lead-to-deal delays. |
| Funnel and unit economics | `funnel.ts`, `economic-snapshot.ts`, `deal-financial-attribution.ts`, `unit-economics.ts` | Implemented in code | Economics become trustworthy only when exact listing/contact/deal links, contiguous Avito windows and both completeness watermarks are present. |
| Cohort/trend reporting | `daily-listing-trend.ts`, `data-reconciliation.ts`, `ingestion-coverage.ts`, daily listing trend persistence and financial-center read API | Implemented with explicit limits | Historical inventory/ownership snapshots are missing; property-only historical attribution and portfolio-wide trend alerts remain blocked. “Cohort Engine” is an architectural owner, not a reason to create a parallel engine. |
| Content-version attribution | Immutable `ContentVersion`; title and description experiment stores retain assignment/version and activation history; description flow records confounders | Partial by component | Exact version evidence exists for current title/description workflows. Common component snapshots for CTA/JTBD/lead magnets and persistent cover/gallery activation are not complete. |
| Experiment measurement | Title matched-listing evaluation; description `OBSERVATION_ONLY`; generic planner/evaluator; common read model currently adapts TITLE and DESCRIPTION | Partial, intentionally non-causal | `deriveControlledEvidence` keeps `deliveryVerified=false`; no authoritative Avito variant-delivery evidence is integrated. Cover/gallery proposals lack a persistent measured lifecycle. |
| Recommendations and execution | Existing decision/promotion modules, reconciliation blockers and approval/guardrail paths | Advisory / guarded | No automatic publishing, messaging, pricing or budget execution is authorized by the analytics research. Recommendations must retain evidence class and limitations. |

## Important implementation details

### Avito Stats

The existing sync path:
- reads the repository's tracked Avito listings and their external item IDs;
- rejects invalid or duplicate item IDs;
- requests item-level Stats for an exact time window;
- rejects duplicate, missing or unexpected returned item IDs;
- requires non-negative integer impressions, views, contacts and spend;
- persists metric windows with source, exact window boundaries and capture time;
- records sync run status and requested/received/saved counts.

This is a strong ingestion boundary for an authorized read-only sync. It does not prove that the configured account has the intended scopes, that the API contract is current, or that the agency's entire inventory is represented.

### CRM and economic attribution

The existing importer supports idempotent event identity and exact links from later pipeline stages to the original CONTACT. Financial deals can link to the originating lead. PostgreSQL validates the linked record rather than inferring attribution from person identity alone. Lead and financial completeness watermarks are independent.

The economic snapshot uses the exact Avito exposure interval, exact CRM CONTACT source IDs and a fixed maturity horizon. Missing spend, missing IDs, incomplete windows, unresolved deals or missing watermarks do not become zero. The 90-day horizon is an initial policy, not a measured agency parameter.

### Content and experiments

The prior-art audit already establishes that TITLE and DESCRIPTION have separate persisted workflows and should be adapted, not replaced. The common `creative-experiment-read-model.ts` currently supports those two families only and preserves their different evidence semantics. The generic controlled-evidence path is fail-closed because delivery is not authenticated. Cover/gallery, CTA and JTBD lifecycle gaps are real but are explicitly held behind P1.15 real-LOT acceptance.

## P1.15 real-LOT acceptance readiness check — 2026-12-19

A direct read-only query of the Notion data source `collection://4396a1d2-e97c-812d-a082-000bf899d213` returned exactly five active object rows. Every row has `source_namespace=synthetic_acceptance_fixture_v1`; none has a populated `verified_property_id` or `verified_passport_id`. The set contains three synthetic fixture rows and two negative identity cases (missing `source_record_id` and duplicate `source_record_id`). This confirms that there is no real LOT ready for passport-backed operator acceptance. The query did not modify any Notion page or database row.

## Prioritized gaps and next actions

1. **P1.15 acceptance remains the immediate product gate.** Complete a source-backed LOT passport and rights-cleared media, verify migration 0057 only against an explicitly confirmed and backed-up target database, then perform the manager's browser/operator acceptance. Synthetic fixtures cannot substitute for this.
2. **When the owner explicitly opens live data integration:** run the existing Avito Stats sync read-only on a representative, authorized account; reconcile item coverage, windows, spend and freshness. Do not create another collector.
3. **When a real CRM export is available:** validate the existing importer in dry-run mode against event history, exact originating CONTACT links, deal links and both completeness watermarks. Do not build a named CRM connector until the actual CRM and export/API contract are confirmed.
4. **Before causal experiment claims:** obtain authoritative platform delivery evidence and link exposure to the exact active content version. Until then, report matched-listing differences as such, observational signals as hypotheses, and generic controlled evidence as ineligible for causal claims.
5. **Only after P1.15 acceptance:** resume P1.20 in its documented order. First extend the common read model with existing generic-learning/media proposal adapters; then address versioned creative component snapshots and the operator learning panel. No new experiment store.

## Explicit non-actions

- No live Avito or CRM requests, account access, credential handling or production database changes.
- No new API collector, CRM connector, database/table family, ClickHouse, dashboard, queue, experiment registry or budget executor.
- No changes to the existing metric, cohort, economic or experiment algorithms.
- No tests added: this is a source/code architecture audit, not a runtime change.

**Conclusion:** the next bottleneck is not a missing analytics engine. It is source-backed acceptance and trusted live evidence. The existing modules should be connected and reconciled only after the owner authorizes that phase and the P1.15 real-LOT gate is cleared.
