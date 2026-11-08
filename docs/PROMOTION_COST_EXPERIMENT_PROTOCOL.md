# Promotion cost experiments — operating protocol

## Purpose

Estimate the incremental effect of controlled promotion budgets for our own real-estate listings. This is not an auction crawler and does not estimate competitor spend. It must distinguish:
- current Avito VAS price quote for a service slug;
- CPX bid/budget recommendations, when the API returns them;
- planned experiment dose;
- actual promotion spend from Avito Stats or a reconciled account source;
- search position observed under a documented search context;
- impressions and downstream qualified-lead / deal margin outcomes.

A VAS price is the current price of a named service for one own listing. It is not a guaranteed price for top-N search placement and must never be described as an auction bid.

## Read-only VAS price lookup

Content Studio calls `POST /core/v1/accounts/{userId}/vas/prices` with `{ "itemIds": [<own item id>] }`, after reading the account ID from `GET /core/v1/accounts/self`. The API returns service slugs and current/old prices for each requested item. The integration:
- validates item IDs, response identity, service slugs and non-negative prices;
- records immutable timestamped price snapshots;
- does not call any VAS purchase or mutation endpoint;
- displays an empty service list as "no services returned", not as a zero price;
- treats 401/403/404 as unavailable for this account/item, not proof that real-estate category is globally unsupported.

Price units from the VAS response are rubles; snapshots are stored in kopecks. A new lookup is needed to refresh the quote because price and eligibility may change by item, category, region, account and time.

## Listing profitability ranking

The read-only endpoint `GET /api/promotion-intelligence/report` exposes `profitabilityRanking`. It ranks our own listings only when the observation has FULL_ROMI evidence, positive measured Avito spend and directly attributable matured financial outcomes. Ranking is by realized contribution-margin ROMI, with net contribution after Avito spend as a tie-breaker. It also returns qualified-lead cost and cost per deal when available.

This is descriptive historical performance, not proof that the next advertising ruble will earn the same return. Incomplete cohorts are counted as excluded, never assigned a zero or guessed ROMI. Budget increases must continue to use the separate causal dose-response evidence below; average ROMI alone is not permission to scale.

## Four-arm dose experiment already supported by the learning engine

The existing promotion-dose planner is the intended controlled calibration mechanism. Its current guardrails are:
1. One comparable cohort must contain at least 40 independent listings (minimum 10 per arm).
2. Scope is exact versioned cohort context: property type, residential complex, rooms, price band and area band.
3. A property with multiple live Avito listings is excluded to avoid self-cannibalization and correlated units across arms.
4. Listings are assigned deterministically at random into CONTROL, LOW, MEDIUM and HIGH arms. Targets are 0, 1x, 2x and 3x the configured incremental dose.
5. The registered measurement window is at least 3 days. Do not change title, photos, description, price or response workflow during the budget test.
6. Actual spend and impressions must cover the full registered interval without gaps or overlaps and must match the assigned spend exactly; otherwise that listing contributes no dose evidence.
7. CRM financial outcomes mature for 90 days. Full causal eligibility requires direct lead-to-deal financial attribution and the adjusted incremental margin lower bound to exceed incremental spend.
8. A planned internal assignment is not evidence that Avito actually delivered a dose. Execution must be reconciled and activated through the existing Execution Safety Layer. Paid mutations remain disabled until the current endpoint, category eligibility, approval and spend caps are verified.

## Search position measurement alongside the dose test

Position is a secondary visibility outcome, not a substitute for impressions, qualified leads or margin. For each manual observation record:
- exact query and city;
- organic/promoted/unknown placement;
- mobile/desktop;
- sort order and filters;
- position and observation timestamp.

Use the same clean, logged-out or otherwise consistently defined observation conditions for every arm. Do not automate public search extraction unless an approved API/provider and current Avito terms explicitly permit it. Search results can be personalized and dynamic; record uncertainty.

## Decision language

Allowed:
- "Avito returned this VAS price for our listing at this timestamp."
- "This tested dose was associated with this observed position under the recorded search context."
- "This randomized cohort produced an estimated incremental impression/margin response, subject to the experiment's evidence gates."

Not allowed:
- "This is the competitor's bid."
- "This amount guarantees top 1."
- "The minimum top-1 budget is X" before a successful, replicated controlled experiment.
- Treating an empty/missing API field as zero or treating a failed lookup as proof of category-wide unavailability.

## Pilot readiness checklist

