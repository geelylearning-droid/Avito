# Agency Financial Center

## Purpose

The financial center adds agency-level economics on top of Avito's own statistics. Avito remains the source of platform metrics; CRM and the agency accounting source remain the sources of qualified leads and contribution margin.

## Current daily output

The daily agent builds a 90-day-matured economic snapshot from CRM exposure cohorts and produces:
- observed spend subtotal;
- observed qualified-lead subtotal;
- cost per qualified lead only when the whole included inventory has spend and qualified-lead coverage;
- attributed contribution margin, net contribution after Avito spend and portfolio ROMI only when every included listing has FULL_ROMI and attribution coverage is complete;
- listing leaders ranked by net contribution after Avito spend per ruble, but only for listings with FULL_ROMI evidence;
- coverage counters and explicit limitations.

Negative contribution margin is preserved. It is not clamped to zero.

## Fail-closed portfolio scope

The daily report does not claim complete agency-wide economics unless:
- inventory source is available;
- agency ownership verification is VERIFIED;
- every active Avito listing is represented in the analytic listing set;
- no active listing is missing current content;
- no property has multiple active Avito listings that make property-only attribution ambiguous;
- every included listing has FULL_ROMI;
- financial attribution is complete.

If these conditions are not met, known subtotals remain visible, but portfolio CPQL / ROMI are withheld as appropriate. This prevents partial data from looking like a complete agency result.


## Monthly promotion budget forecast

The daily agent also calculates a conservative monthly run-rate projection from the latest exact Avito Stats comparison window.

Rules:
- requires a complete Avito account scope, non-null platform spend, a fresh exact window of at least seven days, and a configured monthly cap;
- uses Avito Stats spend as the platform-spend source; a mismatch with the agent ledger is surfaced as a limitation, not silently assigned to manual spend;
- projects the observed average daily spend across the current UTC calendar month;
- reports `WITHIN_CAP`, `AT_RISK`, `OVER_CAP` or `INSUFFICIENT_DATA`;
- does not claim month-to-date actuals, available balance or remaining budget. Those require a month-to-date exact Stats window and complete reconciliation.

The projection is a run-rate scenario, not a causal forecast. It assumes the recent daily spend rate remains constant. No budget mutation is triggered by this report.

## Deliberate exclusions

- Platform contacts are not substituted for qualified leads.
- Unknown spend, leads or margin are not converted to zero.
- Observational ROMI is not causal incremental lift.
- This report does not estimate month-end forecast or available account balance until complete spend reconciliation and a reliable historical time series exist.
- It does not duplicate Avito's native analytics; it joins platform spend to CRM and agency margin.

## Read-only API

When Content Studio is started with `DATABASE_URL`, the latest persisted daily financial-center report is available at:

`GET /api/financial-center/latest`

The endpoint reads the latest `agent_run_history.summary` and returns the financial center together with promotion-spend, monthly run-rate forecast, CRM data and accounting reconciliation evidence. Content Studio renders these fields in a read-only operator panel with coverage, spend, qualified leads, CPQL, margin, net contribution, ROMI, reconciliation and forecast status. It also displays the daily portfolio's validated marginal dose-response cuts/additions and experiment evidence; average ROMI or observational funnel rates are not used to authorize marginal budget changes. It does not trigger a new run or perform mutations. The server is intended for local use; do not expose it publicly without authentication and TLS.

## Next steps

1. Validate inventory ownership and full Stats coverage against the live Avito account.
2. Validate qualified-lead stages and financial margin with real CRM/accounting exports.
3. Persist a daily financial-center history and calculate a month-end forecast only from reconciled periods.
4. Add a minimal operator view for portfolio economics, blockers, sources and listing-level decisions.
