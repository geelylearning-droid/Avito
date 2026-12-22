# Avito Autoload integration contract and acceptance plan

**Status:** contract inventory started; account acceptance not performed.  
**Scope:** bulk publication of 300–500 new-build lots through Avito Autoload.  
**Safety:** all Autoload operations remain non-executable in the application registry until the gates below pass.

## 1. Product contract

The intended unit of publication is a versioned feed containing the selected inventory batch, not one HTTP publication request per apartment.

1. Import and validate a source inventory.
2. Generate each lot independently through the existing passport-backed Listing Studio pipeline.
3. Validate each listing against its own source facts and the current category requirements.
4. Build an immutable, versioned XML feed with a stable `Id` for every source lot.
5. Host that exact feed at an HTTPS URL reachable by Avito.
6. Read the current Autoload profile and verify the configured feed URL before any upload.
7. Require an explicit application-level approval for the exact feed hash, lot count, account and intended action.
8. Trigger one upload request only after the approval gate.
9. Reconcile the upload through current v4 status endpoints and persist per-lot outcomes.
10. Never retry an uncertain upload until the previous remote upload is reconciled.

Autoload upload processes the feed URL configured in the Avito profile. It is not a per-lot publish endpoint. A profile update may replace the whole profile, so it must not be used as an incidental side effect of generation.

## 2. Evidence and endpoint inventory

### Official snapshot already recorded in this repository

Source: `skills/avito-api/references/VERIFIED_CONTRACTS.md`, derived from the bundled official OpenAPI/reference snapshot.

| Method | Path | Current application status |
|---|---|---|
| POST | `/autoload/v1/upload` | Exact path recorded; mutation disabled |
| GET | `/autoload/v4/uploads` | Exact path recorded; read disabled |
| GET | `/autoload/v4/uploads/current` | Exact path recorded; read disabled |
| GET | `/autoload/v4/uploads/current/items` | Exact path recorded; read disabled |
| GET | `/autoload/v4/uploads/last_successful` | Exact path recorded; read disabled |
| GET | `/autoload/v4/uploads/last_successful/items` | Exact path recorded; read disabled |

The project snapshot records the paths, and a separately inspected public OpenAPI mirror exposes the v4 schemas and parameters. The mirror is secondary evidence, not the authoritative Avito-hosted artifact; the project must pin a verified source snapshot before enabling a parser. The concrete shape below is therefore suitable for contract planning and fixture design, but still requires confirmation against the current Avito-hosted specification and an authorized account response.

### v4 response contract observed in the public OpenAPI mirror

**Upload summary** (`UploadAutoloadV4`):
- Required: `upload_id` (integer), `stats`, `events`, `feed_urls`.
- Optional/nullable fields include `source`, `started_at`, `status`.
- `status` values documented: `processing`, `success`, `success_warning`, `error`.
- `feed_urls` is an array of `{ name, url }`; do not assume one URL.
- `stats` contains total `count` and a nested section tree. The `successful` section count is useful, but a successful upload can still contain item-level failures represented in other sections.

**Item result** (`UploadItemAutoloadV4`):
- Required: `ad_id` (the feed XML `Id`), `section: { slug, title }`, `messages`.
- Optional/nullable: `avito_id`, `avito_status`, `avito_date_end`, `feed_name`, `url`.
- `avito_status` examples/enumeration: `active`, `old`, `blocked`, `rejected`, `archived`, `removed`.
- Each message carries `code`, `title`, `description`, `type`, `updated_at`; types include `error`, `warning`, `alarm`, `info`.
- The stable reconciliation key is the feed's `Id` ↔ response `ad_id`, not Avito's numeric `avito_id`.

**Pagination and filters**:
- `GET /autoload/v4/uploads`: `perPage` default 10, max 50, min 1; `page` default 1, min 1; optional RFC3339 `dateFrom`, `dateTo`. Response contains `uploads` and `meta { page, pages, perPage, total }`.
- `GET .../current/items` and `GET .../last_successful/items`: optional `query` (one or more feed `Id` values, comma or pipe separated), `sections` (comma-separated section slugs), `perPage` default 20, max 100, min 1; `page` default 1, min 1. Response contains `items` and the same pagination metadata.
- `GET .../current` and `GET .../last_successful` return one upload summary, not paginated item details.

**Lifecycle semantics with architectural impact**:
- `current` means the latest upload that has processed at least one feed item; it can still be changing while processing.
- `last_successful` means the latest completed upload that processed all feed items. Its result may lag while Avito is deciding completion; a 404 means no matching upload exists.
- v4 item details are exposed only for the current upload and the last successfully completed upload. The API does not expose arbitrary historical item detail by `upload_id`.
- Therefore the application must immediately capture and persist all pages of item details after each upload, compare `upload_id` before/after pagination, and detect if a new upload replaced the current/last-successful view mid-sync. Never assume a later fetch can reconstruct an old batch.
- Keep a local immutable per-upload item snapshot. If another feed run is launched before details are captured, the previous run's item-level detail may become unavailable through v4.

