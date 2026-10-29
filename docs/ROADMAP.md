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