Before a live pilot:
- at least 40 eligible independent active listings in one strict cohort;
- current Avito API credentials and account/item access;
- VAS read probe successful for real-estate items;
- CPX read probe result captured separately, if available;
- Stats v2 impressions and promoSpending reconciled against account values;
- search measurement protocol agreed and recorded;
- CRM source IDs and financial attribution coverage validated;
- explicit human approval, daily cap, per-listing cap, rollback and spend reconciliation for any paid change.

Until then the engine can plan and analyze, but it must not autonomously buy promotion.


## Unified evidence report

The Content Studio report joins each position observation to the exact Avito Stats window for that listing and spend interval, CRM lead events and first-response data in the same interval, and linked deal outcomes/margin in the same interval. It also attaches the latest VAS and CPX read-only snapshots captured at or before the position observation. Missing sources are displayed as unknown, never zero.

Interpretation limits:
- VAS is a named service quote, CPX is the platform's returned bid/budget forecast, and neither proves a purchase or a rank guarantee.
- Stats impressions/views/contacts are platform outcomes; CRM qualified leads and response time are separate funnel outcomes.
- Deal count/margin are only the linked outcomes recorded in the selected interval; missing rows do not prove zero deals or complete CRM/accounting coverage.
- A position snapshot is a single observed rank under a particular query context. It is not continuous rank history.
- This joined view is observational. It does not prove that a quote or spend caused the rank or lead result.


## AI promotion budget advisor (advisory-only)

Content Studio now produces a per-listing recommendation from the joined promotion evidence. The advisor groups observations by the same listing and exact search context (city, query, property type, rooms, placement, device, sort order and filters), then deduplicates repeated records for the same exact spend window.

Current conservative signals:
- **Review reduction**: only for confirmed promoted placement, at least two distinct windows, positive recorded spend, complete Avito impressions/views/contacts in every window, at least 200 impressions and 30 views in aggregate, and zero Avito contacts. This asks an operator to review price, listing content and audience fit; it does not pause or reduce spend automatically.
- **Scale candidate**: only for confirmed promoted placement, at least three windows, positive spend, complete Avito Stats and CRM in every window, at least one qualified lead, and cost per qualified lead no more than 80% of the median for at least two other listings in the same exact search cohort. This is a candidate for a small controlled test, not an instruction to increase the budget.
- **Maintain**: contacts exist but evidence is not strong enough to justify scaling.
- **Review tracking**: one or more exact Avito Stats windows are missing.
- **Collect data**: evidence is sparse, placement is organic/unknown, or no safe directional rule applies.

Cost per contact = recorded spend across unique windows / Avito contacts across those windows. Cost per qualified lead = recorded spend / CRM qualified leads only when CRM is present in every window. Missing values remain unknown. A zero denominator does not produce a cost.

The advisor intentionally does not optimize for deal profit yet. Financial outcomes require verified lead-to-deal attribution, accounting coverage and a matured 90-day outcome horizon; same-window deal totals are not sufficient to prove which promotion generated a deal. No automatic budget mutation, VAS purchase or CPX execution is enabled.


## Agency portfolio budget readiness

The Content Studio report now summarizes mature listing-level economics across the active Avito portfolio. It separates positive FULL_ROMI, non-positive FULL_ROMI, and incomplete financial evidence, and shows up to five historical positive-ROMI leaders.

This is a historical portfolio diagnostic, not a ranking of marginal budget returns. A listing with positive average ROMI may still have diminishing or negative marginal response to additional spend. The report therefore does not assign incremental rubles. Actual budget reallocation remains blocked until a fresh, exact-scope, causally validated randomized dose-response curve supports the proposed spend tranche. No automatic budget mutation is enabled.


## CRM completeness gate for dose learning

A dose observation may record zero contribution margin only when **both** CRM lead-event and CRM financial sync watermarks cover the required boundaries. During an open exposure window, the lead watermark must cover the observation boundary; once exposure closes, it must cover the registered exposure end. The financial watermark must cover the observation boundary while collecting interim evidence and the full 90-day maturity boundary before final evaluation. A missing or lagging lead watermark is not evidence of zero leads or zero deals; the listing contributes no dose observation until completeness is certified.


## Promotion dose-response learning history

Migration `0046_promotion_dose_evaluation_history.sql` adds an append-only timeline of dose-response evaluations. Each evaluation is written alongside the current per-experiment snapshot; duplicate writes for the same experiment and evaluation timestamp are ignored. The migration backfills the last available evaluation for experiments created before this history was introduced.

The Content Studio report now displays:
- total experiments and their current lifecycle status;
- sample sizes assigned to CONTROL / LOW / MEDIUM / HIGH;
- the latest evaluation, its confidence, causal eligibility and dose segments;
- the sequence of saved evaluations, including changes from insufficient data to a final result;
- fresh, high-confidence causal findings about diminishing impressions per additional ruble.

