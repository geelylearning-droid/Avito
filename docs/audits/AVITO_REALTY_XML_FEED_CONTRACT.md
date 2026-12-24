# Avito real-estate XML feed contract — evidence and implementation gate

**Review date:** 2026-12-22  
**Target:** new-build residential apartment sale listings, one stable feed for 300–500 lots.  
**Decision:** an internal, read-only XML preview serializer now exists in PR #392, but it is provisional and must not be treated as an accepted Avito feed. The public official category template and validator have not been retrieved. The exact new-build category/template, required fields, enumerations, dependencies, root structure, image representation and lifecycle rules remain unverified.

## 1. What is confirmed in the repository

The bundled Avito API snapshot recorded in `skills/avito-api/references/VERIFIED_CONTRACTS.md` includes:

- `POST /autoload/v1/upload` — launch the upload configured in the Avito Autoload profile.
- `GET /autoload/v4/uploads`, `/current`, `/current/items`, `/last_successful`, `/last_successful/items` — upload history and item-level status reads.

These API paths describe profile/upload/report operations. They do **not** define the real-estate XML feed schema, category tree, property field names or enum values. PR #365 keeps Autoload operations fail-closed and documents the OAuth/account acceptance gap. Reuse that work; do not duplicate its API client or registry.

## 2. Official documentation entry points found, but not retrieved

- Avito Autoload category format reference: https://autoload.avito.ru/format/realty/
- Avito XML validator: https://autoload.avito.ru/format/xmlcheck/
- Avito template catalogue: https://www.avito.ru/autoload/documentation/templates
- Template link referenced by an integrator for the general Avito XML feed: https://www.avito.ru/autoload/documentation/templates/67066?fileFormat=xml
- Avito's own business-channel video on XML autoload describes the official file-checker and category template links: https://www.youtube.com/watch?v=ALMy0MTa4xE

The official pages above were not accessible to the research runtime on this pass. A link existing is not evidence that its current template contents or category mapping are known. In particular, do not assume template 67066 is the new-build sale template until the downloaded official template itself confirms it.

## 2a. Fresh confirmation from Avito's own business channel

Avito's own business-channel video, “How to Set Up Auto-Upload Using an XML File” (published 26 May 2023), explicitly points operators to the official XML checker and category-template catalogue. The search result reproduces these exact destinations:
- XML checker: https://autoload.avito.ru/format/xmlcheck/
- Category templates: https://www.avito.ru/autoload/documentation/templates

The video confirms the official workflow (select a category-specific template, then validate the feed), but it does not expose the current new-build apartment-sale template contents or its field schema. Direct retrieval of the template catalogue, candidate template 67066 and checker still failed in this research environment. Therefore the schema gate remains closed. Source: https://www.youtube.com/watch?v=ALMy0MTa4xE (official “Авито для бизнеса” channel).

## 2b. Read-only category metadata API discovered

The `elchin92/avito-mcp` Autoload OpenAPI mirror lists two useful read operations on `https://api.avito.ru`:

- `GET /autoload/v1/user-docs/tree` (`userDocsTree`) returns `APICategoryTreeOut`: a category array with each node's `name`, `slug` and nested child categories.
- `GET /autoload/v1/user-docs/node/{node_slug}/fields` (`userDocsNodeFields`) returns `APIFieldsOut`: the selected category node, its fields and an optional alert. Each field can expose the exact XML tag, Russian label, description, supported feed formats (`xml` / `excel`), child fields and conditional content rules.
- Field-content schemas include data type, field type, required and required-by-dependency flags, dependency actions, allowed values/ranges, links to value catalogues and warnings. Responses advertise `Last-Modified` and `304` support via `If-Modified-Since`; the fields route also requires `node_slug`. The OpenAPI mirror documents `403` authorization errors.

**Important source caveat:** the `elchin92/avito-mcp` Swagger snapshot does not consistently show an operation-level security declaration for these routes. A separate older OpenAPI mirror marks both as `ClientCredentials`, and a separate endpoint catalogue labels them seller-scope. Treat those as corroboration, not a final auth contract. Confirm the current official operation security and required scope from Avito's live developer documentation or a successful authorized read before coding against them. Do not assume these endpoints are public or available without API access.

