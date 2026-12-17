# Notion read-only inventory adapter

**Status:** read-only API client + bounded source reader + typed property/complex mapper authored in feature branch; NOT TESTED / NOT CI VERIFIED / NOT LIVE VERIFIED. No production credential or canonical inventory persistence.

## API contract

- API origin is fixed to `https://api.notion.com`; callers cannot supply arbitrary URLs.
- API version is pinned to `2026-12-01` in `src/infrastructure/notion/notion-readonly-client.ts`.
- Data-source schema is retrieved from `GET /v1/data_sources/{data_source_id}`.
- Rows are queried from `POST /v1/data_sources/{data_source_id}/query`.
- The query includes `filter_properties` resolved from property IDs returned by schema discovery. This is required because the pinned API version returns only title properties by default for data-source queries.
- The client exposes no create/update/archive methods. The query POST is read-only.
- See Notion's official changelog and API reference: https://developers.notion.com/docs/changelog and https://developers.notion.com/reference/query-a-data-source.

## Safety and resource bounds

- Token is injected into the client by server-side composition; never pass it from HTTP request data or Notion page properties.
- Fixed HTTPS origin and redirect rejection.
- 12-second request timeout.
- 4 MiB response cap.
- Bounded retry count for transport errors, 429 and 5xx; honors Retry-After up to the configured cap.
- Minimum 350 ms between requests by default.
- Page size max 100, page count max 500, record count max 10,000 for one query scope. Notion query depth is limited to 10,000; larger inventories require separately designed, provably non-overlapping partitions.
- Cursor repetition is treated as an error.
- Any pagination cap with `has_more=true` produces `readStatus=INCOMPLETE`, never a complete watermark.
- `readStatus=COMPLETE` means only that the API pagination was exhausted. It does **not** prove a transactionally consistent point-in-time snapshot: Notion data-source pagination has no snapshot-isolation contract. The reader always returns `consistencyStatus=UNVERIFIED`.
- Schema fingerprint is SHA-256 over the discovered property ID/name/type and sorted select-option sets. It is used for drift detection and does not prove source snapshot consistency.

## Current configured Notion sources

The operational Notion databases are represented in project context by:
- Properties source: `4396a1d2-e97c-812d-a082-000bf899d213`
- Residential complexes source: `4396a1d2-e97c-8187-bdbb-000b63f59ade`

These identifiers must be confirmed as API data-source IDs by the backend integration. Do not assume a ChatGPT connector collection reference is automatically a Notion API data_source_id. Resolve the actual data-source IDs through the authorized integration and validate `object === "data_source"`.

The page-property display names previously observed in the workspace are not hardcoded into this adapter. The caller must pass the approved required-property name list, and the adapter resolves each name to the current immutable property ID. A missing required property fails closed.

## Not implemented yet

1. Configure server runtime secret `NOTION_API_TOKEN` and actual API data-source IDs `NOTION_PROPERTY_DATA_SOURCE_ID` / `NOTION_COMPLEX_DATA_SOURCE_ID`; the code reads these only from process environment and never from request data. The endpoint returns 503 until all three are configured.
2. Actual API data-source ID verification and live schema capture.
3. Approved property-name/type contract confirmed against the live API schema.
4. Exact identity reconciliation from namespaced agency source ID to an existing canonical `propertyId` and exact REVIEWED `passportId`.
5. Transactional, idempotent intake into the existing batch ledger.
6. A consistency strategy that can justify a stable snapshot boundary (or keep all reads preview-only), plus employee acceptance and security review.
7. Property-level preview drilldown with an active session + current property-grant check. The current endpoint is aggregate-only.

## Workspace schema cross-check (Notion connector, 2026-12-17)

The connected Notion workspace was read-only inspected via its data-source connector for both operational sources. All property names currently declared in `NOTION_PROPERTY_REQUIRED_TYPES` and `NOTION_COMPLEX_REQUIRED_TYPES` were present in the returned workspace schema. The select option sets were also captured and the preview test fixture was aligned to the actual workspace options:
- Property review, identity, availability, agency relationship, deal type and object type.
- Complex review and building class.

