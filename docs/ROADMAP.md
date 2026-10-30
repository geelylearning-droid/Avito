# Roadmap

## Phase 0 — Foundation
- canonical architecture and domain boundaries;
- source inventory and provenance;
- official Avito capability matrix;
- security model and autonomy policy;
- database model;
- test strategy.

**Exit:** we know what data/actions exist and which are verified.

## Phase 1 — Observe (L0)
- property ingestion;
- Avito read-only integration;
- listing/status synchronization;
- metrics ingestion;
- lead/CRM ingestion;
- canonical dashboard;
- anomaly detection.

**Exit:** trustworthy read-only digital twin of the Avito channel.

## Phase 2 — Analyze & Recommend (L1)
- cohort engine;
- funnel diagnostics;
- Content Engine;
- Photo Intelligence;
- compliance preflight;
- bottleneck detector;
- decision objects with evidence/confidence/economic estimate;
- reports and work queue.

**Exit:** recommendations are reproducible and explainable.

## Phase 3 — Approve & Execute (L2)
- approval queue;
- publication lifecycle;
- safe listing mutations supported by verified APIs;
- budget/promotion plans;
- deterministic guardrails;
- execution journal;
- uncertain-result reconciliation.

**Exit:** human-approved actions can be executed safely end-to-end.

## Phase 4 — Measure & Learn
- experiment registry;
- outcome evaluator;
- causal-safety checks;
- pattern/evidence store;
- rollback conditions;
- learning priors that cannot bypass safety.

**Exit:** system learns from controlled evidence rather than raw correlations.

## Phase 5 — Bounded Autonomy (L3)
- policy-scoped reversible actions;
- per-action/per-day/per-account financial limits;
- concurrency-safe reservations;
- circuit breakers;
- anomaly auto-stop;
- operator kill switch.

**Exit:** autonomous actions are narrow, reversible, observable and economically bounded.

## Phase 6 — Optimization
- portfolio allocation;
- profit/qualified-lead objective;
- forecasting;
- opportunity sizing;
- simulator/stress lab;
- continuous compliance/source verification.

## Current priority

Do **not** start by implementing broad L3 automation. Build the reliable L0/L1 data and decision foundation first, then enable L2 mutations behind approval.

### Value-first priority after the safety foundation

The project must not recreate Avito Pro features merely to own an internal copy. Before implementing a new capability, classify it:

| Candidate | If Avito already provides it reliably | Agency AI responsibility |
|---|---|---|
| Impressions / views / contacts / platform spend | Ingest via verified official interface | Preserve history/provenance; join to downstream outcomes |
| Platform listing status / promotion state | Synchronize | Detect inconsistencies and decide safe next action |
| Native descriptive analytics | Reuse underlying data where available | Add cohort, causal and economic interpretation |
| Qualified lead / viewing / reservation / deal | Not assumed to be Avito-owned | Ingest from CRM and attribute to listing/campaign |
| Revenue / contribution margin | Agency source of truth | Compute profit and ROMI |
| Budget allocation | Use Avito as execution surface | Optimize marginal return across the portfolio |
| Text/photo recommendations | Use platform signals as evidence | Test changes against qualified outcomes, not vanity metrics |

Immediate engineering order:
1. complete trustworthy Avito ingestion and source ownership;
2. make CRM/deal/margin attribution a first-class production path;
3. expose unit economics from spend to margin and ROMI;
4. rank budget opportunities by expected marginal economic return with uncertainty;
5. close experiments into the knowledge base only on eligible evidence;
6. enable additional mutations only where they unlock measured economic value.

A feature that duplicates an existing Avito capability without adding agency-specific economic, causal, safety, or learning value is out of scope by default.