**Authentication evidence**:
- The endpoint parameters require an `Authorization: Bearer ACCESS_TOKEN` header.
- Avito's auth reference lists `autoload:reports` in the scope list for `authorization_code`. The OpenAPI component also exposes that scope under `AuthorizationCode`; its `ClientCredentials` scheme has no listed scopes. The endpoint-level security binding in the inspected mirror is not explicit.
- The auth reference describes `client_credentials` as personal authorization, but does not list `autoload:reports` among its scopes. Do not assume that personal authorization automatically grants Autoload report access.
- Our existing `AvitoOAuthClient` implements `client_credentials` only. Therefore the typed read adapter can be unit-tested, but must not be assumed authorized to call Autoload. Confirm the effective requirement for the owner's account with Avito before enabling it.
- If `authorization_code` is required, the application needs a registered Avito app, a working HTTPS Redirect URI, an explicit owner-consent flow, and durable secure refresh-token storage. The reference says access tokens live 24 hours and refresh tokens one year; our current client does not implement refresh-token rotation. Implement this as a separate OAuth grant path rather than changing the existing client_credentials flow used by current integrations.
- The API documents 400/403/404/429/500/503 error responses for v4 reads. Treat 404 for current/last-successful as a potentially normal absence; treat 403 as an access/entitlement issue; respect documented rate limits and do not infer retryability from status alone.

### Category metadata discovery — read-only user-docs endpoints

The current public OpenAPI mirror in `elchin92/avito-mcp` also documents two Autoload category-documentation endpoints:

- `GET /autoload/v1/user-docs/tree` returns the nested category tree (`APICategoryTreeOut`).
- `GET /autoload/v1/user-docs/node/{node_slug}/fields` returns `APIFieldsOut`: field tags and labels, supported feed formats (`xml`/`excel`), value types, input/select/checkbox controls, required and dependency-driven required flags, allowed values/ranges, warnings and catalog links.
- Both endpoints expose `Last-Modified` and `If-Modified-Since` / 304 semantics. The fields endpoint documents 400/403/404 responses; 403 is an authorization failure.
- Catalog links may point to `/autoload/v1/user-docs/node/{slug}/field/{field_id}/values-json` or `values-xml`.

Swagger mirror inspected: https://github.com/elchin92/avito-mcp/blob/main/swaggers/autoload.json, revision `54c3480f6943fb630073c55d1ce8d6055429a6d7` (2026-12-22). The response models are sufficiently detailed to design a typed, read-only category-schema client, but this remains secondary evidence: no live response, current Avito-hosted template or category-docs OAuth scope has been verified. The Swagger security component lists `autoload:reports` for report access, but does not establish that it authorizes these documentation endpoints. Do not reuse the existing report scope by assumption.

**Implementation gate:** do not add a runtime category-schema client or enable these registry operations until the owner account has an authorized token and a successful read-only call proves the actual permission. Then fetch the tree, resolve the exact new-build apartment-sale leaf, fetch its field metadata and catalog values, preserve `Last-Modified`/conditional retrieval, hash and pin a sanitized schema snapshot, and compare it with the official template and checker. A 403 or disagreement is a hard blocker. No category path or field values are inferred from the candidate template ID 67066.
### Secondary implementation reference: elchin92/avito-mcp

Repository: https://github.com/elchin92/avito-mcp

Useful source files:
- `src/domains/autoload.ts`
- `swaggers/autoload.json`
- `src/core/tool-factory.ts`
- `src/core/client.ts`
- `src/core/idempotency.ts`
- `src/core/policy.ts`

The secondary Swagger and the current public reference describe:
- `GET/POST /autoload/v2/profile` for a multi-feed profile (`feeds_data`); the profile schema must be checked before any update because it can replace settings;
- `POST /autoload/v1/upload` with no body; it launches processing of the URL(s) already stored in the profile;
- `GET /autoload/v1/user-docs/tree` and `GET /autoload/v1/user-docs/node/{node_slug}/fields` for category metadata;
- v4 upload history and item-level status endpoints listed above.
- The public docs describe the upload launch as limited to one call per hour. This limit must be treated as a hard serialization constraint until confirmed otherwise.

