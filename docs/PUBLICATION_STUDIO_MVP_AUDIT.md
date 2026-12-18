# Publication Studio MVP — audit and exit criteria

**Audit snapshot:** 2026-12-16  
**Reviewed branch:** `integration/content-studio-stack-2026-12`  
**Reviewed HEAD:** `41809acadeb185c1ca6f559cb8dd842a818585af`  
**Product boundary:** local employee workflow only. No Avito/CRM connection, no live listing mutation, no automatic publication, no public deployment.

This document is the working acceptance checklist for the first useful Content Studio release. It deliberately separates implemented code, automated evidence, browser usability and commercial proof.

## Executive status

| Layer | Status | What is actually known |
|---|---|---|
| Passport extraction | Partial | DOCX and text-layer PDF extraction and field suggestions exist. Scanned PDFs without a text layer are rejected; OCR is not implemented. |
| Employee passport review | Implemented in backend | Extracted values remain suggestions until reviewed; review is property-scoped and audited. |
| PKP fact review | Implemented in backend | PKP evidence/status review is separate from passport review; claim eligibility fails closed when trusted evidence or human review is missing. |
| Description Intelligence | Partial | Semantic coverage, heuristic buyer-fit, fact-to-argument hypotheses, material descriptor checks, hook/CTA/readability diagnostics exist. This is not a general language-entailment engine. |
| Quality score | Needs redesign | Current score starts at 100 and subtracts fixed penalties for detected issues. It is a lint score, not a balanced multi-dimension assessment. |
| Variants and reviewer edits | Implemented in backend | Multiple versions persist; edits and primary selection are property-scoped and audited. |
| Photo lifecycle | Implemented in backend | Upload, protected read, reorder, cover selection and delete are covered by automated HTTP/storage tests. |
| Readiness checklist | Implemented in UI logic | Checks passport review, PKP facts, selected passed text, photos/cover and availability/price. It is preparation readiness, not publication. |
| Browser-level employee journey | Not verified | Existing inline-JS test checks parsing/syntax only. HTTP integration tests do not prove that the rendered browser UI works end-to-end. |
| Business impact | Not measured | No live Avito/CRM data or controlled outcome experiment is authorized or available. |

## Verified engineering evidence and current PR state

### PR #187 — integration candidate

- URL: https://github.com/geelylearning-droid/Avito/pull/187
- Branch: `integration/content-studio-stack-2026-12`; base: `main`.
- Status: open Draft, not merged.
- At the audit snapshot, GitHub compare reported the branch as diverged from `main`, 363 commits ahead and 3 behind; the PR contained 71 changed files and approximately 9.3k additions. GitHub currently reports the PR as mergeable, but that flag is not a substitute for reviewing this unusually broad integration diff.
- The branch must remain Draft until scope, migration compatibility, security and browser acceptance are reviewed. Do not merge automatically when CI turns green.

### CI evidence

