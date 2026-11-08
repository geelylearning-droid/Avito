# Agency Financial Center

## Purpose

The financial center adds agency-level economics on top of Avito's own statistics. Avito remains the source of platform metrics; CRM and the agency accounting source remain the sources of qualified leads and contribution margin.

## Current daily output

The daily agent builds a 90-day-matured economic snapshot from CRM exposure cohorts and produces:
- observed spend subtotal;
- observed qualified-lead subtotal;
- contact-cohort qualified-lead cost only when the included listing scope has spend and complete CRM event-history coverage, with later stages linked by stable source ID to the original CONTACT event; legacy unlinked events block the affected cohort;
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

## Daily listing trend monitoring

The daily agent also derives listing-level trends from exact, non-overlapping 24-hour UTC Avito metric windows. It compares the latest seven completed UTC days with the immediately preceding seven days for:
- weekly qualified-stage-event volume by status date, including a zero-event collapse signal when the previous period had at least three qualified events;
- operational CPQL by qualification-status date, only when each day has spend and complete CRM qualified-stage coverage, with at least three qualified events in each comparison period; it is not an acquisition-cohort CPQL until CRM supplies a stable stage-to-originating-CONTACT link;
- Avito view-to-contact rate, only when each period has at least 100 views and non-zero contacts.

A 20% relative change is the default signal threshold. These are observational warning signals, not causal explanations and not instructions to mutate budgets.

Net contribution per advertising ruble is compared only across two adjacent seven-day groups of **matured daily cohorts**. Each cohort must have reached the configured 90-day financial maturity horizon, both CRM completeness watermarks must cover its boundaries, and all lead/deal attribution must pass the direct-identity checks. This financial trend is therefore delayed by approximately 90 days.

Historical listing identity is deliberately strict: property-only or unscoped CRM CONTACT events and property-only deal outcomes are not assigned to a listing based on today's active-listing map. Conflicting listing/property identities also fail closed. Such records make the affected historical cohort incomplete. The current trend scope is limited to listings present in the loaded analytics dataset; it is not a guarantee of full account inventory. Portfolio-level trend alerts are withheld because the database does not yet contain verified historical inventory/ownership snapshots. Exact daily Avito windows are also required; longer or overlapping Stats windows do not get split or treated as daily observations.

Daily observations are stored idempotently in `daily_listing_trend_observations`, keyed by listing and UTC day. A later run can mature the same cohort when CRM financial completeness advances; an older or immature sync cannot overwrite newer complete evidence. The compact signal report remains in `agent_run_history` and is available through the financial-center read-only API. Later CRM stages are attributed to the originating CONTACT via `originatingContactSourceRecordId`; the importer validates event identity, person, chronology and compatible listing/property identifiers. Legacy unlinked stage events remain importable but cannot contribute to cohort conversion counts. Daily history stores CONTACT, QUALIFIED, VIEWING, RESERVATION, DEAL and LOST counts for complete cohorts. To avoid right-censoring, stage progression and CPQL use only cohorts observed for the same fixed 90-day period after the CONTACT day; the 90-day horizon is an initial conservative policy and must be calibrated from actual agency lead-to-stage delay distributions. The same mature cohorts also produce CONTACT→QUALIFIED, CONTACT→VIEWING, CONTACT→RESERVATION, CONTACT→DEAL and CONTACT→LOST-event rates; LOST means the contact had at least one LOST transition in the 90-day window, not necessarily that its final state is lost. Rising LOST-event rate is treated as deterioration, while rising positive-stage conversion is improvement. Current Avito view-to-contact conversion remains a separate recent seven-day signal.

## Deliberate exclusions

- Platform contacts are not substituted for qualified leads.
- Unknown spend, leads or margin are not converted to zero.
- Observational ROMI is not causal incremental lift.
- The monthly budget run-rate is a scenario, not a verified month-end actual-spend or profit forecast; no remaining account balance is claimed without a month-to-date exact Stats window and full account reconciliation.
- It does not duplicate Avito's native analytics; it joins platform spend to CRM and agency margin.

## Read-only API

When Content Studio is started with `DATABASE_URL`, the latest persisted daily financial-center report is available at:

`GET /api/financial-center/latest`

The endpoint reads the latest `agent_run_history.summary` and returns the financial center together with promotion-spend, monthly run-rate forecast, CRM data and accounting reconciliation evidence. Content Studio renders these fields in a read-only operator panel with coverage, spend, qualified leads, CPQL, margin, net contribution, ROMI, reconciliation and forecast status. It also displays listing-level daily trend signals and the daily portfolio's validated marginal dose-response cuts/additions; average ROMI or observational funnel rates are not used to authorize marginal budget changes. Listing history is available through `GET /api/financial-center/trends/:listingId?days=30` (1–180 days). The API is read-only and does not trigger a new run or perform mutations. The server is intended for local use; do not expose it publicly without authentication and TLS.

## Next steps

1. Validate inventory ownership and full Stats coverage against the live Avito account.
2. Validate the originating-CONTACT event link against a real CRM event-history export; then validate cohort conversion and financial margin with real CRM/accounting data.
3. Validate daily observation coverage and month-to-date Avito Stats reconciliation against live account exports; only then improve the run-rate scenario into a verified month-end spend and profit forecast.
4. Validate listing-level history, financial attribution and operator decisions against real agency CRM/accounting data; add historical inventory snapshots before portfolio-level trends.
