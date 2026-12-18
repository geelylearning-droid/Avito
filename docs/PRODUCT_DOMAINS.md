# Product domains — three independent directions

> **Architecture decision (2026-11-09).** Content Studio consists of three separate product directions: Publication, Analytics & Optimization, and Competitive Intelligence Lab. They share canonical data and a governed knowledge layer, but they are not one mixed workflow.

## 1. Product map

| Direction | Primary question | Primary output |
|---|---|---|
| **1. Publication** | How do we prepare a truthful, persuasive listing for publication? | A complete, reviewed listing package |
| **2. Analytics & Optimization** | How are our own listings performing, why, and what should change to improve economics? | Evidence-based diagnostics, prioritized recommendations and measured outcomes |
| **3. Competitive Intelligence Lab** | What are competitors doing, what appears promising, and what can we responsibly adapt? | Structured market observations, research findings and reusable hypotheses |

These are three separate product surfaces and operating workflows. They may exchange approved data and findings; one must not silently become a step inside another.

## 2. Direction 1 — Publication

Publication is the production workspace for creating our own listing.

Scope:
1. Ingest the property's passport and verified facts.
2. Generate titles using the established title-writing process.
3. Generate the description using the established description standard.
4. Upload and manage the property's own photographs.
5. Analyze photo quality, choose a cover candidate and recommend gallery order.
6. Run fact, compliance and completeness checks.
7. Present a reviewed, ready-to-publish listing package.

Publication may use approved templates, accumulated knowledge, validated patterns and recommendations produced elsewhere in the product. It does **not** trigger a full competitor investigation for every property or every listing. Competitor research is not a required per-listing publication step.

Publication output is a prepared listing package. It is not proof of live publication or performance.

## 3. Direction 2 — Analytics & Optimization

This is a dedicated analytical workspace for **our own listings**. Its purpose is to understand performance and improve qualified demand, contribution margin and return on advertising spend.

### 3.1 What it analyzes

- Listing identity, status, age and change history.
- Asking price, price per square metre and price competitiveness.
- Search visibility and position history, with query, geography, filters and observation context preserved where available.
- Platform funnel: impressions, views, contacts, calls/messages and favourites, to the extent the source exposes each metric.
- Agency funnel: qualified leads, viewings, reservations, deals and contribution margin, when authoritative business data becomes available.
- Promotion spend, other attributable costs, cost per contact and qualified lead, ROI/ROMI and marginal return.
- Listing-level and portfolio-level performance, with comparable cohorts and explicit data-coverage indicators.

Avito-native metrics should be ingested from official/allowed Avito sources when available rather than recreated as a duplicate analytics product. The value added here is the agency-specific interpretation: joining platform signals with property context, costs, lead quality, deals and margin; maintaining history; detecting bottlenecks; and recommending economically meaningful action.

### 3.2 Recommendation loop

For each detected issue, the system should produce:
- observed facts and source/time window;
- comparison cohort and data coverage;
- diagnosis, clearly separated from assumptions;
- one or more hypotheses;
- proposed action (change, add, remove, test or leave unchanged);
- expected mechanism and possible economic effect;
- confidence, uncertainty, cost, risk and rollback/measurement plan.

Possible actions include revising a title or description, replacing/reordering photos, reconsidering price, changing promotion strategy, reducing wasteful spend, or reallocating budget to listings with better validated marginal return.

The system must not equate a high search position with profitability, views with qualified leads, favourites with contacts, or correlation with causation. It must report **"insufficient data"** when evidence or sample size is inadequate. Recommendations should be tested and outcomes measured before a pattern is treated as proven.

Analytics does not run a broad competitor investigation for every owned listing. It may consume reusable market findings from the Competitive Intelligence Lab as contextual hypotheses, while evaluating actual outcomes on our own listing data.

## 4. Direction 3 — Competitive Intelligence Lab

This is an independent research workspace for studying the market and competitor behavior across defined segments and cohorts. Its job is not to produce each of our listings; it is to build a reusable evidence base about the competitive environment.

Research areas:
- **Search and ranking:** which competitor listings appear near the top or bottom for defined queries, locations and observation contexts; how positions change over time.
- **Promotion:** visible promotion labels and observed ranking changes; where reliable public or authorized evidence exists, estimates/ranges of likely promotion spend and placement economics. Never present an inferred spend as a confirmed competitor budget.
- **Photos:** covers, room/scene mix, gallery composition, sequence and observable visual patterns.
- **Titles and descriptions:** semantic structures, hooks, buyer arguments, factual specificity, CTAs, lead magnets and wording patterns.
- **Market context:** price bands, property attributes, listing lifecycle and other comparable-segment characteristics.

