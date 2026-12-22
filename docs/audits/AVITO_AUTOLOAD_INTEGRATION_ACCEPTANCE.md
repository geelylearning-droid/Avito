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

The snapshot summary records these paths but this repository does not currently contain the full request/response schema for the v4 operations, their auth details, pagination fields, or response item identifiers. Do not write a parser from guessed fields.

### Secondary implementation reference: elchin92/avito-mcp

Repository: https://github.com/elchin92/avito-mcp

Useful source files:
- `src/domains/autoload.ts`
- `swaggers/autoload.json`
- `src/core/tool-factory.ts`
- `src/core/client.ts`
- `src/core/idempotency.ts`
- `src/core/policy.ts`

The secondary Swagger describes:
- `GET/POST /autoload/v2/profile` for a multi-feed profile (`feeds_data`);
- `POST /autoload/v1/upload` with no body; it launches processing of the URL already stored in the profile;
- `GET /autoload/v1/user-docs/tree` and `GET /autoload/v1/user-docs/node/{node_slug}/fields` for category metadata;
- older v2/v3 report and ID-mapping methods.

Important limitations:
- The same secondary Swagger marks v1 profile methods deprecated.
- The MCP's profile v2 and legacy report schemas are not sufficient evidence that they are the current preferred production contracts.
- The MCP implementation says all Autoload calls use Bearer auth although the Swagger top-level security declaration is absent. Treat this as implementation evidence, not proof of the current official auth contract.
- The MCP documents a one-upload-per-hour limit and states that manual upload processes all feed items, not just the scheduled `rate`. This is a high-impact operational constraint but must be rechecked against current official documentation and the intended account.
- The MCP's two-stage confirmation is not our human approval boundary; an agent can perform both stages.

Do not enable v2 profile writes, legacy reports, ID mapping or upload based only on this secondary repository.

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
- authentication scheme and required OAuth scopes/credential mode;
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

The UI must distinguish `GENERATED`, `VALIDATED`, `APPROVED`, `SUBMITTED`, `PROCESSING`, `PUBLISHED`, `REJECTED`, `UNCERTAIN` and `FAILED`. The exact mapping from Avito response values is defined only after the current v4 schema is imported.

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

1. **This branch:** pin the known paths and fail-closed registry behavior; document missing contract fields and acceptance.
2. **Next:** import official current v4 OpenAPI schemas and add fixture-based contract tests.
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
