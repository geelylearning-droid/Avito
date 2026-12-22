# Russian New-Build Source Registry

**Version:** 1.0  
**Status:** research routing contract; source availability and runtime adapters must be verified per run.

This registry prevents one source from being treated as authoritative for every fact. Authority is field-specific. Evidence class and fact status follow `docs/PROPERTY_DATA_CONTRACT.md`.

| Fact family | Preferred source | Fallback / discovery source | What it can establish | Limits / required checks |
|---|---|---|---|---|
| ЖК identity, developer, address | Official developer project page; official project documentation | ЕИСЖС / наш.дом.рф; municipal address records; professional portals for discovery | Project naming, developer, declared location and project relationship | Marketing brand may differ from legal project entity; resolve aliases and city |
| Project declaration and disclosed construction facts | ЕИСЖС / наш.дом.рф and linked official declaration | Official developer disclosure page | Declared project/building facts, legal developer, declared dates and characteristics | Exact project/building identifier matters; registry does not verify every marketing claim |
| Building / phase / section mapping | Official project documentation and registry records for each building | Official developer phase pages; permits/disclosures | Which building belongs to which phase/project | Never assume all branded phases share one legal project or deadline |
| Construction progress / commissioning | Official registry disclosures and dated developer progress reports | Municipal records; dated professional reporting for discovery | Declared status and dated progress statements | “Planned”, “under construction”, “commissioned” and “operating” are different states |
| Architecture, facade, entrances, courtyard, common areas | Official project specification, signed/issued project materials, developer materials | Dated brochures and professional coverage | What is designed/promised or physically described | Distinguish renderings/promises from completed/operating features |
| Apartment layouts, areas, floors, finish | Exact lot card, approved inventory/feed, project documentation applicable to that building/lot | Official price list or plan | Specific lot attributes when the source identifies the exact lot | Do not transfer a typical layout or another lot's data |
| Current price and availability | Authorized current developer/agency inventory with timestamp | Official lot page or price list with retrieval date | Current commercial offer at the exact lot | Highly volatile; apply code freshness policy and explicit recheck |
| Mortgage, installment, promotion, payment schedule | Current official program terms and applicable bank/developer conditions | Authorized operator confirmation with evidence | Terms for the named program and eligibility context | Never generalize from headline rate; preserve conditions, date and eligibility |
| Project internal infrastructure | Official project specification / handover documentation | Dated developer updates | Included/planned project facilities | Label planned vs built vs open; do not infer availability from render |
| External POIs and addresses | Municipal/open institutional data; official POI operator page | Reputable map provider | Destination identity, category and location | A map pin alone may not establish operating status or service quality |
| Pedestrian routes and travel time | Route provider returning pedestrian route | Owner-supplied route evidence with date | Route distance/time for the specified mode | Never convert straight-line distance; record provider, mode, endpoints and date |
| Resident / buyer language | First-party CRM, calls, chats, interviews and viewing feedback (authorized) | Public reviews, resident forums, local discussions | Actual statements/questions/concerns in the sampled source | Public samples are self-selected; quote with context/date and bias |
| Market demand and buyer priorities | Dated studies with sample/methodology | Official statistics and professional market reports | Broader market patterns within the study's scope | Does not prove demand or ICP for one ЖК |
| Competitor positioning and public offer | Competitor's official project pages and current inventory | Aggregators for discovery/cross-check | Publicly stated product and offer differences | Do not infer sales, lead quality, conversion or superiority |
| Media authenticity and rights | Owner/developer asset register and explicit usage permission | Original source metadata and written confirmation | Rights and asset provenance | Visual appearance does not establish rights, price, area or lot identity |

## ЕИСЖС / наш.дом.рф API access boundary verified 2026-12-21

The official ЕИСЖС API is a high-value source for developer, residential-complex and construction-object identity and disclosed project facts, but it is **not an anonymous, assumed-free public API**:

- The current official integration page describes API «Сведения о ЖС» for authorized banks meeting specified criteria and requires a connection request, information-interaction agreement, integration-environment testing and a separate production connection request: https://xn--80az8a.xn--d1aqf.xn--p1ai/интеграция
- Official ЕИСЖС publications describe the API as a business/commercial integration service for professional market participants, with tariff plans and optional paid retro-data access: https://xn--80az8a.xn--d1aqf.xn--p1ai/медиа/новости/2021/12/домрф-упростил-интеграцию-с-еисжс-для-участников-рынка-недвижимости and https://xn--80az8a.xn--d1aqf.xn--p1ai/медиа/новости/2022/05/домрф-запустил-новую-опцию-для-бизнес-сервиса-api-еисжс
- The official 2026 overview confirms machine-readable JSON/XML data and broad project/building coverage, but points to the official portal for access conditions rather than publishing an anonymous public endpoint: https://xn--80az8a.xn--d1aqf.xn--p1ai/медиа/статьи/2026/04/api-единой-информационной-системы-жилищного-строительства-цифровая-экосистема-строительной-отрасли-и-её-возможности-для-работы-с-id-одс

Treat API ЕИСЖС as NOT_AVAILABLE until the agency has a valid agreement, access credentials and approved commercial terms. Do not reverse-engineer undocumented endpoints or substitute a third-party mirror. Public availability of individual registry pages does not by itself establish permission for automated crawling; any public-page adapter still requires a documented access/terms review and bounded implementation.

