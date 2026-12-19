# Commercial Value Validation — productivity and marketing economics

## Purpose

Prove that Content Studio creates measurable agency value before expanding feature scope or scaling inventory. The product is successful only when it reduces the fully loaded cost/time of preparing publish-ready listings, improves or preserves qualified demand economics, or both.

This is a measurement contract and pilot protocol. It does not claim that current synthetic tests prove labor savings, conversion lift or ROI.

## Two independent value streams

### A. Production productivity

Measure the same work stages for the current manual process and the assisted/automated process:

- intake-to-publish-ready elapsed time;
- active human minutes by task: data normalization, passport completion, copy review/editing, media selection, publication preparation, correction/rework;
- number of human interventions and number of manual rewrites per listing;
- first-pass acceptance rate and rework rate;
- publish-ready listings per operator hour;
- cost per publish-ready listing.

Use loaded labor cost (salary, taxes and applicable overhead) only when it is available from an authoritative agency source. Include variable model/API, software, infrastructure and exception-handling costs in system cost. Keep elapsed time separate from active labor time.

**Important accounting distinction:** released capacity is not automatically cash savings. Report (1) cash payroll/contractor savings actually realized and (2) capacity released for sales, client service or additional inventory as separate values. Do not count the same saved hour as both payroll savings and additional contribution margin.

### B. Marketing and sales economics

Retain the existing Avito Stats + CRM + finance evidence chain. Measure by listing and mature acquisition cohort:

- impressions, views and CTR;
- contacts and view-to-contact rate;
- qualified contacts and contact-to-qualified rate;
- viewings, reservations and deals;
- spend, CPQL, cost per viewing;
- attributed contribution margin after advertising spend;
- mature ROMI only when exact attribution, CRM completeness and financial maturity gates pass.

CTR and raw contacts are diagnostic metrics, not final wins. A variant that attracts more low-quality contacts or worsens contribution margin is not a successful improvement. Missing source coverage remains UNKNOWN, never zero.

## Combined value calculation

Report the components separately first, then calculate:

`Net incremental value = realized labor savings + incremental contribution margin - system operating cost - incremental advertising spend`

Where released capacity is not converted into payroll savings or additional realized contribution, show it as capacity value, not realized financial benefit.

Also report:
- labor cost per publish-ready listing;
- total system cost per publish-ready listing;
- qualified leads per operator hour;
- contribution margin per operator hour;
- cost per qualified lead and cost per deal where attribution is complete.

Avoid double counting. Advertising spend must be deducted once. Labor savings and incremental margin must use mutually exclusive accounting treatment.

## Pilot protocol

### 1. Baseline

Before the pilot, measure a representative sample of manually prepared listings using the same task definitions and time capture. Record object mix, source-data completeness, media readiness, operator experience and rework. Do not reconstruct times from memory if time records can be captured prospectively.

### 2. System-assisted cohort

Use a small, owner-approved set of real listings after the owner supplies verified object/media materials and authorizes the model path. Compare against a contemporaneous or carefully matched manual baseline with similar property type, price band, geography, source completeness and media readiness.

The initial operational pilot may use approximately 30–50 listings if available; this is a workflow sample, not a promise of statistical power or proof of conversion lift. Determine the sample needed for any outcome claim from baseline rates, minimum meaningful effect and power calculation.

### 3. Quality guardrails

Both manual and system-assisted drafts use the same factual, legal, platform and publication checks. Record:
- unsupported or incorrect claims;
- scope errors (complex/building/lot);
- missing critical facts;
- structured-characteristic duplication;
- generic or misleading CTA / undelivered lead magnet;
- human correction required;
- publication rejection or post-publication correction.

No system-generated draft is automatically published during the pilot. Human approval remains mandatory.

### 4. Marketing comparison

Do not change text, photos, price, promotion and manager response simultaneously and then attribute the result to copy. Start with one defined comparison (manual-prepared vs system-prepared content) and document all confounders. Where exact platform delivery to a content version is not verified, label the result observational or matched-listing association, not causal A/B evidence.

Use qualified leads and mature contribution margin as business outcomes; use CTR, views and contacts as intermediate diagnostics. Follow existing experiment assignment, activation, exposure, data-completeness and financial-maturity gates.

## Decision rules

- **Scale:** human minutes and fully loaded production cost per publish-ready listing improve; quality is non-inferior under the same hard blockers; and marketing economics are not materially worse. Any claimed marketing lift must satisfy the existing evidence gates.
- **Optimize:** productivity improves but marketing evidence is inconclusive, or marketing improves while manual review/rework remains too expensive. Fix the specific bottleneck; do not expand feature scope indiscriminately.
- **Hold / stop:** after a fair, measured pilot there is no material productivity gain, quality deteriorates, or total cost rises without offsetting contribution. Reassess the workflow before adding more automation.

Thresholds for “material” improvement must be set after the baseline is measured; do not invent a target percentage before knowing current process time, labor cost, volume and outcome rates.

## Existing system reuse and current gaps

Already present in the repository:
- Content Studio, passport-backed generation, version history and review status;
- Avito Stats ingestion and exact metric windows;
- CRM event import with source identity and completeness watermarks;
- funnel, listing conversion, agency financial center, CPQL/ROMI and margin attribution;
- title/description experiment stores and a common creative-experiment read model;
- strict gates against unsupported full-portfolio or causal claims.

Not yet demonstrated:
- real authorized Avito/CRM/accounting source coverage and reconciliation;
- authoritative proof of which creative version was actually delivered;
- loaded labor cost per task and validation of operator time-capture accuracy;
- a real manual-vs-system productivity comparison;
- a mature pilot showing incremental qualified leads, deals or contribution margin.

A first minimal capture mechanism now exists: Content Studio records server-timestamped operator work sessions by property and task category, with one active session per operator and per-task totals. It is manual active-time capture, not passive activity detection; accuracy depends on operators starting/stopping consistently. Do not build another analytics engine. The remaining gap is to validate the task taxonomy and timer discipline against a measured manual baseline, then add authoritative loaded labor costs only when agency accounting inputs are available.

## Explicit non-actions

- No live Avito or CRM access, external account connection, publication or budget mutation.
- No live model/API spend without explicit owner approval.
- No invented labor rates, conversion lifts, savings or ROI.
- No new parallel CRM, analytics database, experiment registry or scoring engine.
- No broad feature expansion before the pilot identifies a measured bottleneck.
