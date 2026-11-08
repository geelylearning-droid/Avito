# Experiment financial evidence contract

## Purpose

A conversion experiment may establish a causal effect on its registered funnel metric without establishing an effect on agency contribution margin. Financial claims require a separate, stricter evidence path that joins the experiment's verified treatment assignment and exposure to CRM contacts, originating deals, mature margin, and attributable channel cost.

This contract reuses the existing CRM lead/deal model, exact `leadSourceRecordId` links, economic snapshot rules, and separate CRM completeness watermarks. It does not create a second financial ledger.

## Current implementation boundary

The current controlled-experiment tables are not sufficient to produce arm-level financial outcomes:

- `experiment_assignments.unit_id` and `experiment_exposures.unit_id` are opaque UUIDs. They have no declared foreign key or typed identity connecting them to a listing, visitor, CRM contact, or deal.
- Exposure records contain experiment, unit, arm, variant, and timestamp, but no stable external exposure/visitor identity that a CRM contact can reference. Internal consistency between assignment and exposure rows does not prove that Avito actually delivered the assigned variant.
- `LeadEvent` has stable CRM `sourceRecordId`, `personKey`, `listingId`, and `propertyId`, but no experiment/arm/variant attribution.
- `DealFinancialOutcome` links to the originating CRM contact through `leadSourceRecordId`, but that link does not reveal which experiment arm generated the contact.
- The current `ExperimentPlan` is listing-scoped. A listing-level assignment cannot be interpreted as visitor-level randomization or as evidence that Avito served different creative variants to visitors of the same listing.

Therefore, joining an experiment arm to a deal by listing, date, or person similarity would be an unsupported inference. Current data can support descriptive listing economics and metric-level experiment results, but **must not produce a financial causal claim for these controlled experiments**.

## Required evidence chain

A future financial evaluator may proceed only when every link below is present and verified.

1. **Registered design**
   - immutable experiment ID, hypothesis, registered outcome, start/end, randomization unit type, assignment method, and analysis unit;
   - explicit distinction between listing-, visitor-, conversation-, or other unit-level randomization;
   - design must be compatible with the delivery capability actually confirmed for the channel.
2. **Verified assignment and exposure**
   - stable assignment-unit ID, arm, variant ID, assignment timestamp;
   - stable exposure/event ID and exposure timestamp;
   - authoritative source proving that the unit received the assigned variant; internal database assignment/exposure records alone do not satisfy this gate;
   - no cross-arm exposure, duplicate identity, or unaccounted contamination.
3. **CRM contact attribution**
   - exact CRM CONTACT `sourceRecordId` linked to the verified experimental exposure/assignment through an authoritative attribution record;
   - person, listing/property, and timestamps retained for validation;
   - no arm attribution inferred solely from listing ID or a broad time window.
4. **Deal and margin attribution**
   - deal references the exact originating CRM CONTACT through `leadSourceRecordId`;
   - existing person/listing/property identity checks pass and deal occurs after contact;
   - deal margin is authoritative, uniquely identified, and not double-counted;
   - cohort has reached the configured maturity horizon.
5. **Completeness and cost**
   - lead watermark covers the full exposure/contact acquisition interval;
   - financial watermark covers the full maturity horizon;
   - unresolved, duplicate, missing, or conflicting links keep the arm incomplete;
   - Avito spend is reconciled by arm for the same experiment scope and interval where spend differs between arms. Missing spend is unknown, not zero.

## Outcome states

- `INSUFFICIENT_DATA`: assignment/exposure mapping, CRM links, completeness watermarks, maturity, or cost coverage is absent, ambiguous, or invalid.
- `OBSERVATION_ONLY`: financial outcomes can be described, but randomization, exposure, attribution, or counterfactual requirements do not justify a causal statement.
- `FINANCIAL_EVIDENCE_READY`: all evidence-chain and completeness gates pass. This state permits evaluation; it is not itself a positive result.
- `CAUSAL_FINANCIAL_EFFECT`: emitted only after a design-appropriate estimator and uncertainty interval establish a pre-registered material effect on incremental contribution margin.

No state may silently convert missing margin, missing leads, incomplete maturity, or missing spend to zero.

## Estimand and analysis rules

- Use the registered randomization unit as the analysis unit. Do not substitute impressions, views, contacts, or deal counts for the number of randomized units.
- Funnel denominators remain stage-specific traffic denominators. They are not assignment counts.
- Attribute each mature deal at most once, through its exact originating CRM CONTACT.
- Compare arm-level contribution margin using the estimator appropriate to the randomization design, including cluster-aware uncertainty where units are clustered.
- Where paid spend differs, evaluate contribution margin net of the corresponding reconciled Avito spend. Do not compare gross margin in one arm with net margin in another.
- Normalize outcomes according to the registered estimand (for example, per randomized unit); do not compare raw arm totals when allocation sizes differ.
- Report metric-level causal lift and financial causal effect as separate outcomes. An upper-funnel lift is not a proxy for incremental deals or margin.
- If the current Avito integration cannot prove variant delivery at the required unit level, the experiment remains observational for causal purposes.

## Minimal future data extension

Do not implement a schema migration until the official delivery/CRM integration proves which identifiers are available. Once verified, add one explicit, immutable attribution record joining:

- experiment ID;
- registered randomization unit ID and arm/variant;
- authoritative external exposure ID and timestamp;
- exact CRM CONTACT source record ID;
- source/provenance and verification status.

The record must enforce uniqueness for the CRM contact attribution and reject conflicting arm assignments. If the source cannot provide a trustworthy join key, the correct result is `INSUFFICIENT_DATA`, not a heuristic match.

## Acceptance criteria

- A lead cannot enter an arm without an authoritative exposure-to-contact link.
- A deal cannot enter an arm without the exact originating CONTACT link and existing identity checks.
- Duplicate or conflicting source identities block the cohort.
- Lead and financial watermarks independently gate completeness.
- Cohorts remain incomplete until maturity and complete financial coverage.
- Missing spend blocks net contribution-margin claims whenever arm spend may differ.
- A causal conversion result cannot automatically create a financial result.
- Existing descriptive economic snapshots continue to work without being relabeled as experimental causal outcomes.
- No experiment result authorizes publication or paid promotion mutation; execution remains separately guarded.


## Listing-level ROMI gate in the AI promotion advisor

The Content Studio promotion report now loads the existing listing economic snapshot alongside promotion observations. It uses the existing direct CRM CONTACT-to-deal attribution contract; it does not join deals to spend windows by coincident dates.

- The snapshot reads Avito metric windows, CRM lead events, financial outcomes, active listing identities, and independent CRM lead/financial completeness watermarks.
- FULL_ROMI is displayed only when the economic snapshot has a continuous Avito evidence window, a mature 90-day cohort, complete CRM watermarks, unique CRM source identities, and direct originating-contact links.
- MATURED_ZERO_DEALS is a valid financial result only when those same completeness and maturity gates pass.
- A SCALE_CANDIDATE from the qualified-lead cost heuristic is downgraded to COLLECT_DATA unless the listing has FULL_ROMI and positive ROMI. A mature non-positive ROMI cohort becomes a human-review reduction candidate.
- All actions remain advisory. No budget, VAS, CPX, or listing mutation is executed.
- Missing finance or CRM watermarks remain unknown and block full ROMI. The report does not infer a zero-deal outcome from an empty financial table without a mature, complete cohort.
