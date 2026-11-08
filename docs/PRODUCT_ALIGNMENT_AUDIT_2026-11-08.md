# Product-alignment audit — 2026-11-08

## Executive verdict

**The project has not lost its strategic direction. The architecture is aligned with the original objective: maximize agency contribution margin from Avito, using Avito as the platform and building an agency-specific economic intelligence layer above it.**

However, implementation maturity is uneven. A substantial backend decision/safety/learning foundation exists, but the product is not yet an operational autonomous Avito marketer. Current evidence supports calling it an advanced backend prototype / shadow-decision system, not a production-proven ROMI optimizer.

No code modules were deleted as part of this audit. The audit is intended to reset priorities, not discard useful foundations.

## Original business objective

Maximize incremental agency contribution margin generated through Avito per ruble invested, while increasing qualified inquiries and completed deals, respecting Avito policies, controlling spend, and reducing manual work.

Primary outcome hierarchy:
1. Incremental contribution margin / profit attributable to Avito.
2. Completed deals and qualified inquiries.
3. Cost per qualified inquiry, viewing, reservation and deal.
4. Marginal return on additional promotion spend.
5. Views, impressions and contacts as diagnostic platform metrics, not business outcomes.

The system should own the joins Avito cannot own: platform performance + property inventory + CRM funnel + manager response + deal outcome + agency margin.

## What is genuinely present in the repository

### 1. Platform and business data foundations — PARTIAL

Evidence:
- Official-shaped Avito read-only and Stats integration exists under `src/integrations/avito/`.
- Stats ingestion command exists: `scripts/sync-avito-stats.ts`.
- CRM batch import exists: `scripts/import-crm-batch.ts`.
- PostgreSQL stores, source provenance, metric windows, CRM lead events and financial outcome models exist.
- Avito capability matrix distinguishes reference evidence from account-level live verification.

Limitations:
- A CLI for stats synchronization is not proof of a continuously operating, account-connected ingestion service.
- CRM ingestion is currently a validated JSON batch workflow, not a demonstrated live CRM connector.
- The repository does not contain a web dashboard/frontend or a deployed operator-facing product surface.
- The account's actual scopes, enabled products, rate limits, item coverage and spend units remain subject to live verification.
- Property inventory ingestion/source ownership needs a real source and operational runbook.

### 2. Agency-specific analytics and conversion intelligence — PARTIAL

Evidence:
- Funnel, cohort, anomaly, bottleneck, attribution, unit-economics and economic-snapshot modules exist.
- Listing conversion intelligence measures title, description, semantic coverage, cover/media, photo count and response-time features.
- Photo quality, duplicate detection, cover intelligence and gallery ordering modules exist.
- Observational comparisons are explicitly prevented from making causal claims.

Limitations:
- There is no demonstrated real-data proof that these features improve qualified-lead or deal conversion.
- Semantic token coverage is not query-level SEO evidence and does not prove Avito ranking improvement.
- The conversion feature layer currently uses a limited feature vocabulary; it is not yet a complete causal creative-testing system.
- Manager response-time analysis depends on sufficiently complete and correctly linked CRM events.

### 3. Decisions, reporting and workflow — PARTIAL

Evidence:
- Decision engine, portfolio optimizer, work queue, daily brief, management report, shadow report and decision-quality scorecard exist.
- The daily agent cycle composes optimization, work-state reconciliation and conversion observations.

Limitations:
- These are application/report-building modules and scheduled scripts, not a complete operator dashboard.
- No verified production service operation or user adoption is demonstrated by repository tests.
- Recommendation usefulness must be measured against operator actions and subsequent incremental margin.

### 4. Publication and paid promotion execution — GUARDED SCAFFOLDING

Evidence:
- Action plans, approvals, execution audit, reservations, reconciliation, recovery and promotion mutation preflight exist.
- Mutation capability is separated from read-only integration.
- Paid promotion is guarded by preflight, verified-state checks and budget reservations.

Limitations:
- Account/product/API eligibility and exact live contracts still require verification.
- No claim of successful live publication or paid promotion should be made until an authorized account test is completed.
- Autonomous paid promotion remains out of scope until bounded shadow and human-approved stages demonstrate safety and economic value.

