# Audit: first generated ЖК passport — Metropol, Voronezh

**Date:** 2026-12-18  
**Scope:** review of Notion passport v0.1 against `skills/avito-property-passport/SKILL.md`, `docs/PROPERTY_DATA_CONTRACT.md`, the live Notion data-source schema, and opened public sources.  
**Result:** useful research draft, not a fully structured/evidence-complete passport. Keep `review_status = Есть конфликт`; do not set `last_verified_at` or `handover_date`.

## Executive assessment

The generated passport correctly separated COMPLEX from LOT data, preserved the key delivery-date conflict, left all facts as candidates, quarantined a brochure with mismatched project identifiers, and blocked copywriting. These are important safety wins.

However, the first generation did not fully comply with the project's own evidence contract. The main defects are:
1. The fact table is incomplete as a backend observation register: it lacks canonical factKey mappings, subject IDs, evidence IDs, raw/normalized values, extraction method and observation timestamps. The existing source locators themselves were checked and are valid.
2. A blanket extraction confidence of 0.98/0.99 was assigned without a calibrated method.
3. The passport was saved as a long narrative and partial fact table, not a complete per-observation register with actual `factKey`, `subjectId`, source IDs, evidence IDs, raw/normalized values, extraction method and observedAt.
4. The Notion database schema has only summary properties and source links; it does not have individual fact/evidence records. The page body must therefore explicitly carry the evidence register, or a separate related evidence database must be designed later.
5. A developer-site legal disclaimer that says project indicators are planned and may change was not surfaced prominently enough.
6. The page's broad infrastructure summaries should be split into project commitments/plans versus completed/operational amenities.

## What was done correctly

- Identity uses a stable source ID (EISЖС ID 54532), city, address and cadastral number, rather than relying only on the name.
- Scope is limited to COMPLEX; the selected apartment is not mixed into the ЖК passport.
- Candidate facts were not promoted to VERIFIED/OPERATOR_CONFIRMED.
- The delivery date and commissioning date were kept separate.
- Conflicts were not resolved by choosing the newest or most convenient statement.
- The PDF brochure with ID 55029 and permit RU50-56-2015-541 was quarantined against the EISЖС record ID 54532 / cadastral parcel 36:34:0603025:143.
- Image rights remain PENDING.
- The fact-table line locators were checked against the opened source pages and are reproducible.
- Notion review status remains “Есть конфликт”.

## Evidence corrections from opened sources

### SRC-01 — developer project page

Opened source: https://rzv.ru/objects/v-realizatsii/metropol/

Actual evidence locations in the opened page:
- lines 262–279: stop claim, district, address, area range, advertised starting price and developer-stated commissioning quarter;
- lines 287–298: two sections, 25 floors, 323 apartments, park claim, underground parking, base finishing, full address;
- line 299: the site says its information is informational, prices are not a public offer, and project indicators/characteristics are planned and may change.

The previous passport used locators such as `URL#L125-L128` for the project name and `URL#L287-L291` for numerical characteristics. These references were checked against the opened page and are valid: the first includes the project title, while the second contains the two-section, 25-floor and 323-apartment figures. The other recorded ranges also correspond to the opened source sections.

### SRC-02 — project description

The separate project description URL was included in the passport, but the fact table did not give independently reproducible locators for its claims. Re-open it and record the actual text blocks before using those claims. Do not treat it as an independent source if it repeats the same developer copy.

### SRC-03 — developer news

Opened source: https://rzv.ru/news/gk-razvitie-zavershaet-stroitelstvo-zhk-metropol/

Actual evidence locations:
- lines 209–211: construction activities as described by the developer;
- lines 212–215: planned/advertised yard, parking, commercial premises, infrastructure and layout statements;
- lines 217–219: developer-stated IV quarter 2026 commissioning and article date 09-12-2026.

The passport's date 09.12.2026 is supported. However, the source describes some amenities in future tense (“будут обеспечены”, “предусмотрел”, “расположатся”) and construction work still ongoing. Those claims must remain planned, not operational.

### SRC-04 — ЕИСЖС / наш.дом.рф, ID 54532

Opened source: https://xn--80az8a.xn--d1aqf.xn--p1ai/проверка-новостроек/жилой-комплекс-метрополь-54532/

Actual evidence locations:
- lines 46–58: record title, date 10 December 2026 and ID 54532;
- lines 60–74: status “Строится”, commissioning I quarter 2027, key delivery 30.06.2027, cadastral parcel;
- lines 91–117: repeated status and dates; planned construction schedule is violated, previous delivery date 31.03.2027 is shown as violated and new date 30.06.2027;
- lines 138–150: construction permit expiry 20.07.2029 and project declaration №36-000930 updated 08.12.2026;
- lines 153–155: construction photos updated 30 November 2026.

