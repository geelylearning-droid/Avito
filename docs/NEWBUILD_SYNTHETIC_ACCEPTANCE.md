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
- existing new-build acceptance and seven-dimension Description Intelligence remain the quality gates.

The operations skill does not generate another description, invent property fields or replace the acceptance report. A synthetic presentation asset in a test fixture is not evidence that a real presentation exists.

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
