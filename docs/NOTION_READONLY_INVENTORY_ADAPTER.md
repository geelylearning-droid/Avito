# Notion read-only inventory adapter

**Status:** implementation scaffold authored; not connected to production credentials or canonical inventory persistence.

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
- Page size max 100, page count max 500, record count max 50,000.
- Cursor repetition is treated as an error.
- Any pagination cap with `has_more=true` produces `INCOMPLETE`, never a complete watermark.
- Schema fingerprint is deterministic for the discovered property ID/name/type set. It is a drift detector, not a cryptographic signature.

## Current configured Notion sources

The operational Notion databases are represented in project context by:
- Properties source: `4396a1d2-e97c-812d-a082-000bf899d213`
- Residential complexes source: `4396a1d2-e97c-8187-bdbb-000b63f59ade`

These identifiers must be confirmed as API data-source IDs by the backend integration. Do not assume a ChatGPT connector collection reference is automatically a Notion API data_source_id. Resolve the actual data-source IDs through the authorized integration and validate `object === "data_source"`.

The page-property display names previously observed in the workspace are not hardcoded into this adapter. The caller must pass the approved required-property name list, and the adapter resolves each name to the current immutable property ID. A missing required property fails closed.

## Not implemented yet

1. Server runtime composition that reads `NOTION_API_TOKEN` from secret storage.
2. Actual API data-source ID verification and live schema capture.
3. Approved property-name/type contract for both sources, including relation and title properties.
4. Typed mapping from Notion pages into `PropertyInventorySourceRecord` and ЖК records.
5. Exact identity reconciliation from namespaced agency source ID to an existing canonical `propertyId` and exact REVIEWED `passportId`.
6. Read-only employee preview route/UI.
7. Transactional, idempotent intake into the existing batch ledger.
8. Employee acceptance and security review.

No data is written to Notion or the canonical property database by this adapter. No token, account, live source, or production worker is configured by these changes.
