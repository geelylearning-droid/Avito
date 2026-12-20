# Synthetic new-build acceptance — ЖК «Метрополь»

**Status: SYNTHETIC / OFFLINE ONLY.** All names, prices, distances, dates and property characteristics below are invented test data. This fixture is not a real developer offer, does not establish actual availability, and must never be published.

## Purpose

Exercise the existing Content Studio copy pipeline without Render, a local browser, Avito, CRM or a live OpenAI request. The test uses a deterministic fake `CopywriterModel` and runs the same application path `createReviewedVariants` uses to turn model variants into content versions and editorial critiques.

This validates deterministic application behavior and the fact/provenance boundary. It does **not** validate the OpenAI model's live output, UI acceptance, OCR accuracy, Avito ranking or conversion.

## Synthetic source passport

### Complex

| Field | Synthetic value |
|---|---|
| Name | ЖК «Метрополь» |
| Developer | «Развитие» |
| City/address | условный город, ул. Центральная, 15 |
| Class | Комфорт |
| Construction | Монолитно-кирпичная |
| Buildings | 3 |
| Floors | 17 |
| Territory | Закрытый двор (проектное заявление) |
| Parking | Подземная и гостевая (проектное заявление) |
| Delivery | IV квартал 2027 года (плановый срок) |
| Nearby kindergarten | 400 м (условное значение) |
| Nearby school | 700 м (условное значение) |
| Transit stop | 250 м (условное значение) |

### Selected unit

| Field | Synthetic value |
|---|---:|
| Lot | 248 |
| Rooms | 1 |
| Total area | 42.6 м² |
| Floor | 12 / 17 |
| Kitchen-living room | 18.2 м² |
| Bedroom | 13.1 м² |
| Bathroom | 4.2 м² |
| Hallway | 7.1 м² |
| Balcony | Есть |
| Finish | Предчистовая |
| Price | 8 950 000 ₽ |

The supplied areas are internally consistent: 18.2 + 13.1 + 4.2 + 7.1 = 42.6 м². This arithmetic check is only a fixture sanity check, not an independent measurement.

## Expected editorial angles

1. **FACT_FIRST:** type, room count, total area and floor; concise opening with the strongest confirmed unit facts.
2. **LIFESTYLE:** explain the practical use of the 18.2 м² kitchen-living room and separate 13.1 м² bedroom without claiming comfort, suitability or buyer outcomes as facts.
3. **INVESTMENT:** use only verifiable purchase-relevant facts and the explicitly planned delivery period. No yield, rent, appreciation, guaranteed demand or investment safety claims.

All three angles must be materially different. Every factual claim must be traceable to a trusted fact key. A missing fact remains a question or omission, never an invitation to invent.

## Automated coverage

The deterministic regression test is in `tests/ai-copywriter.test.ts`:

- passes the three required angles through the existing `createReviewedVariants` pipeline;
- verifies the complete allowed-facts set reaches the model boundary;
- checks that all three returned variants have distinct titles and expected angle order;
- checks that generated claims map to exact trusted fact keys and preserve their source values;
- ensures the pipeline does not mark the fixture variants BLOCKED.

Existing tests in the same suite separately cover unsupported fact keys, ungrounded semantic claims, omitted fact values, unverified derived facts and buyer-brief forwarding.

## Manual/live acceptance still open

The following are deliberately **NOT TESTED** by this synthetic fixture:

- real OpenAI-generated variants and their editorial quality;
- full Content Studio form → generation → edit → review UI cycle;
- whether a human operator finds the three angles genuinely useful and distinct;
- real passport parsing, image OCR and image rights;
- consistency of real developer facts, prices and availability;
- real agency acceptance.

Do not describe this test as a live model test or a completed operator acceptance. Reopen live acceptance only through a low-friction owner-friendly path; do not make Render troubleshooting, Chromium installation or local setup a prerequisite.