- Run #2546 on `ae909f142b61d8cad2e528af100a1f32f003bfeb` failed: TypeScript passed; 864 of 865 tests passed. The one failure was the new Metropol descriptor test: the shared test helper retained its unrelated default title “2-комнатная квартира, 56 м²”, which correctly triggered two unsupported numeric claims. The test fixture was corrected to use the Metropol title in commit `067c6f0308bae1bd6fdd64533d21cfd91a68c904`. This was a fixture mismatch; do not weaken numeric fact validation to make it pass.
- Automatic CI run [#2547](https://github.com/geelylearning-droid/Avito/actions/runs/49876483961) passed on the corrected code SHA: TypeScript, all 865 tests, repository sanity and isolated media backup/restore drill.
- Automatic CI run [#2548](https://github.com/geelylearning-droid/Avito/actions/runs/49876842028) passed on the exact audit HEAD `41809acadeb185c1ca6f559cb8dd842a818585af`, including documentation changes. The CI gate is green for this snapshot.
- A successful CI run proves only the checked code and synthetic tests; it does not prove browser usability, live source collection, Avito ranking or conversion lift.

### PR #190 — separate Metropol HTTP acceptance branch

- URL: https://github.com/geelylearning-droid/Avito/pull/190
- It remains open Draft and targets a temporary CI branch, not `main`.
- Its branch has diverged from the integration branch (16 commits ahead and 3 behind at the audit snapshot). Do not merge or retarget it mechanically. First compare the exact unique changes and decide whether its synthetic fixture/provenance checks should be transferred into #187 or retained as a separate acceptance candidate.

## What the first employee workflow must demonstrate

The release is not “ready” because individual endpoints or modules exist. It is ready for an internal employee pilot only when one operator can complete this single property-scoped path in the browser:

1. Select one property and see an unambiguous active-object context.
2. Upload a DOCX or text-layer PDF passport; extracted values appear as suggestions, never silently as confirmed facts.
3. Review each extracted value. Conflicts with existing property data are visible and cannot be silently overwritten.
4. Review PKP facts separately. Each confirmed fact has trusted evidence/provenance or an attributable human decision; pending, conflicting, stale, unsupported or untrusted facts cannot become advertising claims.
5. Generate three meaningfully different editorial approaches from the same confirmed fact set.
6. For each version, see the target buyer need, verified fact, practical value and suggested argument; hypotheses are explicitly marked as unmeasured.
7. See a claim audit that identifies unsupported material descriptors and mismatched numbers, with a clear action: verify or remove.
8. Edit a version, save it as a new review-required version, compare variants and select a primary version.
9. Upload object photos, view the gallery, reorder, select a cover and delete a photo without cross-property leakage or stale UI state.
10. See an accurate preparation checklist. A synthetic/test object is always blocked from publication; “ready” means ready for employee final review only, never published.

The browser test must run against an isolated database and a local synthetic model endpoint. It must not call public OpenAI, Avito or CRM services.

## Tracked implementation work

- [Issue #191](https://github.com/geelylearning-droid/Avito/issues/191): P0 browser-level employee acceptance.
- [Issue #192](https://github.com/geelylearning-droid/Avito/issues/192): P1 explainable Description Intelligence quality rubric.

## Prioritized gaps

### P0 — Browser acceptance and employee usability

Current browser coverage is insufficient: `tests/content-studio-inline-js.test.ts` verifies that inline JavaScript parses, while the passport/photo suites exercise HTTP routes. Neither executes the UI in a real browser.

**Next implementation:** add a headless browser acceptance suite (Playwright or an equivalent maintained tool) to CI. Start the server on loopback with isolated PostgreSQL, deterministic synthetic model responses and a test-only employee account/property. Cover at least object switching, passport upload/review, PKP confirmation, generation/edit/selection, photo operations, readiness and a negative cross-property access case. Keep credentials and fixtures test-only. Do not expose the server publicly.

### P1 — Description quality assessment

Replace the single “100 minus fixed deductions” number with a diagnostic rubric whose dimensions are visible independently:

- factual support and claim integrity;
- relevance to actual search/buyer intent;
- strength and specificity of the opening hook;
- quality of the fact → buyer need → practical value → argument chain;
- semantic coverage without stuffing;
- readability and information hierarchy;
- CTA clarity and deliverability.

Critical fact/compliance blockers must override any score. Missing optional lead magnets must not reduce quality. Every dimension must show the reason for its assessment and “not enough data” where the evidence is absent. Do not present the result as CTR, conversion, ranking or sales prediction.

### P1 — End-to-end editorial evaluation on the Metropol fixture

Evaluate the three existing approaches against one frozen fact set. For every sentence, classify claims as confirmed fact, sourced contextual fact, editorial hypothesis or unsupported assertion. Compare strategies by buyer need and evidence, not by arbitrary numeric score. Confirm that finish, view, courtyard, balcony/loggia interpretation, availability, price and delivery timing are not overstated. Preserve synthetic provenance.

### P2 — Real-document pilot

After browser acceptance, use one genuine passport supplied by the owner or a permitted internal sample. Do not connect Avito or CRM. Record extraction accuracy, missing/conflicting fields, manual corrections, time to prepare and expert review findings. This is a workflow/quality pilot, not a conversion experiment.

### P3 — Photo Intelligence

Only after the text workflow is reliable, assess image technical quality, cover suitability and gallery order. Treat AI scores as heuristics. Do not claim CTR lift without lawful, comparable outcome data and controlled measurement.

## Release gates

- [ ] Exact current HEAD has green CI: typecheck, complete tests, migration-chain acceptance and media restore drill.
- [ ] Browser-level end-to-end workflow passes in CI on the exact candidate SHA.
- [ ] Employee can complete the full property-scoped journey without developer intervention.
- [ ] Cross-property access and stale-response scenarios are covered in browser tests.
- [ ] Claim audit blocks unsupported material claims and incorrect numeric values.
- [ ] Quality rubric exposes dimensions, explanations and uncertainty; it is not marketed as a conversion score.
- [ ] Synthetic objects remain permanently ineligible for publication.
- [ ] Documentation accurately states OCR, web research, browser validation and integration limitations.
- [ ] PR diff is reviewed and split/simplified where practical before any merge decision.

## Explicitly deferred

- Avito and CRM integrations, even read-only, until separately authorized.
- Automatic publication or mutation of live listings.
- Public/LAN deployment; current local-only security boundary remains.
- Competitive performance inference from competitor wording frequency.
- Ranking/CTR/conversion claims from synthetic fixtures or editorial scores.
- Full photo intelligence and own-listing analytics until Publication Studio passes its gates.

## Working rule

Do not add another module or test unless it closes one of the release gates above or materially reduces operator effort/risk. The next deliverable is a browser-verified employee workflow and a high-quality, fact-audited listing package—not more infrastructure for its own sake.
