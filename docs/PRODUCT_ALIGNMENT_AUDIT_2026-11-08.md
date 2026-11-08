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

### Finding C — economic source of truth aligned in code; live validation remains

**Resolved in code on 2026-11-08.** Budget ranking and funded additions now use the same validated causal dose-segment incremental contribution margin. Historical funnel rates and average cohort ROMI remain diagnostics only; validated creative-pattern effects do not inflate paid-spend economics. Budget cuts require a fresh exact-scope causal curve, exact alignment of current spend to its highest dose segment, and are capped at that segment.

This closes the estimator mismatch in the code path, but does not establish that the curve is representative of the agency's inventory or that the optimizer improves total portfolio profit. Live-data validation and a portfolio-level counterfactual remain open.

### Finding D — current maturity window is a placeholder

The 90-day maturity period is a safe initial holdout, not a learned business parameter. It should eventually be derived from the observed distribution of lead-to-deal conversion delays, segmented only where enough reliable data exists.

### Finding E — period-close attribution replaced by exposure-cohort attribution

**Code correction implemented; real-data validation remains open.**

The daily economic snapshot now:
- defines the exposure cohort from CRM `CONTACT` events with stable source IDs inside the contiguous Avito evidence interval;
- attributes a financial deal only through the exact `leadSourceRecordId`, matching person, direct listing identity and event chronology;
- loads deal closures after the exposure interval through the shared 90-day maturation horizon;
- requires a separate CRM lead completeness watermark through exposure end and a financial completeness watermark through cohort maturity;
- excludes known deals linked to leads outside the exposure cohort and blocks unknown/unlinked outcomes;
- records zero cohort margin only after both completeness gates and the maturity boundary pass.

The 90-day horizon is still an engineering assumption, not an agency-calibrated parameter. The resulting cohort-associated ROMI is not causal incremental lift; a counterfactual or valid experiment is still required for that claim. Real CRM exports must verify source ID stability, contact-event semantics, watermark guarantees and the actual lead-to-deal delay distribution.

### Finding F — documentation status drift

The root README still describes the repository as an initial structure with functional code to be added, which is no longer true. The roadmap describes phases but does not clearly distinguish implemented code, verified integration, shadow operation and production proof. There is no separately named manifest file in the current repository tree; `docs/MASTER_PROMPT.md` and `docs/ARCHITECTURE.md` currently act as the main product/architecture references.

## What we should NOT do next

- Do not add more statistical complexity to dose experiments until the aligned estimator is validated against representative live CRM, accounting and Avito data.
- Do not build a second Avito analytics dashboard that simply copies platform metrics.
- Do not add generic AI copy generation or more vanity listing scores without a measured downstream outcome.
- Do not enable unattended publication, messaging or paid promotion based on mock fixtures or reference documentation alone.
- Do not delete the existing experiment, safety, recovery or attribution foundations just because they are not yet connected to live operations.

## Revised priority order

### P0 — Prove the data-to-margin chain
1. Define and document the agency's actual property inventory source and CRM source of truth.
2. Verify that the CRM can export immutable CONTACT events and stable lead source IDs, not only mutable current-state lead rows.
3. Validate the separate lead and financial completeness watermark guarantees with the CRM/accounting export process.
4. Calibrate the shared 90-day maturation assumption against the agency's actual lead-to-deal delay distribution.
5. Import a representative historical sample with real redacted records.
6. Reconcile Avito spend/contacts against the cabinet and CRM; reconcile deals and contribution margin against accounting/CRM.
7. Produce coverage, duplicate, missing-link and freshness reports. Unknown remains unknown, never zero.

**Exit criterion:** a reconciled portfolio report can trace platform spend to directly attributed agency margin, with explicit coverage and unresolved rows.

### P1 — Make economics the single decision language
**Code-level estimator alignment implemented; business validation remains.**
1. Validate the agency's contribution-margin definition (commission, partner splits, refunds/cancellations and direct variable costs).
2. Confirm ROMI conventions and distinguish revenue ROI, gross margin and contribution margin.
3. Keep one causal dose-segment estimator for paid-spend eligibility, ranking, funding and bounded cuts.
4. Keep observational funnel rates and average cohort ROMI diagnostic; never present them as marginal causal return.
5. Add a portfolio-level counterfactual / holdout comparison for incremental profit.

**Exit criterion:** every recommendation exposes baseline, expected incremental margin, spend, uncertainty, assumptions and reason it is eligible, and the portfolio effect is measured against a credible counterfactual.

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

P1's code-level estimator mismatch is now resolved. The next meaningful work returns to P0: validate the data-to-margin chain against representative agency CRM/accounting exports and real Avito statistics, calibrate the 90-day maturity assumption, and confirm that the causal dose curve applies to the intended inventory scope. Only then should we deepen the dose experiment engine or move toward a live pilot.
