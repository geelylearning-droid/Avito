# Avito OpenAPI verified contracts

Source: bundled `avito-api-main/references/avito-api-openapi.json` supplied to this project. Snapshot metadata in the Avito API skill says the source snapshot was fetched 2026-10-03; a later refresh attempt on 2026-10-18 returned 429.

This file is a compact, reviewable extraction. It does not replace the upstream OpenAPI.

## Read operations

| Operation ID | Method | Path | OAuth scope |
|---|---|---|---|
| getUserInfoSelf | GET | /core/v1/accounts/self | schema supports configured auth modes |
| getItemsInfo | GET | /core/v1/items | items:info |
| itemAnalytics | POST | /stats/v2/accounts/{user_id}/items | stats:read |
| accountSpendings | POST | /stats/v2/accounts/{user_id}/spendings | stats:read |
| getBids | GET | /cpxpromo/1/getBids/{itemId} | cpxpromo:read |
| getPromotionsByItemIds | POST | /cpxpromo/1/getPromotionsByItemIds | cpxpromo:read |
| getCurrentUpload | GET | /autoload/v4/uploads/current | see Autoload auth/reference |

Read-only POST is not a mutation and needs a separate bounded retry classification.

## Stats v2

### itemAnalytics request
Required: `dateFrom`, `dateTo`, `metrics`, `grouping`, `limit`, `offset`.

`limit` maximum is 1000. Filter in this snapshot exposes `categoryIDs` and `employeeIDs`.

Response metrics are represented in groupings as metric entries; application parsers must not silently coerce an unknown shape to zero.

### accountSpendings request
Required: `dateFrom`, `dateTo`, `spendingTypes`, `grouping`.

Filter exposes `categoryIDs`, `itemIDs`, `locationIDs`. The presence of `itemIDs` as a filter does not by itself prove that response rows are attributable per item.

## CPX promotion

### getPromotionsByItemIds
Request schema in this OpenAPI snapshot uses **`itemIDs`** (capital IDs), array of 1..200 integer item identifiers.

This supersedes earlier secondary/audit notes that mentioned `itemIds` and 1..100. Code must follow the imported official snapshot unless a newer official schema is verified.

### saveManualBid
`POST /cpxpromo/1/setManual`, scope `cpxpromo:edit`.

Required body:
- `itemID`
- `bidPenny`
- `actionTypeID`

Optional `limitPenny`. The schema describes monetary values in kopecks.

### saveAutoBid
`POST /cpxpromo/1/setAuto`, scope `cpxpromo:edit`.

Required body:
- `itemID`
- `budgetPenny`
- `budgetType`
- `actionTypeID`

Snapshot describes `budgetType` examples: `1d`, `7d`, `30d`.

### removePromotion
`POST /cpxpromo/1/remove`, scope `cpxpromo:edit`. Required body: `itemID`.

All CPX mutation operations remain disabled in application code until approval, budget caps, preflight, idempotency/uncertain-result handling and reconciliation are wired.

## Price mutation

`POST /core/v1/items/{item_id}/update_price` (`updatePrice`). Required request body: integer `price`.

Registry knowledge does not authorize execution. This mutation remains disabled.

## Autoload

The snapshot includes `POST /autoload/v1/upload` and v4 upload-status reads including:
- `GET /autoload/v4/uploads`
- `GET /autoload/v4/uploads/current`
- `GET /autoload/v4/uploads/current/items`
- `GET /autoload/v4/uploads/last_successful`
- `GET /autoload/v4/uploads/last_successful/items`

Older v2/v3 report methods are marked deprecated in the bundled references. Mutation enablement requires confirming the applicable Autoload authentication/account workflow.

## Other verified families present in snapshot

The OpenAPI also contains Messenger, Promotion services, Autostrategy, account hierarchy, tariff and realty operations. They should be imported into the executable registry only when the product has a concrete use case and safety policy for them.

## Precedence

For exact field spelling, limits and request schemas:
1. current verified official source;
2. bundled official OpenAPI snapshot;
3. bundled reference sections;
4. audit reports/secondary notes.

Conflicts are recorded rather than silently reconciled.
