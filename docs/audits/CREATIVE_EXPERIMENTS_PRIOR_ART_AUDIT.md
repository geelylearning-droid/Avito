# Creative experimentation prior-art audit

**Date:** 2026-12-18  
**Scope:** title, description, cover/gallery, generic experiment planning, observational conversion intelligence and learning persistence.  
**Purpose:** prevent a duplicate experiment engine and identify the smallest safe integration layer.

## Executive decision

The repository already contains several experiment mechanisms. Do **not** build a new independent A/B system or replace the title/description stores. P1.20 should first add a common read/decision layer over the existing mechanisms, then extend component coverage only where an actual gap is proven.

No live Avito/CRM delivery integration or end-to-end business experiment is verified by this audit. The code supports operator-managed assignments, offline/manual metrics and synthetic tests; these are not proof that a variant was actually served to a buyer.

## Existing implementation inventory

| Area | Existing code / storage | What it does | Important limit |
|---|---|---|---|
| Title | `src/application/competitive-intelligence/title-experiment.ts`; `PostgresTitleExperimentStore`; migrations 0050–0051 | Reproducible matched listing pairs, title-only diff, active content-version verification, immutable activation ID/time, aligned metric windows, CTR evaluation and p-value | Listing-level matched design, not visitor-level split; initial sample gates are not power analysis; no multiple-comparison correction; no proof of query-specific ranking lift |
| Description | `src/application/experiments/description-experiment.ts`; `description-experiment-evaluation.ts`; `PostgresDescriptionExperimentStore`; migrations 0052–0053 | Matched pairs with same title/different description; baseline price/photo/promotion/availability/age; active assignment snapshot; confounder events; manual snapshot evaluation; append-only evaluation/snapshot history and CSV byte-hash checks | Evaluator deliberately returns `OBSERVATION_ONLY`, never a winner or causal lift; metric source labels are not authenticated by the provider; CSV row parsing is not automated; migration 0053 must exist in target DB |
| Cover | `cover-intelligence.ts`; `cover-experiment-proposal.ts`; `cover-experiment.ts` | Scores candidate cover and proposes a cover-only change; one pure constructor validates same listing and unchanged remaining photo sequence | No persistent experiment store or metric evaluator found for this creative workflow; cover recommendation is not conversion evidence |
| Gallery order | `gallery-engine.ts`; `gallery-experiments.ts` | Builds gallery version; pure validation requires same photo set and same cover when testing order, or same set and different cover for cover test | No persisted assignment/activation/evaluation history found in this module |
| Generic decision experiment | `experiment-planner.ts`; `controlled-evidence.ts`; `experiment-evaluator.ts`; `learning-cycle.ts`; migrations 0002–0005 and 0022 | Funnel-stage planning, BEFORE_AFTER / CONTROLLED design, assignment/exposure/context records, preregistered thresholds, power calculation, evidence accumulation | `deriveControlledEvidence` currently hardcodes `deliveryVerified: false`; therefore its controlled evidence cannot pass `controlledEvidenceEligible` and cannot produce causal/learning-eligible outcomes. Before/after outcomes are explicitly non-causal |
| Observational intelligence | `listing-conversion-intelligence.ts`; `docs/LISTING_CONVERSION_INTELLIGENCE.md`; query-content learning | Matched property cohorts, funnel feature associations, query-to-live-content observations and non-executable hypotheses | Observational associations cannot be called A/B results or causal effects |
| Factor recommendations | `experiment-factor-policy.ts`, learned planner and listing optimization cycle | Recommends a likely factor from funnel stage and repeated learning evidence | Recommendation logic is advisory; it is not itself an experiment, assignment or measurement system |

## Key architectural findings

### 1. Existing stores must be reused

Title and description experiments have separate schemas because they were implemented as distinct first slices. Both already bind experiment assignments to immutable Content Studio versions and listing assignment history. Preserve their APIs and stored history.

A unified system should initially normalize these records through read adapters into a common view/contract; do not migrate both stores into new generic tables before the mapping and backward compatibility are proven.

