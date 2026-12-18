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