### 5. Learning and causal budget experiments — ADVANCED FOUNDATION, NOT YET BUSINESS-VALIDATED

Evidence:
- Content/promotion experiment registries, cohort selection, causal evidence gates and dose-response experiments exist.
- The dose optimizer fails closed when causal curve coverage is incomplete.
- Delayed outcomes require lead-source linkage and financial completeness.

Limitations and risks:
- 90-day financial maturation is a conservative engineering assumption, not yet calibrated to the agency's actual lead-to-deal delay distribution.
- CRM records must consistently carry stable originating lead IDs; legacy data without this linkage cannot prove experiment-level deal attribution.
- The budget optimizer currently ranks opportunities using causal dose-derived impressions multiplied by funnel rates / deal value and may apply a validated pattern adjustment, while final allocation tranches use incremental margin from the causal dose curve. These are different economic estimators. The ranking/gating and allocation economics should be reconciled before any live spend authority is enabled.
- The statistical validity of a dose experiment does not by itself establish that the experiment is representative of the agency's whole inventory or that it improves total portfolio profit.

## Critical alignment findings

### Finding A — product surface is missing

The codebase is primarily a TypeScript backend, scripts, database migrations and tests. There is no operator-facing dashboard/application in the repository. This is not necessarily a reason to build a large UI immediately, but the product needs a minimal way to inspect portfolio economics, blockers, recommendations, evidence and approvals.

### Finding B — end-to-end data is not proven

The intended chain is:

`Avito item → platform metrics/spend → CRM contact → qualified lead → viewing → reservation → deal → contribution margin`

Most domain pieces exist, but the complete chain has not been demonstrated with a real Avito account, real CRM export and reconciled financial records. This is the largest blocker to proving the product's core promise.

### Finding C — economic source of truth is not fully unified

The business objective is contribution margin, but ranking and allocation in the promotion optimizer currently use different calculations. This creates a risk that the system ranks an opportunity using one expected-margin estimate but prices the actual tranche using another. This must be resolved before spend recommendations are trusted.

### Finding D — current maturity window is a placeholder

The 90-day maturity period is a safe initial holdout, not a learned business parameter. It should eventually be derived from the observed distribution of lead-to-deal conversion delays, segmented only where enough reliable data exists.

### Finding E — period ROMI is not yet lead-cohort ROMI

The current `buildEconomicSnapshot` filters financial outcomes by the **deal close timestamp** inside the Avito metric evidence interval, then treats a direct `listingId` as sufficient attribution. It does not require `leadSourceRecordId` to resolve to a lead generated by that listing during the same exposure interval.

This can count a deal closed during the reporting period even when its originating lead predates the Avito exposure window. It can also miss deals from leads generated during the exposure window that close after the metric interval. In other words, the current `FULL_ROMI` label can overstate causal attribution: it is closer to listing-linked period economics than exposure-cohort ROMI.

The promotion-dose experiment path has stronger lead-level linkage checks, but the general economic snapshot does not yet apply the same standard. This is a **P0 semantic correctness issue**. Until corrected, reports must not describe this snapshot as causal ROMI or use it as proof that the current Avito exposure generated the margin.

Required correction:
- define an exposure cohort by stable CRM lead `sourceRecordId` generated within the Avito evidence window;
- link financial deals to that exact lead, matching person and listing/property identity;
- allow the deal to close after exposure, within a declared maturation horizon;
- require financial completeness through the cohort's maturity boundary before interpreting no matched deal as zero;
- separate listing-associated margin, cohort-attributed margin and causal incremental margin in names and reports.

### Finding F — documentation status drift

The root README still describes the repository as an initial structure with functional code to be added, which is no longer true. The roadmap describes phases but does not clearly distinguish implemented code, verified integration, shadow operation and production proof. There is no separately named manifest file in the current repository tree; `docs/MASTER_PROMPT.md` and `docs/ARCHITECTURE.md` currently act as the main product/architecture references.

## What we should NOT do next

