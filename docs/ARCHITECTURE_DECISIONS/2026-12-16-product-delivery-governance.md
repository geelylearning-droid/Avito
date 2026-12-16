# Architecture decision: product delivery governance

- **Date:** 2026-12-16
- **Status:** Accepted by product owner
- **Scope:** Content Studio product architecture, roadmap execution and engineering delivery
- **Supersedes:** Any older roadmap wording that could be interpreted as permission to start live Avito/CRM integration or parallelize unfinished product work.

## Context

The project has accumulated substantial backend modules, a large integration candidate and several stacked feature PRs. Automated checks and infrastructure work have sometimes consumed more attention than the employee-facing product outcome. The project needs an explicit rule for deciding what to build next, when a capability is accepted and when to stop testing it.

The intended product is not a generic listing copywriter and must not reproduce Avito's native analytics. It should help an employee prepare factually reliable listings, then help the business improve its own listing economics using authorized source data and evidence.

## Decision

### 1. Product architecture remains a modular monolith

Keep one repository and shared domain foundations until a concrete deployment, security, ownership or scaling boundary justifies separation. Do not split services or repositories speculatively.

Maintain four distinct product directions and workflows:

1. **Publication Studio** — property passport → reviewed suggestions → separately approved PKP facts → title/description variants → human editing/selection → photo preparation → readiness checklist. “Ready” means ready for final human review, never published.
2. **Listing Intelligence** — our own listings, platform metrics, contacts and costs, unit economics and explainable recommendations. Reuse official Avito data where authorized; do not recreate native Avito analytics.
3. **Competitive Intelligence** — segment-based competitor research with sample-size and uncertainty controls. It is not a mandatory per-listing publication step.
4. **Experiment & Learning** — versions, periods, valid comparisons and outcome evidence. Observations, hypotheses and causal/business results must remain distinct.

Shared property identity, verified facts/provenance, media, audit and data-quality contracts may be reused across directions. Product workflows and operator surfaces remain separate.

### 2. Delivery is vertical-slice and outcome-led

The primary unit of progress is a complete operator capability, not a commit, PR, test count, module or infrastructure change.

A PR is in scope only when it delivers a visible capability, closes an explicitly accepted release blocker, or materially reduces a demonstrated security/operational risk. Every PR description must state:
- the operator problem;
- the capability the operator can now complete;
- acceptance evidence and exact tested SHA;
- limitations and unresolved risks;
- explicit non-goals.

Prefer small, reviewable PRs. Stacked PRs are allowed only when they are direct dependencies of the same vertical slice. Do not open parallel product workstreams while the current release gate is blocked. No direct commits to `main`; no automatic merge of large or stacked PRs.

### 3. Testing is proportional to risk

Tests are quality controls, not the product objective.

- Add or change tests for new behavior, regressions, security boundaries or concrete defects.
- Do not add test suites merely to increase coverage or repeat successful checks without code changes or a specific risk.
- Use fast CI for ordinary changes. Run browser acceptance for UI or critical employee workflows, not for every unrelated edit.
- For a vertical slice, use the smallest sufficient acceptance sequence: exact-SHA automated checks → one browser walkthrough on synthetic/local data → fix actual blockers → stop.
- Do not suppress real errors merely to make CI green. Do not repeatedly polish an accepted capability without evidence of user pain or a material risk.
- Never describe CI as proof of browser usability, live integration, ranking improvement or business impact.

Record delivery evidence separately:
1. implemented in code;
2. automated checks passed on exact SHA;
3. browser-verified;
4. employee-pilot verified;
5. business impact measured.

### 4. Current execution order

The authoritative near-term sequence is:

1. **Finish Publication Studio.** Complete only the current Description/Photo Intelligence slices needed for the full employee journey. Resolve concrete blockers, verify the photo experience once in browser, then complete one synthetic end-to-end walkthrough from passport through readiness. No publication.
2. **Stabilize the release candidate.** Review the PR dependency chain and diffs, migration chain, security boundaries and docs. Keep it local-only. A separate explicit decision is required before merging the broad integration candidate into `main`.
3. **Build Listing Intelligence.** Start after Publication Studio acceptance. Deliver the minimum useful read-only own-listing/economics operator view; begin with offline contracts and synthetic fixtures, not a speculative analytics platform.
4. **Avito API.** Remains deferred until separate owner authorization, account access and verified official scopes/method semantics. The first integration should be read-only and serve concrete Listing Intelligence use cases, with provenance, completeness, freshness, idempotency and audit. No live listing mutation, promotion purchase or publication by default.
5. **Competitive Intelligence**, then **Experiment & Learning**, as separate workflows with explicit evidence gates.

CRM integration, automatic publication, live Avito mutations, public/network deployment and bounded autonomy remain deferred until separately authorized.

### 5. Evidence and truthfulness

- Synthetic fixtures must be labelled synthetic and cannot establish marketplace performance.
- Missing or incomplete data is UNKNOWN, not zero.
- Competitor phrase frequency is not evidence of conversion.
- Heuristic content/photo scores are not CTR, ranking or sales predictions.
- Observed differences are not causal effects without a valid experiment and complete outcome data.
- Any recommendation must expose its evidence, assumptions, uncertainty and next measurable action.

## Consequences

- The roadmap's current priority section becomes the single source of truth for execution order; older phase descriptions are long-term architecture/backlog, not authorization to start them.
- No new product module is started until the current release gate is accepted.
- The next meaningful milestone is a browser-verified Publication Studio employee journey, not another infrastructure initiative.
- Avito API work is architecturally anticipated but operationally disabled until explicit authorization.
- Progress reports must state what an employee can now do and what evidence supports that claim.

## Acceptance of this decision

This decision is accepted as project governance. It changes priorities and delivery discipline, not runtime behavior. It does not authorize merging PRs, connecting external accounts, handling production data, publishing listings or changing live Avito content.
