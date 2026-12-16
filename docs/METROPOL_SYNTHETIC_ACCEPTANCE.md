# Metropol / flat 179 — synthetic acceptance scenario

**Status:** test fixture, not a real listing passport.  
**Fixture ID:** `metropol-voronezh-flat-179-v1`  
**Date frozen:** 2026-12-16

## Purpose

Freeze one repeatable example for the Content Studio journey:

synthetic passport → structured facts with provenance → buyer arguments → semantic clusters → title and description variants → claim audit → publication-readiness decision.

This fixture is deliberately mixed: a small set of fields references public project/listing pages, while uncertain fields are explicitly synthetic. The entire fixture remains **test-only**, including its public-source facts. No output generated from it may be treated as a real listing or published.

## Source and provenance rules

- `PUBLIC_SOURCE` facts retain their source URL and the fixture records the observed verification status.
- `SYNTHETIC` facts have no source URL and must remain `PROVIDED_UNVERIFIED`.
- Never convert a synthetic fact to `CONFIRMED` because it appears in a passport, generated description, or successful test.
- Keep ЖК, building/section, and apartment scopes separate.
- A project-level feature must not be copied into an apartment-level claim unless the relationship is explicitly supported.
- The system may generate internal draft variants using synthetic facts to exercise the workflow, but it must label the result as test data and block publication readiness.

## Fixture facts

### Public-source fields included for the test

| Scope | Field | Test value |
|---|---|---:|
| ЖК | Sections | 2 |
| ЖК | Floors | 25 |
| ЖК | Apartments | 323 |
| ЖК | Underground parking | Yes |
| Квартира | Section | 2 |
| Квартира | Floor | 8 |
| Квартира | Area | 34.8 m² |
| Квартира | Displayed price | 7,395,000 RUB |
| Квартира | Displayed price per m² | 212,500 RUB |
| Дом | Handover date shown by Дом.РФ | 2027-06-30 |

These values are a frozen test snapshot, not a guarantee of current availability, price, or contract terms. Source pages may change.

### Synthetic-only fields

| Field | Synthetic value | Required status |
|---|---|---|
| Отделка квартиры | Чистовая | `PROVIDED_UNVERIFIED` |
| Направление окон | Во двор | `PROVIDED_UNVERIFIED` |
| Площадь лоджии | 7.05 m² | `PROVIDED_UNVERIFIED` |
| Двор | Закрытый, без машин | `PROVIDED_UNVERIFIED` |

These are intentionally invented for exercising extraction, fact review, copy generation, and claim validation. They must never be represented as developer-confirmed facts.

## Expected product behavior

1. Load the fixture without calling the developer, Avito, CRM, or any external service.
2. Preserve each fact's scope, origin, verification status, and source URL.
3. Display synthetic values with an unmistakable test-data marker.
4. Allow internal draft generation so the complete workflow can be exercised.
5. Produce title and description variants from the fixture, but attach test-only provenance to every generated variant.
6. Audit every claim against the fact registry. A claim derived from a synthetic field must remain marked synthetic/unverified.
7. Do not silently use synthetic values in a real-publication candidate.
8. Return publication readiness as `BLOCKED_TEST_DATA` until the fixture is replaced by a real passport and the required facts are reviewed.
9. Keep missing or ambiguous facts visible; do not infer window view, finish, loggia measurement rules, or courtyard access from unrelated project facts.
10. Do not report CTR, conversion, buyer preference, or ranking effects. This fixture contains no performance observations.

## Automated checks included

- `tests/metropol-synthetic-acceptance.test.ts` checks the fixture's test-only boundary, provenance invariants, synthetic fact list, and arithmetic consistency.
- `tests/passport-http.integration.test.ts` builds a DOCX passport from this exact Metropol fixture and runs it through the HTTP import/review flow, PKP review, draft generation through a local synthetic endpoint, version persistence/selection, and photo lifecycle.
- The HTTP test marks the persisted property's `source_payload.contentStudioFixtureMode` as `SYNTHETIC_ACCEPTANCE`; the server allows internal draft generation but returns `publicationReadiness: BLOCKED_TEST_DATA` and the `synthetic_test_data` blocker.
- Every saved version's `generator.testData` stores the fixture mode, fixture ID, and `publicationEligible: false`; the HTTP acceptance test verifies all three persisted versions carry this provenance.

**Remaining limitation:** this is object-specific HTTP acceptance, not browser-level UI/usability validation. The test does not call public OpenAI, Avito, CRM, or the developer. It does not measure CTR, conversion, or ranking effects.

## Replacement rule

When real property materials become available, create a new real passport record with source evidence and reviewer decisions. Do not mutate this fixture into a real record and do not erase its synthetic origin. Keep the fixture as a stable regression case.