A finding is considered current only when the latest evaluation is VALIDATED, causalEligible, HIGH confidence, and has a valid future `staleAfter`. Findings are scoped to the exact experiment cohort and are never generalized to other complexes or market segments. No budget, VAS, CPX or listing mutation is triggered by this report.


## Conservative optimal tested-dose forecast

The dose evaluator now separates two questions:
1. Is the randomized response curve causally identifiable and statistically usable?
2. Is each adjacent spend tranche economically worth funding?

A mature curve can be VALIDATED even when one or more higher spend tranches are unprofitable. Each segment stores a conservative lower and upper confidence bound for incremental contribution margin, plus a lower bound for incremental impressions. The budget forecast:
- starts at the zero-spend control arm and walks LOW → MEDIUM → HIGH in order;
- recommends the highest tested tier for which **every preceding tranche** has a lower confidence bound of incremental margin strictly above incremental spend;
- stops at the first unproven or loss-making tranche; it cannot skip a bad middle tranche to fund a higher tier;
- uses no interpolation or extrapolation beyond the tested arm values;
- refuses legacy curves without the new confidence bounds, stale curves, incomplete curves, and curves without high-confidence causal eligibility.

For budget increases, the allocator now prices each tranche using its conservative margin lower bound, not the point estimate. If the next tranche is not proven profitable, later tranches are not funded. For budget reductions, a cut is considered only when even the optimistic upper confidence bound of the final marginal tranche does not exceed its spend. Uncertainty therefore leads to hold/collect-data, not a speculative change.

The Content Studio displays the recommended tested spend tier and the confidence-bound economics for each tranche. This is a cohort-level recommendation tied to the exact experiment scope; it is not a claim that every individual listing has an identical response. It does not execute any paid mutation. A future per-listing recommendation must first align the listing's current spend measurement window with the experiment window and verify that the listing belongs to the exact cohort.


## Listing-level budget alignment and separate evidence windows

A cohort curve is not attached to a live listing merely because its scope key matches. Before an individual listing can use it, the system now requires:
- a recent Avito spend window ending no more than 48 hours before evaluation;
- complete, gap-free, non-overlapping Avito spend windows covering exactly the same duration as the randomized experiment;
- spend recorded for every interval;
- the resulting total spend to equal one of the experiment's actually tested arm levels exactly.

The system does not interpolate a listing whose current spend falls between tested levels. It does not treat missing spend as zero. Old curves without their experiment measurement window cannot authorize listing-level decisions.

Financial attribution and current spend are deliberately separated. The daily agent selects each listing's latest contiguous Avito measurement run whose end is at least the full lead-to-deal maturation horizon in the past for ROMI/CRM attribution. Separately, the current spend resolver uses the latest recent window of the experiment's duration to align the listing with a tested dose arm. The mature financial cohort must not be confused with the current spend period.

Budget allocation funds only complete, sequentially tested marginal tranches. If the agency's remaining daily budget cannot cover a full tranche, it stays unallocated rather than funding a partial, untested dose. Cuts are likewise limited to a listing whose current spend exactly matches the tested HIGH tier and whose optimistic margin bound fails to cover the final marginal spend. This remains a recommendation/action-plan layer only; platform mutations stay blocked.


## Agency-managed daily and monthly budget envelope

The daily agent now applies two independent ceilings to every portfolio recommendation:
- `AGENT_PROMOTION_DAILY_BUDGET_KOPECKS`;
- `AGENT_PROMOTION_MONTHLY_BUDGET_KOPECKS`.

Both values are integer kopecks. Promotion optimization refuses to start when either cap is missing or invalid. Available budget is the smaller of the remaining daily and monthly envelopes after subtracting:
1. financial reservations and committed amounts recorded in `financial_ledger`;
2. still-live, unexpired Avito action plans with a positive financial commitment that have not yet entered the ledger.

A live proposal therefore consumes recommendation capacity and cannot be duplicated by a later daily run. The current plan is excluded from its own atomic reservation check; all other live financial action plans share the same envelope. The reservation transaction takes UTC day and month advisory locks and rechecks both envelopes before reserving. Promotion execution also requires a monthly cap in the execution policy, in addition to the daily cap.

**Scope limitation:** this is an envelope for agency-managed, recorded commitments and live agent proposals. It does not include manually purchased Avito services, spend outside this agent, or any external campaign/account that has not been reconciled into the financial ledger. It must not be represented as a complete Avito account spend cap until Stats/finance reconciliation covers all account spend. Paid mutations remain disabled pending live-account validation and explicit approval.
