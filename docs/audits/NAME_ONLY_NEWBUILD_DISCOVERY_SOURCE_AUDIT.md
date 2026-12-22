# Name-only discovery of Russian new-build projects — source and rights audit

**Date:** 2026-12-22  
**Decision:** do not add an automated name-only catalog crawler yet. Existing URL-based intake remains the safe supported path. A name-only resolver requires a source with both reliable project-level identifiers and explicit permission for commercial automated reuse.

## Executive result

The research found public project pages and structured catalogs, but did not establish a source that the agency can lawfully and reliably query in bulk for name-to-project resolution without a separate agreement.

## Sources reviewed

### 1. ЕИСЖС / наш.дом.рф — official project catalog and API

- The public catalog exposes individual project pages with project identifiers, address, developer, construction stage, delivery information and other project facts. Example public project page: [ЖК БУНИН, project catalog](https://xn--80az8a.xn--d1aqf.xn--p1ai/сервисы/каталог-новостроек/объект/43167).
- The public website also exposes regional/developer catalog pages and search UI. These pages are useful as operator-supplied source URLs.
- The documented API «Сведения о жилищном строительстве» is described as available to authorized banks that meet the criteria under Government Decree No. 697; onboarding includes a request, agreement and technical connection. It is not a generally available public API for a small real-estate agency.
- Decision: keep the existing SSRF-safe URL intake for exact URLs supplied by the operator. Do not invent API access, reverse-engineer undocumented front-end endpoints, or crawl the whole public catalog until terms explicitly authorize commercial automated reuse and a stable public search interface is documented.

Official pages:
- [ЕИСЖС integration/API access](https://xn--80az8a.xn--d1aqf.xn--p1ai/интеграция)
- [Public catalog example](https://xn--80az8a.xn--d1aqf.xn--p1ai/сервисы/каталог-новостроек/объект/43167)

### 2. Отраслевая платформа данных ДОМ.РФ

- The platform terms allow any interested visitor to download public datasets; use must stay within the rights/conditions stated in each dataset passport. Paid datasets require an order and payment.
- The publicly described open datasets are primarily aggregated statistics (regional time series, construction volumes, building-material trends and similar indicators). The reviewed dataset «План ввода объектов строительства по кварталам» is regional/quarterly aggregate data, not a ЖК-level name-to-ID directory.
- Decision: useful for future regional market analytics, not a source for resolving an individual ЖК name to a project page.

Official pages:
- [Platform user agreement](https://xn--80aa5afjdkos.xn--d1aqf.xn--p1ai/documents/opd-user-agreement.pdf)
- [Example public dataset passport](https://xn--80aa5afjdkos.xn--d1aqf.xn--p1ai/dataset/1737ec5d-7bab-4beb-bb3f-750e7c838b37)

### 3. ЕРЗ.РФ — commercial database of developers and new-builds

- The database contains structured ЖК, building, developer and apartment information; standard exports are advertised from 50 RUB and custom exports from 10,000 RUB.
- However, ЕРЗ explicitly states that commercial use of its database without rightsholder consent is prohibited. A low-cost or free export does not by itself grant a commercial reuse license.
- Decision: do not use the ERZ database as an automated commercial lookup source without written permission/license. A standard export may be evaluated only after terms for internal agency use, storage, updates and derived passport generation are confirmed in writing.

Official pages:
- [ЕРЗ database and intellectual-property statement](https://profi.erzrf.ru/about.php)
- [ЕРЗ export options and pricing](https://profi.erzrf.ru/ERZ_services/)

## Product implications

1. **URL input is currently the only source-safe one-field path.** The operator supplies an exact developer or official catalog URL; the existing SSRF-aware collector fetches that source and creates evidence-linked candidate facts.
2. **Name-only discovery remains blocked.** A ЖК name is not a unique identifier; same-name projects, buildings and phases can collide. Never resolve solely by fuzzy name.
3. **Do not crawl search engines or undocumented internal catalog endpoints.** Do not treat public visibility as blanket permission for bulk commercial reuse.
4. **Do not use ERZ exports commercially without written consent.** The advertised price is not a license grant.
5. **Use platform.дом.рф open datasets only for aggregate regional context** when their dataset passports permit the intended use; do not treat them as project-level source data.
6. If the owner later obtains a license or supplies an approved export, add a narrow import adapter that preserves source ID, provider, dataset version, retrieval date, attribution and permitted-use terms. Keep all imported values CANDIDATE until evidence review.

## Next implementation slice

Continue the one-input Passport Builder on the already supported URL path and structured developer-file path. Do not build a speculative name resolver. The next code slice should reduce manual field mapping for already uploaded DOCX/RTF evidence using only exact, high-confidence field labels and explicit subject scope; ambiguous labels remain unmapped and visible as exceptions. PDF remains deferred by the current editable-document MVP decision; do not add a PDF parser in this slice.