Sources:
- Swagger mirror and response schemas: https://github.com/elchin92/avito-mcp/blob/main/swaggers/autoload.json
- Separate endpoint catalogue: https://github.com/ilyautov/marketplaces-mcp-ru/blob/main/avito_mcp/endpoints.yaml
- Older mirror showing ClientCredentials security: https://gist.github.com/dialapus/b5b16108b18cd4701fc01a0bf9231084

**Practical path:** once the agency has authorized Avito API credentials, first call the tree endpoint read-only, identify the actual category path for new-build apartment sale (do not guess the slug), then call the fields endpoint for that exact slug. Save sanitized raw responses, response timestamps/Last-Modified and SHA-256 as a versioned schema snapshot. Compare the returned XML fields and dependencies with the official downloadable template and validate a synthetic feed through Avito's official checker. The current user has not supplied API credentials, so this path is documented but not executed.
## 2b. Category metadata API — a better retrieval path, still not an accepted schema

A current public mirror of Avito's Autoload OpenAPI contract was inspected in the elchin92/avito-mcp repository:

- Swagger file: https://github.com/elchin92/avito-mcp/blob/main/swaggers/autoload.json
- Inspected revision: `54c3480f6943fb630073c55d1ce8d6055429a6d7` (2026-12-22 research pass).
- `GET https://api.avito.ru/autoload/v1/user-docs/tree` — category tree; response schema `APICategoryTreeOut` / `categories`, nested category nodes include IDs, names, nested nodes and `show_fields`.
- `GET https://api.avito.ru/autoload/v1/user-docs/node/{node_slug}/fields` — category-specific field metadata; response schema `APIFieldsOut` / `fields`.
- The field model describes the exact feed tag and Russian label, supported feed formats (`xml`, `excel`), data type (`string`, `integer`, `float`), control type (`input`, `select`, `checkbox`), required and conditional-required flags, dependencies, allowed values/ranges, warnings, and catalog value links.
- Both operations document `Last-Modified` and conditional `If-Modified-Since` behavior (304 when unchanged). The fields endpoint documents 400, 403 and 404 outcomes; 403 is described as an authorization error.
- The mirror's schema example includes catalog value URLs under `/autoload/v1/user-docs/node/{slug}/field/{id}/values-json` and `values-xml`.

**Important qualification:** this is a third-party mirror of an OpenAPI document, not a successful call to Avito and not the retrieved official category template. The inspected operation definitions do not make a category-docs OAuth scope explicit. The security scheme lists `autoload:reports` for report access, but do not assume this scope authorizes category metadata. The account must successfully call the two read-only endpoints; record the actual status, response, `Last-Modified`, category slug and hash before treating the returned metadata as an accepted snapshot. No user account credentials were available or used in this research pass, and no live request was made.

**Updated implementation path:** once the agency has authorized API access, call the category tree, resolve the exact new-build apartment-sale leaf (do not infer the path from its Russian label alone), then fetch its field metadata and linked catalogs. Pin the sanitized responses as a versioned schema snapshot. Compare the resulting XML tag list and requirements against the official downloaded template and the official checker. A mismatch or 403 remains a blocker; never silently fall back to third-party hardcoded tags.
## 3. Secondary evidence — useful only as hypotheses

1. Domoplaner links its generic “Avito XML” feed to template 67066, “Avito XML – Вторичка” to 67067, commercial property to 67087 and parking spaces to 67090. This suggests that 67066 and 67067 are distinct residential templates, but the page does not prove which official subcategory or deal type template 67066 represents. Source: https://domoplaner.ru/lib/feed-avito/
2. A 2026 integrator article describes the general Avito XML shape as `Ads` containing one `Ad` per listing, with a stable `Id`, category, address, price, description and photos; it explicitly says required fields vary by subcategory and should come from the Avito category classifier. These are secondary notes, not an accepted schema. Source: https://m-context.ru/blog-monster-context/avito-avtozagruzka-xml-nastroyka/
3. The same article identifies the official category-format catalogue and XML checker as the pre-upload validation path. It also distinguishes XML syntax/schema validation from later upload errors and moderation. Do not treat its suggested common tags or operational limits as an official category contract.
4. The Bitrix solution vendor's historical change log says `DealType` and `RoomType` became mandatory for its Avito real-estate export from 25 Nov 2021 and mentions later fields such as `Decoration`, `Status`, `BalconyOrLoggia` and `ViewFromWindows`. This is historical implementation evidence only; it is not proof that those exact names, allowed values or required flags remain current. Source: https://marketplace.1c-bitrix.ru/solutions/citrus.arealtypro/
5. The `elchin92/avito-mcp` Swagger mirror documents the read-only category tree and category-field operations described in section 2b. The schemas are useful for planning a schema-driven mapper, but the exact category slug, current field response and operation security have not been verified against Avito's live API. Source: https://github.com/elchin92/avito-mcp/blob/main/swaggers/autoload.json