The lab must distinguish:
1. **Observed frequency** — how often a tactic appears.
2. **Observed association** — whether it co-occurs with a measurable outcome in a comparable sample.
3. **Validated effectiveness** — whether credible evidence supports a causal or repeatable performance effect.

Popularity is not proof of effectiveness. Do not blindly copy common competitor phrases or creative choices. Adapt only tactics that fit the real facts of our property, audience, brand and compliance constraints. Preserve source, observation time, sample size, segment definition and confidence. If competitor views, contacts, conversion or spend are not observable from a reliable source, mark them unavailable or estimate them explicitly with method and uncertainty; never invent them.

The lab conducts research at the market/segment/cohort level or on explicitly selected research subjects. It is **not automatically invoked for every listing**.

## 5. Shared data and knowledge layer — not a merged workflow

The three directions share a platform foundation:
- canonical property and listing identities;
- verified property facts and media;
- source provenance, timestamps and data-quality status;
- comparable segment definitions;
- immutable observation and change history;
- a knowledge registry for research findings, hypotheses, validation status and applicability;
- experiment records and measured outcomes.

The shared layer must preserve ownership and context. Owned-listing performance is not competitor performance. Competitor observations are not our listing metrics. A market hypothesis is not a validated recommendation. Do not merge these datasets into one undifferentiated table or label.

### Knowledge flow

1. The Competitive Intelligence Lab publishes a structured finding with evidence, sample, segment, confidence and limitations.
2. Analytics & Optimization may use that finding as a hypothesis or comparison context for our own listings.
3. Analytics validates the hypothesis against our own observed results and controlled experiments where possible.
4. Only findings that pass defined evidence gates become validated reusable practices.
5. Publication can use those validated practices as optional guidance when preparing a matching property; it still checks every claim against the property's verified facts.

This is a knowledge flow, not an automatic chain that forces every listing through competitor analysis.

## 6. Separation rules — mandatory for future development

- Keep three distinct navigation/workspace areas and workflows: **Publication**, **Analytics & Optimization**, **Competitive Intelligence Lab**.
- Keep their use cases, permissions, APIs/application services and reporting responsibilities explicit, even when they reuse shared infrastructure.
- Do not require competitor analysis as a prerequisite for creating or editing an owned listing.
- Do not place competitor research controls/results inside the normal publication flow by default.
- Do not confuse competitor observations with owned-listing analytics or use competitor metrics as if they were our results.
- Do not make analytics a passive reporting page: its core output is diagnosis, recommendation, prioritization, experiment and measured economic outcome.
- Do not turn the lab into a copy generator. It researches, compares, documents and validates reusable patterns.
- Do not turn publication into an analytics dashboard. It prepares listing assets and checks their quality and factual consistency.
- Shared services and a common database are encouraged; tightly coupling the three product workflows is not.
- Avito and CRM are **not to be connected at this stage**. Keep integration boundaries prepared, but do not initiate live connections or imply that live metrics are available until the owner explicitly authorizes the phase and supplies access/data.
- Reuse official Avito metrics/capabilities through allowed interfaces rather than duplicating platform-native analytics. Build additional agency intelligence only where it adds context, economics, history, evidence or decision value.

## 7. Current implementation status

This document records the agreed target product architecture; it does not claim that all three workspaces or their full capabilities are already implemented. Existing code and modules must be audited and mapped to these boundaries before moving files or building UI. Refactoring should be incremental and must not break working functionality.

Current known publication work includes Content Studio title/description preparation, P0 photo upload/library work, and the DOCX/PDF passport-import flow with explicit human fact review on its feature branch. These are branch-level implementations; CI, migration application and end-to-end deployment must be verified separately. Analytics capabilities exist in varying states in the repository, but their operator-facing product surface and live data validation are not thereby complete. Competitive research specifications and partial intelligence modules exist, but a complete standalone lab is not thereby implemented.

For every future task, state whether it belongs to Publication, Analytics & Optimization, Competitive Intelligence Lab, or Shared Foundation. If it crosses boundaries, describe the explicit data contract rather than combining the workflows.