This supports the date conflict: developer project page says III quarter 2026; developer news says IV quarter 2026; EISЖС record says I quarter 2027. Do not collapse commissioning and key delivery into one field.

### Quarantined brochure

Opened PDF: https://rzv.ru/upload/iblock/6a8/xqk8dfg7m100rss23i99ppbw8600457l/Metropol.pdf

Lines 170–178 show the same street reference but the footer names developer ООО СЗ ГРУППА КОМПАНИЙ «РАЗВИТИЕ», project ID 55029 and permit RU50-56-2015-541. This does not match the current EISЖС record ID 54532 and its Voronezh cadastral parcel. Quarantine is correct. Do not conclude it is fraudulent or definitively belongs to another object without further document identity evidence.

## Notion schema audit

The live “Жилые комплексы” data source contains summary properties:
- identity: `complex_name`, `complex_source_id`, `source_namespace`, `city`, `region`, `address`, `developer`, `official_website`;
- summary attributes: `building_class`, `construction_technology`, `ceiling_height_m`, `floors`, `finishing`, `parking`, `territory`, `security`, `transport`, `infrastructure`;
- workflow: `review_status`, `handover_date`, `last_verified_at`, `notes`, `passport_source_links`.

It does not contain fact-level source IDs, evidence IDs, locators, raw/normalized values, observation status, scope, subject ID, extraction method, confidence, reviewer, or per-fact timestamps. Do not pretend those fields are stored in the database properties. The page body currently carries the narrative evidence table; this is acceptable as a controlled first-stage operator register, but not a normalized backend evidence store.

The page currently leaves `handover_date` and `last_verified_at` empty. Keep them empty while the conflict is unresolved and no manager has reviewed the record.

## Quality score

| Dimension | Score | Reason |
|---|---:|---|
| Object identity and scope | 8/10 | Stable ID/address used; brochure mismatch caught |
| Source coverage | 7/10 | Developer page, news, EISЖС and brochure reviewed; the separate description page still needs claim-level locator mapping |
| Fact provenance | 6/10 | Locators are reproducible; canonical fact IDs and full observation metadata are missing |
| Conflict/anomaly handling | 8/10 | Delivery conflict retained; mismatched brochure quarantined |
| Scope discipline | 9/10 | Complex-level facts not mixed with apartment facts |
| Freshness and dates | 6/10 | Source/document dates present, but not consistently separated from observation/review dates |
| Notion structure | 5/10 | Summary properties only; per-fact provenance exists only narratively |
| Publication safety | 9/10 | Candidate statuses, rights pending and copywriting blocked |

**Overall: 7/10 as a research draft; 4.5/10 as a machine-ingestible property passport.** This is a qualitative audit score, not a software metric.

## Required changes to the skill

Added a mandatory pre-output QA gate:
- never fabricate line numbers or source locators;
- distinguish publication, document update, source observation and manager review dates;
- open every source URL and mark unavailable evidence NOT_COMPLETED;
- quarantine identity mismatches without overclaiming;
- do not invent confidence values;
- surface source legal disclaimers and project-plan status;
- inspect the live Notion schema before writing;
- keep a page-body fact register when the current database cannot store per-fact evidence.

## Next acceptance criteria

1. Keep the validated source locators; mark the uncalibrated confidence values as not assessed or recalculate them under a documented method.
2. Preserve the commissioning/key-handover distinction and the three-source date conflict.
3. Add a visible legal disclaimer note from the developer site.
4. Keep unverified summary properties blank; do not mark the page manager-verified.
5. For the next generated passport, require a fact register where every row has a canonical factKey or NEEDS_MAPPING, scope, subjectId, source/evidence reference, exact locator, raw/normalized value, candidate status and observedAt.
6. Add regression examples to the skill and synthetic acceptance fixtures before calling the workflow production-ready.

## Sources

- Developer project page: https://rzv.ru/objects/v-realizatsii/metropol/
- Developer news: https://rzv.ru/news/gk-razvitie-zavershaet-stroitelstvo-zhk-metropol/
- ЕИСЖС: https://xn--80az8a.xn--d1aqf.xn--p1ai/проверка-новостроек/жилой-комплекс-метрополь-54532/
- Quarantined developer brochure: https://rzv.ru/upload/iblock/6a8/xqk8dfg7m100rss23i99ppbw8600457l/Metropol.pdf