Important limitations:
- The same secondary Swagger marks v1 profile methods deprecated.
- The MCP's profile v2 and legacy report schemas are not sufficient evidence that they are the current preferred production contracts.
- The MCP implementation says all Autoload calls use Bearer auth although the Swagger top-level security declaration is absent. Treat this as implementation evidence, not proof of the current official auth contract.
- The MCP documents a one-upload-per-hour limit and states that manual upload processes all feed items, not just the scheduled `rate`. This is a high-impact operational constraint but must be rechecked against current official documentation and the intended account.
- The MCP's two-stage confirmation is not our human approval boundary; an agent can perform both stages.

Do not enable v2 profile writes, legacy reports, ID mapping or upload based only on this secondary repository.


### Authentication compatibility blocker

The OpenAPI mirror exposes an Authorization Bearer header for Autoload. Its `AuthorizationCode` OAuth scheme lists scope `autoload:reports`; its `ClientCredentials` scheme does not list that scope. The operation-level security binding is not explicit in the mirror. Our existing `AvitoOAuthClient` implements `client_credentials` only.

Therefore the read adapter's unit tests prove request construction and response parsing, **not that the current Content Studio credential flow is authorized for Autoload**. Before enabling the adapter, confirm whether the intended owner account can use client credentials for these endpoints or whether a separate authorization-code grant is required. Do not silently add an OAuth flow or request scopes without confirming the account model and official requirements.

## 3. Application architecture: reuse, do not duplicate

Existing application components to reuse:
- `AvitoConfig` and `AvitoOAuthClient` for credentials and token acquisition;
- `AvitoReadOnlyApi` request/retry conventions where they are appropriate;
- `AVITO_OPERATIONS` as the evidence and execution gate;
- `AvitoMutationExecutor` / Execution Safety Layer concepts for audited mutations, extended for a feed-level action rather than forcing a fake `itemId`;
- `PostgresPropertyPassportStore`, immutable passport versions, selected lot facts and the existing passport-backed copywriter;
- the existing inventory and listing contracts rather than introducing a second lot/passport domain model;
- the existing batch generation primitive in PR #364 once its persistence and application-route integration are complete.

New responsibilities only:
- XML feed builder and category-specific XML serializer;
- secure immutable feed hosting;
- feed-level Autoload adapter;
- persistence for upload attempts and per-feed-item results, if no existing publication tables already cover them;
- synchronization/reconciliation from official v4 status responses.

Do not import the MCP server, MCP SDK, its second OAuth server, file-based state store or 148-tool surface into the production backend.

## 4. Fail-closed registry changes in this branch

The application registry now records the five v4 read paths plus upload as non-executable Autoload capabilities. Registry tests assert:
- exact known paths remain pinned;
- upload is a mutation;
- v4 status operations are reads;
- every Autoload operation remains disabled until account acceptance and exact parser contracts exist.

This is intentional. A path-only reference is not sufficient to make an API operation executable.

## 5. Required contract import before implementing the adapter

Import the current official Autoload OpenAPI/reference material into the repository and capture, for each operation:

- exact operation ID, HTTP method and path;
- authentication scheme and required OAuth scopes/credential mode (the auth reference lists `autoload:reports` under AuthorizationCode; confirm whether personal client_credentials is accepted for the intended account);
- path, query and header parameters;
- complete request and response schemas;
- pagination and maximum page size;
- response status lifecycle and terminal states;
- per-item identity fields and mapping to source feed `Id`;
- rate limits, retry guidance and upload concurrency restrictions;
- error response schema and which errors are safe to retry.

If the current official source does not document a field, keep it unknown and obtain a sanitized live response from an authorized account before parsing it.

## 6. XML/feed acceptance

The feed builder must be deterministic and must not invent values.

- XML 1.0 escaping and UTF-8 output.
- Stable, unique source `Id` per lot across revisions; no reuse for another apartment.
- One category per feed unless official contract explicitly supports mixed categories.
- Required category fields validated against current Autoload category metadata.
- Numeric values, dates, enumerations, images and URLs validated before serialization.
- Missing mandatory data blocks the affected lot; it must not be silently defaulted.
- Facts are sourced from the selected lot and its applicable building/complex facts only.
- Broker persona, presentation CTA and approved copy remain governed by the existing Listing Studio contract.
- Feed includes only the approved lot set; no accidental full-portfolio export.
- Output is immutable and hashed. The hash, item count, passport version and lot IDs are bound to approval.
- Feed URL is HTTPS, read-only, scoped to an opaque feed version and cannot expose internal app files or administrative routes.
- Feed hosting must not permit arbitrary URL fetching or user-controlled filesystem paths.

A feed must pass local XML parsing and category schema validation before it can be approved for upload.

## 7. Publication acceptance and failure semantics

No real upload occurs in automated tests.

