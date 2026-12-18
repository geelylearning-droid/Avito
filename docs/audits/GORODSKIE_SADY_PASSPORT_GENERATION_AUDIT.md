# Audit: second generated ЖК passport — «Городские сады», Voronezh

**Date:** 2026-12-18  
**Target:** test the improved property-passport workflow on a different developer and a multi-phase project.  
**Notion page:** https://app.notion.com/43a6a1d2e97c81a78ff4c70a717615ff  
**Result:** useful first-pass research draft. Not approved for publication or production ingestion.

## Why this project was selected

The test deliberately uses a different developer (Воронежская Девелоперская Компания / ВДК) and a complex with multiple construction phases, multiple addresses and a separate EISЖС record for phase III. This tests whether the workflow can avoid flattening a multi-building development into one homogeneous object.

## What worked

- Official developer page was opened and inspected, with source locators recorded from the opened page.
- COMPLEX-level identity was separated from the phase III building record.
- Phase I/II handover and phase III key handover were kept distinct.
- Different finishing conditions by phase were preserved.
- Phase II EV charging stations were not generalized to all phases.
- The EISЖС ID 62600 was not stored as the complex's own immutable ID; the Notion complex_source_id was cleared because 62600 identifies a particular house/phase record.
- The Notion review status was changed to «На проверке», not «Есть конфликт»: no direct contradiction between the official developer's phase III key date and the EISЖС search result was established.
- The EISЖС page could not be opened. Its search result was explicitly marked as an unverified search observation; no fabricated line locator was added.
- The page body records that the EISЖС card and declaration need manual retrieval and verification.

## Main findings and defects

1. **Phase is not a canonical scope.** The domain contract uses COMPLEX, BUILDING and LOT. The first page draft initially used PHASE as a scope label. This was corrected in the saved Notion fact table: phase is a qualifier; subject scope remains COMPLEX or BUILDING.
2. **Complex identity has no single confirmed source ID.** The Notion property complex_source_id must remain empty until a true complex-level identifier is established. The ID 62600 belongs to the phase III building record.
3. **Building/phase matrix is incomplete.** Need one row per building: phase, address, EISЖС ID, cadastral parcel, permit, legal entity, commissioning date and key-transfer date.
4. **The official page's project-wide summary needs applicability mapping.** Six buildings and 13–22 floors are project-level ranges; they cannot be copied to each building.
5. **The number 231 is volatile.** It is the number of apartments shown as available for sale at the observation time, not a permanent complex characteristic.
6. **Infrastructure lifecycle is mixed.** The page combines existing, planned and future-tense claims. A lifecycle status is needed for each amenity.
7. **EISЖС is not fully verified.** Search results show ID 62600, address Akademika Pershina land plot 5, commissioning II quarter 2027, keys 31.12.2027, declaration 36-001009 dated 09.09.2026 and a construction schedule violation. The actual page did not open, so none of these should be treated as fully extracted or manager-confirmed.
8. **Notion still lacks per-fact structured properties.** The evidence register lives in the page body. The summary database fields are not a normalized observation store.

## Correct evidence from the opened official developer page

Source: https://vrndk.ru/projects/zhk_gorodskie_sady/

- Lines 95–111: project name, address cluster, metro/bus stop label, phase I/II status, phase III key date.
- Lines 133–151: six buildings, 13–22 floors, 231 units listed for sale, monolithic-brick type, finish options.
- Lines 183–194: apartment layouts and phase-specific finish descriptions: phase I 100% finish; phases II and III pre-finish.
- Lines 200–212: closed perimeter and car-restricted yard claims; some elements described as future implementation.
- Lines 231–242: underground parking claims and EV charging stations specifically on phase II surface parking.
- Lines 261–276: social hub and listed facilities, with the site describing the hub as being created by the city administration.
- Lines 389–391: developer page identifies ООО СЗ «Квартал-2» and says project declarations are on наш.дом.рф, house ID 62600.
- Lines 101–111: developer page says phases I and II are handed over and phase III keys are due 31.12.2027.

## Notion schema and corrections

The «Жилые комплексы» data source has only summary fields. It has no fact-level source/evidence/locator/status/subject fields.

Corrections applied to the page:
- complex_source_id cleared; 62600 is not a complex-level ID.
- source_namespace changed to vrndk_developer_site.
- review_status changed to «На проверке».
- phase labels in the fact table were corrected to canonical COMPLEX/BUILDING scope with phase as qualifier.
- handover_date and last_verified_at remain empty.

## Score

| Dimension | Score | Reason |
|---|---:|---|
| Object identity | 7/10 | Complex and phase III identified; no complete building matrix |
| Source coverage | 6/10 | Developer page opened; EISЖС page not accessible in this session |
| Provenance | 7/10 | Official page locators are reproducible; EISЖС evidence incomplete |
| Phase/scope discipline | 8/10 | Corrected to COMPLEX/BUILDING; detailed phase-to-building mapping remains |
| Conflict and uncertainty handling | 8/10 | Search-only evidence clearly quarantined as unverified |
| Freshness | 6/10 | Observation date recorded; some source-specific dates still need primary-document verification |
| Notion structure | 5/10 | Narrative fact register, not normalized observations |
| Publication safety | 9/10 | Candidate status, no copywriting approval, no unsupported property-level claims |

**Overall: 7/10 as a research draft; 4.5/10 as a machine-ingestible passport.** This is a qualitative review, not a software metric.

## Skill and roadmap changes

Added a mandatory multi-phase project rule to `skills/avito-property-passport/SKILL.md`:
- canonical scopes remain COMPLEX / BUILDING / LOT;
- phase is a qualifier, not a scope;
- do not place a building ID into complex_source_id;
- require a phase/building identity matrix;
- do not propagate construction, finish, parking, lifts or infrastructure across phases without explicit applicability;
- keep commissioning and key transfer as separate events.

Skill commit: `9dd0793c38fb0d22ab2f1aa2ff24e43d98278fbc`.

## Next acceptance criteria

1. Obtain and read the complete EISЖС card and current declaration for ID 62600.
2. Build the phase/building identity matrix from primary sources.
3. Confirm which legal entity and permit apply to each phase.
4. Verify the construction schedule and key-transfer dates independently.
5. Create or define a normalized fact/evidence register; until then, clearly label Notion page-body registers as operator-facing interim storage.
6. Add synthetic regression fixtures for multi-phase projects and mismatched project/building IDs.