### 2. Component coverage is uneven

- Title and description have persisted plan/assignment histories and operator workflows.
- Cover and gallery have proposal/validation logic, but no equivalent persisted experiment lifecycle or measured outcomes was found.
- CTA and lead magnet are not separate first-class versioned components in the canonical `ContentVersion` model; they currently live within title/description or operator asset workflow. An isolated CTA test therefore needs a precise immutable diff and same-deliverable/SLA controls before it can be attributed to CTA.
- JTBD currently exists as Buyer Brief/positioning data and a research reference. A JTBD experiment tests the framing shown to the buyer, not the buyer's latent motivation.

### 3. Delivery/exposure is the decisive gap for causal claims

The generic controlled-evidence derivation validates assignments, exposures and covariate balance, but explicitly sets `deliveryVerified: false` because there is no authoritative Avito variant-delivery source integrated. Do not describe current experiments as user-level randomized or causal merely because assignments were seeded or exposure rows exist.

The title experiment can report a statistically significant difference in listing-level CTR under its matched design, but that is not equivalent to a clean user-randomized A/B test and does not prove ranking uplift.

### 4. Metrics and provenance remain separate trust layers

- Title experiment metrics are supplied as per-listing snapshots; the evaluator checks consistency and aligned windows, but a p-value does not repair confounding or insufficient power.
- Description experiment's CSV upload verifies uploaded bytes against the stored digest and supplied digest; it does not authenticate the source platform or automatically parse row values.
- `MANUAL_VERIFIED` and `AVITO_API` labels are operator-supplied until a trusted connector attests to source identity.
- CRM qualification, viewing, deal and financial outcomes require complete linkage and maturity; missing coverage remains UNKNOWN.

### 5. Media scope/rights must travel with variants

A cover/gallery experiment must pin exact asset IDs, gallery version, listing/LOT identity, rights, depicted scope, media type and activation period. A visual score or recommendation is only a candidate, not proof of conversion.

## Recommended P1.20 implementation order

1. **Common read model first:** create adapters for title, description, generic learning and media proposal records. Normalize `componentKey`, source module, experiment ID, listing/property scope, assignment unit, control/variant IDs, active version evidence, metric/denominator, time window, evidence class, status and limitations.
2. **No new experiment store yet:** use existing PostgreSQL stores and histories. The common layer is a read/reporting contract; write paths stay in their existing bounded contexts.
3. **Fill the media lifecycle gap:** only after the common read model, add persistent cover/gallery activation and metrics by reusing existing gallery versions and listing content assignment semantics. Do not create a parallel media asset registry.
4. **Component-level CTA/JTBD snapshots:** add exact, immutable component diff/version references to the existing ContentVersion or a narrowly linked component snapshot. Ensure CTA tests hold the promised asset, policy, owner and SLA constant; JTBD tests hold property facts constant.
5. **Source evidence and delivery:** distinguish assignment, operator-confirmed activation, platform exposure and authenticated platform delivery. Until the last is available, report association/observation and do not claim causal effect.
6. **Unified operator panel:** display all experiment families, with their true evidence class and limitations; do not flatten different evaluation semantics into a single green “winner”.
7. **Controlled pilot:** start with the already persisted title/description workflows. Add cover only after exact gallery activation and comparable exposure are recorded. CTA/JTBD later, once their isolated diffs and deliverables are versioned.

## Acceptance conditions

- Existing title/description APIs, event history and stored records remain backward compatible.
- No duplicate scorecard, experiment store or content generator is introduced.
- Every report names the component, experimental unit, design, metric denominator, exact active version and source provenance.
- Missing delivery proof, missing impressions, incomplete CRM linkage or contaminated windows prevent causal conclusions.
- No automatic publication, promotion change or mutation is introduced.
- Tests cover adapters, missing/duplicate versions, cross-version windows, media scope/rights, contaminated periods, incomplete denominators and evidence-class preservation.
- CI success is not evidence that migrations 0050–0053 or any other migration are applied to a live database.