- Do not add more statistical complexity to dose experiments until the economic estimator and data chain are reconciled.
- Do not build a second Avito analytics dashboard that simply copies platform metrics.
- Do not add generic AI copy generation or more vanity listing scores without a measured downstream outcome.
- Do not enable unattended publication, messaging or paid promotion based on mock fixtures or reference documentation alone.
- Do not delete the existing experiment, safety, recovery or attribution foundations just because they are not yet connected to live operations.

## Revised priority order

### P0 — Prove the data-to-margin chain
1. Define and document the agency's actual property inventory source and CRM source of truth.\n2. Correct the economic snapshot's period-close attribution so only deals linked to exposure-period leads count toward cohort margin.\n3. Require a financial completeness boundary through the declared lead-to-deal maturation horizon before claiming complete cohort ROMI.
4. Specify stable identity joins: internal property ID, Avito item ID, CRM lead source ID, person key, deal ID.
5. Import a representative historical sample with real redacted records.
6. Reconcile Avito spend/contacts against the cabinet and CRM; reconcile deals and contribution margin against accounting/CRM.
7. Produce coverage, duplicate, missing-link and freshness reports. Unknown remains unknown, never zero.

**Exit criterion:** a reconciled portfolio report can trace platform spend to directly attributed agency margin, with explicit coverage and unresolved rows.

### P1 — Make economics the single decision language
1. Define contribution margin (including agency commission, partner splits, refunds/cancellations and direct variable costs).
2. Define ROMI convention and distinguish revenue ROI, gross margin and contribution margin.
3. Use one economic estimator for opportunity eligibility, ranking and allocation.
4. Keep causal promotion response as the source for marginal spend response; observational funnel rates may be diagnostics/prior inputs only if explicitly uncertainty-adjusted and never presented as causal.
5. Add counterfactual / holdout comparison for incremental portfolio profit.

**Exit criterion:** every recommendation exposes baseline, expected incremental margin, spend, uncertainty, assumptions and reason it is eligible.

### P2 — Turn conversion intelligence into measurable experiments
1. Start with a small set of high-value factors: cover photo, photo order, title, opening hook, description structure and response speed.
2. Record content/media versions and exact exposure periods.
3. Compare qualified leads and deals, not just views or contacts.
4. Use observational signals to prioritize hypotheses, never to claim causality.
5. Build a learning report showing sample size, confounders, confidence and business impact.

**Exit criterion:** at least one repeatable experiment produces defensible evidence of improved qualified-lead or deal economics.

### P3 — Minimal operator product
Build only the surfaces needed to operate and trust the system:
- portfolio economics and data-quality coverage;
- prioritized opportunities / bottlenecks;
- evidence and explanation behind each recommendation;
- approval queue and execution status;
- alerts and daily/weekly management report.

Prefer an API/reporting surface first if it is materially faster than a full dashboard.

**Exit criterion:** an operator can understand, approve/reject and audit the agent's recommendations without reading logs or database tables.

### P4 — Verify live Avito integration and staged execution
1. Complete account connectivity and capability checks.
2. Verify item synchronization, metrics coverage, spend units, rate limits and product scopes.
3. Run read-only shadow operation.
4. Enable only human-approved reversible mutations with low limits.
5. Measure errors, moderation outcomes, spend variance and incremental business results.
6. Consider narrow L3 autonomy only after the previous stages pass.

**Exit criterion:** a documented live pilot with rollback, audit and explicit unit-economics lift.

## Product success metrics

North-star:
- Incremental contribution margin attributable to the agent, net of incremental Avito spend and other variable costs.

Guardrails:
- qualified leads, deal count and conversion;
- cost per qualified lead / viewing / deal;
- full-Romi data coverage and direct attribution rate;
- budget forecast error and overspend incidents;
- moderation/rejection incidents;
- execution failure / duplicate mutation rate;
- operator time saved;
- percentage of recommendations accepted and their realized impact.

## Audit decision

**Keep the strategic direction. Change the development sequence.**

The next meaningful engineering work should be P0/P1: data-to-margin reconciliation and one consistent economic decision model. The daily snapshot's close-date attribution and post-window deal loading have been corrected in code, but the 90-day maturity assumption and all cohort-linkage rules still require validation against representative agency CRM history. Do not deepen the dose experiment engine until those foundations are connected to representative real data.