## 4. Do not implement from these assumptions

The following remain unverified for the new-build residential sale category:

- Exact category path, category slug and template ID.
- Root element attributes, XML version and required encoding declaration.
- Whether one feed may contain mixed categories or deal types.
- Exact required/common tags and exact spelling/case.
- New-build-specific fields, including developer/project/building identifiers, construction stage, commissioning dates and apartment attributes.
- Allowed values and dependencies for property type, deal type, room type, finishing/decoration, building type, balcony/loggia, view and other category options.
- Required address granularity and location identifiers.
- Price integer/decimal rules and currency semantics.
- Photo element shape, order, count, size, URL reachability and redirect rules.
- Contact fields and contact-method defaults.
- Stable `Id` update semantics, behavior when an item disappears from the feed, and any separate Avito ID field.
- Feed size/row limits and schedule semantics for this exact category.

Do not copy values from generic real-estate feeds, old Bitrix modules, third-party CRM templates or the MCP Swagger into production code. Do not invent defaults for missing mandatory facts.

## 5. Required acceptance package before coding

Obtain the current official template for the exact category “Недвижимость → Продажа → Новостройки/Квартиры” (confirm the actual hierarchy in Avito's UI; do not assume the wording). Save the unmodified official XML or XLSX template and record:

1. Download date, official URL/template ID, selected category path and file hash.
2. Exact root/document structure and a minimal valid sample `Ad`.
3. Every field's exact tag, type, required/optional status, cardinality, allowed values and conditional dependencies.
4. Location/address, price, contact and image rules.
5. Stable source `Id` update semantics and removal/archive behavior.
6. Current XML checker result for a synthetic 1-listing feed, then a 3-listing feed.
7. Sanitized validation errors for deliberately missing/invalid required fields.

If the account exposes the category user-docs endpoints, capture their sanitized responses and compare them to the official downloaded template. Pin both the template and metadata snapshot in the repository. Treat a disagreement as a blocker, not as permission to guess.

## 6. Implementation sequence after acceptance

1. Add a versioned category schema snapshot and a deterministic mapping from existing passport/lot facts to exact Avito fields.
2. Validate every lot independently; missing required data blocks that lot with a field-specific diagnostic.
3. Serialize XML 1.0 UTF-8 deterministically, escape text safely, and use CDATA only where the accepted template requires it.
4. Use stable lot-derived `Id` values that never change between revisions and are never reused for another apartment.
5. Build an immutable feed snapshot with hash, passport version, selected lot IDs and schema version.
6. Validate the output locally, then against Avito's official checker with synthetic data.
7. Only then proceed to stable HTTPS hosting and the separate, explicitly authorized Autoload upload/reconciliation flow.

**Implementation status (PR #392, 2026-12-23):** a provisional read-only serializer, lot mapper and batch preview route have been implemented. The serializer consumes category fields supplied at runtime and validates required fields, types, ranges, enumerations, dependencies and catalog warnings where metadata is present. It builds an internal XML document and returns it only when every lot passes local checks. The HTTP integration test uses an offline MCP fixture with a **fictional category tree and fictional fields**, plus synthetic persisted PASSED/READY review outcomes; this proves application control flow only. It does not prove genuine Avito schema compliance, real editorial approval, official XML checker acceptance, live account eligibility or publication. The browser explicitly states that the official validator has not run.

**Known provisional serializer assumptions:** the current output hardcodes the XML declaration, Ads formatVersion=3 / target=Avito.ru root attributes, Ad elements, Images with Image url attributes, CDATA for Description, and Option children for checkbox values. These are implementation choices, not verified requirements for the new-build category. Do not use the generated file for upload or describe it as Avito-valid until the official template and checker acceptance package in section 5 is complete.

**Current status:** no exact new-build category response, official template contents or live validator result has been obtained. No pinned official schema snapshot exists. No live validator request, account call or publication action has been performed. The serializer and mapping are provisional internal preview functionality only.

## 7. Additional secondary evidence — new-build identity and feed readiness (2026-12-22)

A current MACRO integrator guide provides useful operational evidence for Russian new-build apartments, but it is **not an Avito-published schema** and must not be used as the serializer contract:

- Its Avito feed workflow supports selecting primary vs secondary inventory, operation type, object categories and houses; it also requires a usable address, price, apartment characteristics, non-empty contact name, valid contact phone and images where applicable.
- For Russian apartments in new-builds, the guide says a category/directory association is required before a normal feed export. The XML field is `NewDevelopmentId`; the value is the Avito directory ID for the selected building/section, or the complex if no building/section is selected. The guide says these IDs are obtained from an Avito manager. A generic developer building name or a developer's external inventory key is not a substitute.
- It lists common feed fields such as `Id`, `Category`, `OperationType`, `Description`, `Address`, `Price`, `ManagerName`, `ContactPhone`, `PropertyRights`, `Images` and optional characteristics. These names are a readiness checklist only; exact requiredness, types, enums, nesting and validation must come from the official selected-category template.
- It warns that XML presence does not mean Avito will accept the item. Missing contact details or a missing new-build directory association can cause the item to be skipped before or during feed processing.
- It documents that feed selection and account/company settings can exclude new-builds, and that "only own inventory" or exclusivity filters change which lots are emitted. This reinforces the need to keep developer-supplied inventory separate from proof of agency ownership/mandate.

Source: MACRO guide, “Авито”, especially sections on feed preparation, new-build directory mapping and common fields: https://docs.macrodigital.ru/docs/964/avito (accessed 2026-12-22). This is secondary integrator documentation; treat all details as hypotheses to verify against the exact current official Avito template and account configuration.

The Domoplaner guide links template 67066 for its generic “Авито XML” feed and 67067 for its “Авито XML – Вторичка” feed: https://domoplaner.ru/lib/feed-avito/ (accessed 2026-12-22). This does **not** prove template 67066 is the current new-build apartment-sale template. Keep the category/template selection unresolved until the downloaded official template itself establishes the exact category path and purpose.

### Consequence for our implementation

Do not emit a production feed merely because CSV/XLSX inventory contains building and apartment labels. Before serializer implementation, the accepted input/readiness contract must resolve at least:
1. Avito's own new-build directory ID (`NewDevelopmentId`) for each complex/building scope, from an authoritative Avito source or owner-provided account mapping;
2. full address and address components required by the selected category;
3. stable feed `Id` lifecycle across updates, removals and re-listings;
4. seller/property-rights classification and authorized right to advertise each lot;
5. valid contact identity/phone and image URLs reachable by Avito;
6. exact price, room/studio, area, floor and category-specific enum/conditional rules;
7. official validator acceptance for a synthetic one-item feed and then a representative multi-item feed.

The existing inventory importer intentionally does not invent these values or promote developer stock to proof of agency rights. A future feed-readiness report should distinguish **missing data**, **missing Avito directory mapping**, and **missing authority/permission evidence** rather than silently filling defaults.


## Optional owner-confirmed Avito new-development directory ID

The new-build passport UI permits recording `avito.NewDevelopmentId` as a manual candidate at either complex or building scope. This is an optional handoff for an ID obtained by the owner from Avito's directory/account; it is not inferred from a project name and is not treated as an official required-field conclusion.

The fact remains excluded until separately reviewed. The feed mapper uses it only when the approved passport contains a current explicit applicability relation to the exact apartment and the selected category metadata exposes the matching XML tag. If the selected category does not expose that tag, the mapper does not emit it. This does not resolve the official new-build template/validator gap or establish that the field is mandatory for every account/category.