| Scenario | Expected behavior |
|---|---|
| Profile missing | Block and request owner setup; do not silently create/overwrite it |
| Profile feed URL differs from approved feed | Block upload |
| Feed hash changed after approval | Invalidate approval |
| 300–500 lots in feed | One upload launch for that exact feed |
| Avito accepts launch request | Mark `SUBMITTED/UNKNOWN`, not `PUBLISHED` |
| Network timeout after POST | Mark `UNCERTAIN`; query remote state before retry |
| HTTP 401/403 | Stop; report auth/scope/account issue; no blind retry |
| HTTP 429 | Respect Retry-After/current documented limit; do not create parallel launches |
| HTTP 5xx/connection reset | Reconcile before any retry because remote acceptance may have happened |
| Partial feed processing | Persist every row status and exact Avito error; do not mark whole batch successful |
| Missing row in report | Keep status unknown; never infer rejection or success |
| Duplicate source `Id` | Block feed before upload |
| A source lot is removed from the next feed | Do not assume it is safely deleted/deactivated; require an explicit verified lifecycle rule |

The UI must distinguish `GENERATED`, `VALIDATED`, `APPROVED`, `SUBMITTED`, `PROCESSING`, `PUBLISHED`, `REJECTED`, `UNCERTAIN` and `FAILED`. Map Avito's upload-level `status`, item `section.slug`, item `avito_status` and `messages` separately; do not collapse them into one status. For example, upload-level `success_warning` is not proof that every item published, and an item can have a null `avito_id` while rejected. Preserve the raw Avito fields for later re-mapping.

**Race-safe v4 reconciliation algorithm**:
1. After launch, poll `current` until it refers to the intended upload (or an explicit timeout/uncertain state is reached); do not infer acceptance from the POST response alone.
2. Read every page of `current/items`, persisting each page transactionally with the observed `upload_id`.
3. Re-read `current` after pagination. If its `upload_id` changed, mark the snapshot inconsistent and reconcile again; never mix pages from two upload runs.
4. Once completion is reported, read `last_successful` and confirm its `upload_id` matches the run being finalized.
5. Read and persist all pages of `last_successful/items`, again checking the upload ID before and after the paginated read where available.
6. If a later run supersedes the current/last-successful window before details are captured, preserve an explicit incomplete/unknown state rather than inventing missing item outcomes.

Because v4 does not provide item details for arbitrary historical `upload_id`, the status-sync worker is time-sensitive and must serialize upload launches and complete item snapshotting before the next permitted launch.

## 8. Authorized account acceptance checklist

This is a manual/authorized acceptance gate, not a production action to run automatically.

1. Confirm the intended Avito account is eligible for Autoload in the real-estate category.
2. Confirm required credentials/auth mode and scopes without committing secrets.
3. Read the current profile without changing it.
4. Confirm the profile feed URL and schedule; capture a sanitized fixture.
5. Obtain the current category tree/fields and verify the exact real-estate node.
6. Host a tiny test feed (1–2 explicitly authorized test listings) on the controlled HTTPS feed host.
7. Obtain explicit owner approval for that feed hash and the test upload.
8. Trigger exactly one upload and capture the sanitized launch response.
9. Poll current v4 upload and item endpoints; capture response fixtures and pagination behavior.
10. Confirm mapping from source `Id` to Avito item ID and partial rejection semantics.
11. Confirm the effect of omitting an existing listing from a subsequent feed before supporting removals.
12. Record actual rate limits and retry behavior.

No account acceptance has been run as part of this branch.

## 9. Delivery sequence

1. **This branch:** pin the known paths and fail-closed registry behavior; document the v4 shapes and critical item-history limitation using secondary OpenAPI evidence.
2. **Next:** pin the current Avito-hosted OpenAPI artifact and diff it against the inspected mirror; add sanitized fixtures and schema/contract tests for v4 pagination, status and item results.
3. Implement read-only v4 status adapter using the existing OAuth/request layer; keep it disabled until the read acceptance passes.
4. Implement deterministic XML builder and category validation.
5. Implement immutable feed hosting and feed-hash approval.
6. Extend Execution Safety Layer with a feed-level Autoload mutation and uncertainty reconciliation.
7. Add Postgres upload/run/item-result persistence only after checking existing schema for overlap.
8. Connect the existing 1–500 batch generation to this pipeline; do not create a second batch orchestrator.
9. Add UI status and per-lot error repair.
10. Run CI and authorized small-feed acceptance before any production rollout.

## 10. Explicit non-goals

- No MCP server embedded in Content Studio.
- No direct per-apartment publish endpoint inferred from Autoload.
- No attempt to bypass Avito moderation, limits or duplicate controls.
- No automatic destructive profile overwrite.
- No blind upload retry.
- No live API call, production migration, deployment or merge in this work slice.