## Open-data discovery and ЕРЗ boundary verified 2026-12-21

The Russian federal Open Data Portal (data.gov.ru) defines open data as machine-readable information intended for repeated, free use and provides a searchable catalog. This is a legitimate place to look for government-published regional construction datasets, but the targeted catalog searches did **not** identify a current nationwide dataset mapping ЖК names to official developer websites. The construction category contains heterogeneous, often regional datasets (for example, individual construction-permit registers); their coverage and freshness vary by publisher. Treat each dataset as a separate source: inspect its passport, owner, structure, update date, actual downloadable file and any stated conditions before use. Do not infer that a regional permit register is a complete ЖК catalogue or that it proves a marketing brand's official website.

- Portal and open-data definition: https://data.gov.ru/ and https://data.gov.ru/portal-back/api/v1/storage?id=2f13ba60-554a-4629-b1f2-59b8491c2dd5#page=2
- Construction-category catalog: https://data.gov.ru/datasets?search=%22category%22%3A%227f000101-8a81-1c49-818a-83f3a27f0000%22
- Example of a current regional construction-permit dataset (Nizhny Novgorod region, not a nationwide ЖК register): https://data.gov.ru/datasets/d418cb9e-291b-47af-84dd-81fc8a330a4d

ЕРЗ.РФ is a potentially useful professional discovery catalogue, but it is not currently an approved automated source for this product. Its published service page describes database exports, lists ЖК name, address and website fields among selectable export fields, and advertises a free standard field set alongside custom exports from 10,000 RUB. The actual export form is a request/contact workflow and states a minimum 10,000 RUB for the submitted export request. The portal also states that use of its information is permitted only with a hyperlink to the specific page; the database and processing software are registered intellectual property. These public statements do not establish a right to crawl the catalogue, extract its database or reuse it commercially in an automated product. Do not scrape ERZ or rely on a third-party mirror. A manually obtained export may be considered only after the exact offer, licence, permitted fields, update cadence and commercial/automated-use rights are confirmed in writing.

- ERZ service/pricing description: https://profi.erzrf.ru/info/services/
- ERZ export form and field/price selection: https://profi.erzrf.ru/unloading_erz/
- ERZ database and software notice: https://profi.erzrf.ru/info/

**Decision:** no qualifying free, current, commercially permitted and machine-usable name-to-official-URL discovery source has been verified. Keep name-only intake at NEEDS_SOURCE_URL. Government open-data discovery can be revisited for a specific region/dataset when a complete, relevant, current dataset is identified; it does not justify a generic crawler or weakening source authority.

## Buyer-voice source restrictions verified 2026-12-21

The following public real-estate platforms are useful for manually understanding buyer concerns, but their current published terms do **not** authorize the automated collection path required by Content Studio:

- **ЦИАН:** rules 7.2.3 and 7.2.7 prohibit unauthorized automated scripts for collecting information or interacting with the site, and restrict extracting/copying/using database materials without coordination. Do not build a scraper or use an undocumented third-party API as a workaround. See https://www.cian.ru/legal-documents/pravila_polzovaniya_sajtom_cian_287
- **Яндекс Недвижимость:** terms 2.11 state that user-published content is not intended for collection and further distribution by third parties; copying service data, including through automated means, and commercial use without prior written permission are restricted. Do not build an automated review harvester or republish review text. See https://yandex.ru/legal/realty_termsofuse/ru/

Their review pages may inform a human's qualitative desk research where the user independently accesses them, but a publicly reachable page is not itself permission for automated extraction, persistent quotation storage or commercial reuse. Re-check current terms and obtain written permission/licensing before enabling an adapter.

Preferred executable buyer-voice routes remain:
1. Authorized first-party CRM/call/chat/interview/viewing feedback with purpose limitation, minimization and redaction.
2. Owner-supplied research files or explicitly supplied excerpts with provenance.
3. A source with a documented API/license that expressly permits the intended automated access, storage and commercial analysis.

Until such a route is configured, report buyer voice as NOT_AVAILABLE; keep product facts and explicitly labelled analyst hypotheses separate. Never substitute search snippets, scraped copies, unofficial APIs or generic templates for observed buyer evidence.

## Source selection rules

1. Choose the source competent for the exact field, not the source with the most polished page.
2. Verify the exact project, building or lot identifier before extracting.
3. A source may be primary for one field and secondary for another.
4. Search snippets and AI-generated summaries are discovery-only.
5. Aggregator copies and syndicated articles are not independent corroboration.
6. If primary source is inaccessible, state the gap; do not silently promote a weak fallback to primary evidence.
7. Preserve the source's own wording when it is a promise, forecast or marketing statement.
8. Keep publication date and retrieval date separate.
9. Use current code freshness thresholds; this registry does not override them.
10. If the runtime lacks a connector/browser for a source, mark it NOT_AVAILABLE instead of pretending it was checked.

## Default source classes

Use the A–E provisional evidence-class rubric in `docs/PROPERTY_DATA_CONTRACT.md`. This registry does not assign a universal class to an entire domain. Classify each source in relation to the specific fact it supports.

## Minimum source metadata

`sourceId, canonicalUrl, publisher, sourceType, fieldAuthority, evidenceClass, title, publishedAt, retrievedAt, accessStatus, contentFingerprint`

Only persist fields supported by the actual source and runtime schema. Unknown metadata stays unknown; never fabricate publication dates, publishers or hashes.