Important boundary: this validates the *connected workspace connector schema*, not the Notion REST API schema response or backend token access. The connector renders Notion rich text as `text`; the REST adapter correctly expects REST `rich_text`. Actual API `data_source_id` values and REST property IDs still need confirmation from the server integration. The operational source contains both legacy `price_rub` and migration field `price_rub_amount`; the adapter intentionally reads only `price_rub_amount`. The `agency_relationship` select is preserved as source data but does not independently verify legal agency rights.

## Typed mapper and preview use-case scaffold

`src/infrastructure/notion/notion-inventory-mapper.ts` now maps declared Notion REST property types (`title`, `rich_text`, `number`, `select`, `date`, `relation`, `url`) into a typed preview. It checks the current schema against expected property names/types, preserves raw property values and property IDs in field provenance, resolves the object→complex relation by exactly one Notion page ID, and quarantines missing/duplicate business IDs, duplicate page IDs, unknown select options, source conflicts, broken/multiple relations and schema/type mismatches. Namespaced agency keys use a collision-safe tuple encoding.

The mapper deliberately keeps `agencyRelationship=UNVERIFIED` and canonical property lifecycle `UNKNOWN`, even if Notion selects say otherwise. It reads only `price_rub_amount`; legacy `price_rub` is not mapped. It preserves all configured object/complex fields, validates select values against the discovered option set (included in the schema fingerprint), and quarantines unknown options, source conflict/rejected statuses, unresolved source identity, duplicate Notion page IDs, duplicate agency/complex IDs and broken/multiple complex relations. Relation page IDs are preserved in field-level provenance.

**Queue is hard-disabled:** the result is `PREVIEW_ONLY` (`queueEligible=false`) while snapshot consistency is unverified, canonical property identity is not reconciled, agency relationship evidence is absent, and backend passport/PKP gates have not run. `readStatus=COMPLETE` is transport completion only, not a queue authorization.

The source configs require actual Notion API data-source IDs supplied by server-side configuration. The workspace connector `collection://` identifiers are not assumed to be REST API data-source IDs.

No data is written to Notion or the canonical property database by this adapter. No token, account, live source, or production worker is configured by these changes. The HTTP route/UI is authored but NOT LIVE VERIFIED because no backend integration token or actual REST data-source IDs are configured. Test files are authored but have not been executed; no typecheck or CI run was performed.


## Aggregate preview route and access boundary

The server now exposes `GET /api/notion/inventory/preview` for authenticated administrators only. The response is deliberately aggregate-only: counts, read/consistency states, blocker codes and issue-code counts. It does not return Notion page IDs, agency IDs, titles, addresses, prices, photos, document links, or individual row values. The UI likewise does not render row samples. This preserves the project rule that an administrator does not automatically receive access to every property. A later per-object detail endpoint must resolve the canonical property first and re-check the active employee role and property grant before returning any row-level data.

The route allows only one preview read at a time in this server process and returns 429 while another read is in flight. It remains GET/read-only, queue-disabled, and makes no Notion or database writes. This is a process-local concurrency guard, not a distributed lock or general rate limiter.

**Current preview is an aggregate connectivity/schema/quality diagnostic, not an employee inventory browser.** It is not yet available against live Notion because API credentials and confirmed REST data-source IDs have not been configured or verified.

## Aggregate employee preview route (17.12.2026)

A read-only aggregate preview is wired into the existing Content Studio server:
- `GET /api/notion/inventory/preview`, administrator-only and authenticated.
- Requires server-side `NOTION_API_TOKEN`, `NOTION_PROPERTY_DATA_SOURCE_ID`, and `NOTION_COMPLEX_DATA_SOURCE_ID`.
- Returns only counts, source run metadata, pagination/consistency states, blocker codes, and aggregate issue counts. It does not return addresses, titles, prices, Notion page IDs, raw values, field provenance, or per-row samples.
- A process-local in-flight guard returns 429 for overlapping previews. Unexpected route errors are sanitized to a generic 502 response; server-side details stay out of the API response.
- UI text explicitly says that record-level details are hidden and require a separate property-grant check.

