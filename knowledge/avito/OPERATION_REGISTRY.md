# Avito Operation Registry

This registry contains only operations/capabilities supported by the evidence currently available to this project.

**Safety rule:** an endpoint is not executable merely because an older audit says it existed. Exact method/path/request/response must be copied from the official bundled OpenAPI/reference snapshot or reverified live before an adapter is enabled.

## Evidence levels

- `CONFIRMED_EXACT` — exact method/path/contract available from official evidence in this repository.
- `CONFIRMED_SCHEMA_AUDIT` — prior audit explicitly verified the capability/contract against the bundled official OpenAPI, but this repository does not yet contain enough source material to reproduce the exact path.
- `NEEDS_SOURCE_IMPORT` — capability is relevant, but exact contract must be imported/verified.
- `HUMAN_OR_EXTERNAL` — supplied by CRM/operator/another system, not inferred from Avito.
- `NOT_EXECUTABLE` — must not be wired to a mutation adapter.

## Account identity

```yaml
capability: account_identity
evidence_status: CONFIRMED_EXACT
method: GET
path: /core/v1/accounts/self
mutation: false
financial: false
adapter_enabled: true
notes: Existing read-only connectivity/scope check.
```

## Item inventory

```yaml
capability: list_items
evidence_status: CONFIRMED_EXACT
method: GET
path: /core/v1/items
mutation: false
financial: false
adapter_enabled: true
notes: Bundled official OpenAPI operation getItemsInfo, scope items:info.
```

## Stats v2 — item metrics

```yaml
capability: item_statistics
evidence_status: CONFIRMED_EXACT
method: POST
path: /stats/v2/accounts/{user_id}/items
mutation: false
financial: false
adapter_enabled: true
known_response_shape: result.groupings[].metrics[{slug,value}]
known_grouping_semantics:
  day: time series by day, not per-item rows
  item: required when item-level grouping is needed
notes:
  - Do not parse metrics as object properties.
  - Unknown response shapes fail closed.
  - Read-only POST may use bounded retry policy distinct from mutation retry policy.
```

## Stats v2 — spendings

```yaml
capability: spendings
evidence_status: CONFIRMED_SCHEMA_AUDIT
method: POST
path: TBD_FROM_OFFICIAL_SCHEMA
mutation: false
financial: false
adapter_enabled: false
known_response_shape: result.groupings[].spendings[{slug,value,services}]
known_constraints:
  itemIDs_filter: not exposed by bundled official itemAnalytics schema; adapter filters validated item-group rows locally
  response_grouping: date-oriented; do_not_assume_per_item_spend
  rate_limit: prior schema audit reported one request per minute
notes: Per-listing CPL must not be fabricated from an account/date spending response that lacks per-item attribution.
```

## Qualified leads

```yaml
capability: qualified_leads
evidence_status: HUMAN_OR_EXTERNAL
provider: CRM/company funnel
mutation: false
financial: false
adapter_enabled: false
notes: Avito contacts are not qualified leads.
```

## Paid promotion / CPX

```yaml
capability: paid_promotion
evidence_status: CONFIRMED_SCHEMA_AUDIT
method: TBD_FROM_OFFICIAL_SCHEMA
path: TBD_FROM_OFFICIAL_SCHEMA
mutation: true
financial: true
adapter_enabled: false
known_request_constraint:
  itemIds: array[1..100]
known_negative_evidence:
  item_ids: invalid_field_in_prior_implementation
default_autonomy: L2
notes:
  - Exact read path `GET /cpxpromo/1/getBids/{itemId}` and response parser are present in the bundled contract and read-only adapter.
  - A successful contract-level implementation does not prove that CPX is enabled for real-estate items or this account; use the Content Studio read-only probe with an authorized real-estate item.
  - The response is about the selected own item/action type; it is not a competitor-bid feed and does not guarantee search rank.
  - Requires preflight, immutable ActionPlan, matching approval, financial caps, audit log and reconciliation.
  - Never blindly retry an uncertain paid mutation.
```

## Publication / item mutation

```yaml
capability: publish_or_edit_listing
evidence_status: NEEDS_SOURCE_IMPORT
method: TBD_FROM_OFFICIAL_SCHEMA
path: TBD_FROM_OFFICIAL_SCHEMA
mutation: true
financial: possibly
adapter_enabled: false
default_autonomy: L2
notes:
  - Do not infer that direct publication/editing is available for this real-estate account.
  - Autoload may be the applicable integration path; account/category eligibility must be verified.
  - Human execution remains the fallback when no allowed API path is confirmed.
```

## Autoload

```yaml
capability: autoload
evidence_status: NEEDS_SOURCE_IMPORT
adapter_enabled: false
notes:
  - Legacy methods have a retirement/migration schedule in the supplied API materials.
  - Exact current upload/feed/status operations must be verified before implementation.
  - Generated XML must be valid XML 1.0 and category-specific; no guessed category mapping.
```

## Messenger send

```yaml
capability: send_message
evidence_status: NEEDS_SOURCE_IMPORT
method: TBD_FROM_OFFICIAL_SCHEMA
path: TBD_FROM_OFFICIAL_SCHEMA
mutation: true
financial: false
adapter_enabled: false
default_autonomy: L2
notes: Verify scopes, privacy requirements, rate limits and exact request schema before enabling.
```

## Adapter enablement gate

A mutation adapter may be enabled only when all are true:

1. exact official method/path/request/response are present in project references;
2. required OAuth mode/scopes are known;
3. account/category eligibility is verified;
4. contract tests use official-shaped fixtures;
5. preflight returns `READY`;
6. Execution Safety Layer permits the autonomy level;
7. paid actions have explicit monetary caps and approval;
8. uncertain completion has a documented reconciliation path.

Until then the capability stays fail-closed.


## Exact contracts imported from bundled OpenAPI — 2026-10-29

The bundled official OpenAPI resolves several previous TBD entries:

- `GET /core/v1/items` — operation `getItemsInfo`, scope `items:info`.
- `POST /stats/v2/accounts/{user_id}/items` — `itemAnalytics`, scope `stats:read`.
- `POST /stats/v2/accounts/{user_id}/spendings` — `accountSpendings`, scope `stats:read`.
- `GET /cpxpromo/1/getBids/{itemId}` — `getBids`, scope `cpxpromo:read`.
- `POST /cpxpromo/1/getPromotionsByItemIds` — `getPromotionsByItemIds`, scope `cpxpromo:read`.
- `POST /cpxpromo/1/setManual` — `saveManualBid`, scope `cpxpromo:edit`.
- `POST /cpxpromo/1/setAuto` — `saveAutoBid`, scope `cpxpromo:edit`.
- `POST /cpxpromo/1/remove` — `removePromotion`, scope `cpxpromo:edit`.
- `POST /core/v1/items/{item_id}/update_price` — `updatePrice`.
- `POST /autoload/v1/upload` — `upload`.
- `GET /autoload/v4/uploads/current` — `getCurrentUpload`.

**Contract correction:** the bundled OpenAPI schema for `getPromotionsByItemIds` uses `itemIDs` with 1..200 entries. This takes precedence over earlier audit notes mentioning `itemIds` / 1..100.

Read operations can be wired under their scopes. Mutation/financial operations remain fail-closed until the execution safety gates are satisfied.