**CI verification (2026-12-18): PASS.** GitHub Actions run `50303845542` completed successfully for the synthetic acceptance test commit `4576ed33c21f518a14058e46bda798b90a1ed300`: repository-sanity, TypeScript typecheck and tests all passed. This upgrades the deterministic fixture from merely added to CI-verified; live OpenAI generation, UI/operator acceptance and real-material evaluation remain NOT VERIFIED.


### Seven-dimension editorial regression

The same synthetic variants are also evaluated through the existing `analyzeDescriptionIntelligence` rubric; no parallel scoring model or aggregate score is introduced. The regression checks all seven independent dimensions:

- factual support;
- buyer relevance;
- hook specificity;
- argument chain;
- semantic coverage;
- readability;
- call to action.

It also verifies that grounded numeric claims (including total area when other area figures appear nearby) are not falsely flagged, that missing buyer evidence and uncovered grounded terms remain visible as review gaps, and that the overall report does not become BLOCKED solely because the fixture intentionally leaves some buyer/semantic questions open. This is a deterministic editorial regression, not a human quality rating or a model-quality benchmark.

**Extended regression CI verification (2026-12-18): PASS.** GitHub Actions run [50305021105](https://github.com/geelylearning-droid/Avito/actions/runs/50305021105) for commit `07c9bb951fedefd77cc22221cd9ab972094b3e48` passed repository-sanity, TypeScript typecheck and the complete test suite. This run includes the extended seven-dimension checks and the numeric-claim matching fix. It does not upgrade any live-model, UI, OCR, Avito-ranking, conversion or real-material acceptance status.


## Synthetic post-publication operations walkthrough

**Status: SIMULATED / SYNTHETIC ONLY.** The following funnel, competitor pool, response times and media labels are invented solely to exercise the new advisory operations skill. They are not Avito account data, do not represent a real listing and must not be used for publication, budget or business decisions.

### 1. Passport → copy → existing acceptance path

Reuse the synthetic LOT 248 above: one room, 42.6 m², floor 12/17, kitchen-living room 18.2 m², bedroom 13.1 m², pre-finish condition, price 8,950,000 ₽ and planned delivery IV quarter 2027.

The existing deterministic copy pipeline remains the owner of generation:
- same selected-lot passport and allowed fact set;
- Buyer Brief is passed through the existing passport-to-copywriter path;
- FACT_FIRST / LIFESTYLE / INVESTMENT are editorial angles, not separate generators;
- generated claims must map to the selected LOT or explicitly allowed parent-scope facts;
- Existing New Build Acceptance and seven-dimension Description Intelligence remain optional editorial diagnostics; they do not gate draft creation, editing or export. Factual-claim integrity remains enforced by the existing provenance pipeline.

The operations skill does not generate another description, invent property fields or replace editorial diagnostics. A synthetic presentation asset in a test fixture is not evidence that a real presentation exists.

### 2. Simulated card audit

| Check | Synthetic observation | Advisory result |
|---|---|---|
| Category and market type | NEW_BUILD / apartment | PASS in this scenario |
| Selected lot and scope | LOT 248, explicit selected-lot input | PASS |
| Key listing facts | room count, area, floor, price, finish, planned delivery | PASS for fixture only |
| Price comparison | 8,950,000 ₽ / 42.6 m² = about 210,094 ₽/m² | Comparable with the invented pool below |
| Current availability | Synthetic test observation marked fresh | PASS for fixture only |
| First photo / gallery rights | No real or rights-cleared media supplied in this fixture | NEEDS_DATA |
| Approved deliverable | Only a synthetic test asset exists | NOT AVAILABLE for a real listing |

**Interpretation:** the content path can be exercised, but this fixture does not establish a publishable card. Missing real media/rights and real-world operator approval remain blockers. Operations audit is advisory and does not change READY_FOR_COPY into READY_FOR_PUBLISH.

### 3. Simulated funnel snapshot

Invented 7-day observation for one hypothetical card:

| Metric | Value |
|---|---:|
| Impressions | 1,500 |
| Views | 60 |
| CTR | 4.0% |
| Contacts | 3 |
| View-to-contact | 5.0% |
| Qualified contacts | 2 |
| Contact-to-qualified | 66.7% |
| Viewings | 1 |
| Deals | 0 |
| Ad spend | UNKNOWN / not supplied |
| CPL-Q | UNKNOWN — do not calculate from missing spend |

Invented comparison pool (8 hypothetical comparable listings): median CTR 5.5%, median view-to-contact 8.0%. The subject card is below both illustrative medians. These medians are only mock inputs to exercise relative diagnosis; they are not market benchmarks or statistically reliable conclusions.

### 4. Price and response-time context

- Subject price: about 210,094 ₽/m².
- Invented comparable median: 211,000 ₽/m².
- Difference: approximately -0.4%; within this synthetic example the price is not the first hypothesis to change.
- Three hypothetical first-response times: 4, 18 and 32 minutes; mean and median are both 18 minutes.
- No owner-approved SLA is configured. Therefore the skill reports the observed response times but does not declare an SLA violation. Imported 5/15-minute figures remain unapproved research hypotheses.

### 5. Operations diagnosis

**Symptom → stage → hypothesis → action → verification**

1. CTR is below the invented comparison-pool median → pre-contact click stage → cover image / first-screen relevance is a plausible hypothesis, not a proven cause.
2. View-to-contact is also below the invented pool median → post-click stage → description, price presentation, CTA and service may contribute; the price is close to the invented comparable median, so do not change it first.
3. Contact-to-qualified is relatively high in this tiny sample → early lead quality is not the obvious first bottleneck, but three contacts are insufficient for a stable conclusion.
4. Response times vary → report the observed values and request an owner-approved SLA before judging compliance.
5. Spend is unknown → CPL-Q and promotion efficiency remain UNKNOWN. No paid-promotion recommendation can be calculated.

**Priority:** verify rights-cleared cover/gallery media, then design one isolated cover-image hypothesis. Do not simultaneously rewrite the title, description, CTA or price.

### 6. One experiment hypothesis

**Hypothesis (E):** replacing the current cover with a rights-cleared image that more clearly communicates the apartment's actual layout may improve CTR without reducing view-to-contact.

- Change exactly one component: cover image.
- Keep title, description, price, CTA, gallery order and promotion status unchanged.
- Use the existing creative experiment registry and exact version references; do not create a second experiment store.
- Record exposure windows, impressions and views with complete denominators. Keep qualified-lead outcomes separate and require CRM source linkage.
- If the platform does not provide verified randomized delivery, label the result observational / matched-listing evidence, not a visitor-level A/B test or causal uplift.
- Do not declare a winner from this synthetic example. No experiment was run and no actual media variant is supplied.

### Walkthrough outcome

The new operations skill correctly turns the simulated data into a bounded diagnosis: investigate the cover first, do not change a near-median price, do not infer a ranking penalty from one position, do not call missing spend zero, do not apply an unapproved SLA, and do not activate promotion. This demonstrates the intended advisory workflow only; live data ingestion, operator acceptance and business impact remain unverified.


## Synthetic listing analytics skill acceptance

**Status: MANUAL METHOD WALKTHROUGH / SYNTHETIC ONLY.** This section applies `skills/avito-listing-analytics/SKILL.md` to the same invented seven-day LOT 248 funnel above. It is not a new dataset, runtime integration, Avito export, CRM reconciliation or evidence of market performance.

### Input quality and scope

- Subject: one hypothetical listing, LOT 248, ЖК «Метрополь».
- Window: invented 7 days.
- Funnel inputs: 1,500 impressions, 60 views, 3 contacts, 2 qualified contacts, 1 viewing, 0 deals.
- Spend: UNKNOWN / not supplied.
- Comparison pool: 8 invented comparable listings; only medians are supplied (CTR 5.5%, view-to-contact 8.0%).
- Active content version and exact activation timestamps: NOT SUPPLIED.
- CRM contact-to-item source IDs / attribution status: NOT SUPPLIED; the fixture assumes the three contacts belong to the subject card solely to exercise arithmetic.
- Cohort distributions, dispersion, listing ages, exposure mix, paid-service details and full matching variables: NOT SUPPLIED.

Data-quality result: **SYNTHETIC / INCOMPLETE**. Arithmetic can be demonstrated, but the missing spend, activation/version evidence and explicit CRM attribution prevent unit economics, content-version attribution and a production-grade matched comparison.

### Calculated metrics

| Metric | Calculation | Result |
|---|---:|---:|
| CTR | 60 / 1,500 | 4.0% |
| View-to-contact | 3 / 60 | 5.0% |
| Contact-to-qualified | 2 / 3 | 66.7% |
| Qualified-to-viewing | 1 / 2 | 50.0% |
| Viewing-to-deal | 0 / 1 | 0%; immature/tiny sample, no conclusion |
| Price per m² | 8,950,000 ₽ / 42.6 m² | about 210,094 ₽/m² |
| Price difference vs invented cohort median | (210,094 / 211,000) − 1 | about −0.4% |

Compared with the invented cohort medians, CTR is lower by 1.5 percentage points (about 27.3% relative to the median); view-to-contact is lower by 3.0 percentage points (37.5% relative). The cohort has only eight listings and no distributions or per-listing observations, so these are descriptive synthetic differences, not statistical evidence or validated market benchmarks.

Price per m² is close to the invented cohort median. This does not prove that the price is correct; it only means the supplied fixture does not justify changing price before investigating other stages.

### Metrics that must remain UNKNOWN

- Price per contact, CPL, CPQL/CPL-Q, cost per viewing and cost per deal: spend is missing.
- ROMI / contribution margin: spend, commission/margin and mature deal outcomes are missing.
- Verified attribution coverage: CRM source IDs are missing.
- Version-level performance: active content version and activation windows are missing.
- Missed-call rate / channel-level contact rates: channel breakdown and deduplication are missing.

Unknown values are not zero. Do not infer CPQL from the number of qualified contacts without attributable spend.

### Diagnosis and decision

1. **Pre-contact stage:** CTR is below the illustrative median. Cover / first-screen presentation is a plausible hypothesis, not a proven cause.
2. **Post-view stage:** view-to-contact is also below the illustrative median. Description, CTA, deliverable, offer and service may contribute; this dataset cannot isolate them.
3. **Lead quality:** 2 of 3 contacts are marked qualified, but three contacts are insufficient to establish a stable qualification rate.
4. **Later funnel:** one viewing and zero deals do not support a deal-conversion conclusion; cohort maturity is unknown.
5. **Economics:** no spend means no CPQL, cost-per-viewing or ROMI decision.

**Recommended disposition:**
- **ADD:** obtain rights-cleared real cover/gallery assets and confirm the exact deliverable before any real card is considered publishable.
- **TEST NEXT:** only after media and active-version evidence exist, consider one isolated cover-image hypothesis through the existing Creative Performance Learning / experiment registry.
- **KEEP:** do not change price first on the basis of this synthetic comparison; the supplied price-per-m² is close to the invented median.
- **DO NOT CONCLUDE:** no ranking penalty, causal creative effect, price correctness, SLA violation, promotion efficiency or business ROI can be inferred.

Evidence level: **SYNTHETIC_OBSERVATION** (not DATA_QUALITY_CHECKED for live use, not MATCHED_ASSOCIATION, not EXPERIMENTAL_RESULT and not CAUSAL_EVIDENCE).

### Acceptance outcome

The analytics skill correctly:
- calculates only metrics with known numerators and denominators;
- preserves UNKNOWN for missing spend and attribution;
- compares the card to the supplied cohort medians without presenting them as market truth;
- separates upper-funnel signals from qualified-lead and deal outcomes;
- avoids causal claims and automatic account/budget actions;
- routes the next creative hypothesis to the existing experiment system.

This is a manual instruction-level acceptance of the analytics method on an existing fixture. It does not test a software analytics pipeline, API ingestion, CRM linkage, live model quality or real business impact.