Snapshot reader now has a 180-second default wall-clock budget (configurable within a bounded range), a 64 MiB aggregate page-payload budget, per-response byte limits, page/record limits, and rate-limited retries. It re-reads the data-source schema after pagination; duplicate property IDs or schema drift during the read fail closed. These controls improve operational bounds but do not create Notion snapshot isolation. `consistencyStatus` remains `UNVERIFIED`, and the mapper remains `PREVIEW_ONLY`.

Rich-text mapping now prefers Notion `plain_text` (including mentions) and rejects unrenderable segments rather than silently dropping their content.

**Verification state:** tests are authored, including wall-clock budget, schema drift, duplicate schema IDs and rich-text behavior. They have not been executed. Typecheck/CI not run. No production token or live API request has been used.


## Exact identity reference and bulk-preparation gate (17.12.2026)

The mapper can expose a four-part reference for a non-quarantined property row:
- `sourceKey` = `notion_property_inventory_v1` (technical adapter namespace);
- `sourceRecordId` = Notion page ID;
- `sourceNamespace` = business namespace from the source record;
- `externalPropertyKey` = raw stable business `source_record_id` within that namespace.

The raw business key is no longer flattened into a composite string. Duplicate detection uses the pair `(sourceNamespace, externalPropertyKey)`, so the same key in separate source namespaces does not create a false collision.

Bulk preparation now refuses to call the identity resolver unless all four fields are present. A lone `sourceId` cannot resolve a canonical object. The pure resolver contract accepts exactly one APPROVED mapping candidate returned by an exact-key lookup and blocks conflicts, pending/revoked mappings, incomplete approval metadata and invalid UUID targets. It checks approver UUID/timestamp shape only; the future approval/persistence layer must verify the actor's active admin authority and append an immutable audit event. No fuzzy matching or automatic property creation.

This is **not a backend identity registry**. For phase one, Notion is the controlled operator register. The employee responsible for preparing/publishing the listing must confirm the exact object↔passport match and the review record must capture authenticated employee identity, timestamp, decision, exact passport reference and reason/evidence. Existing source `identity_status`/`review_status` values alone do not constitute approval. A Notion Person field is supporting evidence only until matched to an active Content Studio employee account, role and property grant. This human check does not prove legal agency ownership or publication authorization. No backend identity-registry table is created yet; queueing remains disabled until the employee review and authorization gates are actually implemented and accepted. The exact passport UUID is subsequently rechecked by the reviewed-draft service and authorized persistence path.


## Phase-one operator verification in Notion (approved 17.12.2026)

Notion is the controlled operational register for the first phase. For each property, the employee responsible for the listing must explicitly confirm the intended canonical property and the exact passport/document to use. The review record must preserve the authenticated employee, timestamp, decision, exact passport reference and reason/evidence. Missing, rejected, stale or conflicting reviews block preparation. A changed source identity or passport requires a new review.

Keep three distinct concepts separate:
- **Object↔passport match:** confirmed by the responsible publishing employee.
- **Agency ownership/representation:** not proven by a Notion select or by the employee's match confirmation; requires separate evidence if the product later makes ownership claims.
- **Publication authorization:** checked independently through active employee role/property grant and platform/account rules.

The current Notion schema's source `identity_status`, `review_status` and agency relationship values are source assertions, not a trusted approval audit. A Person property can support operator UX, but backend must bind it to an authenticated active employee account. This is a future implementation gate; aggregate preview remains read-only and queue-disabled until the workflow is implemented, reviewed and employee-accepted.

No separate backend identity registry is required in phase one. Revisit migration after observing real operator usage, corrections, conflicts and audit needs.
