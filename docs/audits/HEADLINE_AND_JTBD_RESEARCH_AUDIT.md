# Audit: headline-writing and JTBD research from geelylearning-droid-patch-3

**Reviewed:** 2026-12-18  
**Source branch:** `geelylearning-droid-patch-3`  
**Source commit:** `7dfdbe1c3377326077f17666179f105193fcb957`  
**Source files:**
- `Навык заголовки, которые конвертируют (новостройки).md`
- `JTBD для новостроек Воронежа сегменты, тексты, реклама.md`

## Executive decision

**Adopt the useful editorial and research frameworks; do not import the source files as independent top-level skills.** The project already has one unified copywriting entrypoint, a Buyer Brief/JTBD layer, title research, a title-only experiment workflow and the Creative Performance Learning architecture. The new materials are integrated as subordinate references to avoid duplicate workflows, experiment stores and scoring.

## 1. Headline-writing research

### Adopt
- one primary idea and one buyer scenario per variant;
- concrete, verifiable differentiator rather than empty adjectives;
- identify the actual property and put useful meaning early;
- first description sentence is a separate surface from the platform title;
- title alternatives are hypotheses and should be measured against impressions, views, contacts and qualified outcomes;
- use platform-specific field constraints rather than generic title formulas.

### Reject or qualify
- **Avito 50-character limit:** not adopted. Existing project research says real-estate public titles may be assembled from structured category attributes. Verify current category form/API/autoload schema before assuming a free-form title or limit.
- **Cian 33-character limit / Premium requirement:** not adopted as current fact; verify official account/tariff/feed schema.
- **Cian case-study uplift:** source draft reports changes in views, favorites and calls but does not provide enough independently inspectable experimental details. Directional case only, not a forecast, project benchmark or causal guarantee.
- **First two words / 0.8–1.5 seconds / exact-number lift:** not adopted as universal behavioral laws. They may inspire readability hypotheses but need direct evidence and testing.
- **Ten variants / five formulas:** optional ideation format, not mandatory for every listing.
- Ranking, duplicate penalties and algorithm effects: no claims without current official documentation or controlled evidence.

The existing `docs/RESEARCH_REAL_ESTATE_TITLES.md` remains the platform-field authority within the project; the new headline reference adds editorial guidance but cannot override category/API truth.

## 2. JTBD research

### Adopt
- situation-based job statement: when / want / so that;
- Push / Pull / Anxiety / Habit as a way to understand motivation and hesitation;
- map one primary job to one main listing angle;
- connect buyer anxiety to an exact, scoped, verified fact;
- validate hypotheses with buyer interviews, CRM outcomes, chats/calls and viewing feedback;
- keep raw customer language separate from AI interpretation.

### Treat as hypotheses
The six scenario groups (first home/rent, expanding family, upgrade/trade-in, comfort/status, investment, relocation/student) are a useful initial library for new-build work in Voronezh. They are not exhaustive, proven market segments or evidence about any individual buyer. They should be adapted for other cities and property types only after local evidence.

### Not adopted as advertising facts
The source's market statistics, demand claims, mortgage rates/limits/terms, monthly payment examples, income thresholds, school proximity and investment/return examples lack sufficient direct primary-source evidence in the document or require current lot/bank-specific verification. Do not copy them into live ads.

## 3. Integration and reuse

- Main entrypoint remains `skills/avito-real-estate-copywriting/SKILL.md`.
- New subordinate references:
  - `skills/avito-real-estate-copywriting/references/HEADLINE_WRITING_STANDARD.md`
  - `skills/avito-real-estate-copywriting/references/BUYER_JTBD_REFERENCE.md`
- Existing `docs/RESEARCH_REAL_ESTATE_TITLES.md`, `docs/TITLE_EXPERIMENTS.md`, Buyer Brief, `description-intelligence.ts`, `listing-conversion-intelligence.ts`, and `docs/CREATIVE_PERFORMANCE_LEARNING.md` remain canonical implementations. No duplicate score or experiment store.
- P1.20.1 prior-art review is complete for the two files on the supplied branch. P1.20.2+ remain implementation work; architecture does not imply a live multi-component experiment system.

## 4. Remaining validation

1. Verify title-field behavior and limits from the current Avito category form/API used by the agency; do the same for Cian/Yandex only when those channels are enabled.
2. Validate scenario hypotheses with real interviews and CRM data, without demographic stereotyping.
3. Run the existing title-only matched-listing experiment with sufficient power and complete exposure windows.
4. Add further component experiments only through the existing Creative Performance Learning plan.
5. Do not claim conversion uplift until controlled evidence and qualified downstream outcomes support it.
