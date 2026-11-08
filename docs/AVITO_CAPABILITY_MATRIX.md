# Avito Capability Matrix

**Status date:** 2026-10-29  
**Purpose:** define what the AI-авитолог may design around without inventing platform capabilities.

## Evidence labels

- **CONFIRMED_SNAPSHOT** — present in the bundled official Avito OpenAPI/reference snapshot and/or independently checked against that snapshot in prior audits.
- **CONFIRMED_REFERENCE** — supported by the supplied Avito integration/reference material, but live account acceptance still needs testing.
- **NEEDS_LIVE_VERIFICATION** — contract/reference exists or is plausible, but account/product access, current schema, limits or behavior must be verified.
- **HUMAN_OR_EXTERNAL** — not an Avito API fact; requires CRM/operator/account manager or another system.
- **NOT_ALLOWED_DESIGN** — must not be implemented as an evasion mechanism.

A snapshot is not proof that an endpoint is enabled for our specific account today.

## Capability table

| Product need | Status | Evidence / constraint | Initial autonomy |
|---|---|---|---|
| OAuth / service authentication | CONFIRMED_SNAPSHOT | API reference includes authorization; credentials must remain secret | L0 infrastructure |
| Read own account identity | CONFIRMED_SNAPSHOT | Prior audit verified the account/self path among used official paths | L0 |
| Read/list Avito items | CONFIRMED_SNAPSHOT | Used and checked against bundled official schema | L0 |
| Read item/platform status | CONFIRMED_REFERENCE | Listing read path exists; exact status mapping must be normalized, not copied into domain blindly | L0 |
| Read item statistics | CONFIRMED_SNAPSHOT | Stats v2 exists; official-shaped response is `result.groupings[].metrics[{slug,value}]` | L0 |
| Group statistics by item | CONFIRMED_SNAPSHOT | Prior audit identified `grouping: item` as required for per-item metrics | L0 |
| Visitor-level A/B delivery of different listing variants | NEEDS_LIVE_VERIFICATION | Current reference snapshot does not establish a supported delivery/assignment contract or authoritative per-visitor variant exposure records; internal experiment assignments are not proof of Avito delivery | Disabled for causal claims until verified |
| Read impressions/views/contacts | CONFIRMED_SNAPSHOT | Present in Stats v2 metrics used in official-shaped audit fixtures | L0 |
| Read per-item spend via Stats metrics | CONFIRMED_SNAPSHOT | `allSpending`, `promoSpending`, `presenceSpending` identified in schema; units/account behavior still need live verification | L0 |
| Read own-listing promotion spend separately from total spend | CONFIRMED_SNAPSHOT | Stats v2 exposes `promoSpending`; Content Studio stores it separately for empirical rank/spend calibration. This does not reveal competitor spend or a guaranteed bid for a rank | L0 |
| Estimate historical spend associated with observed search rank | NEEDS_LIVE_VERIFICATION | Content Studio records own-listing rank snapshots and matches them to exact spend windows; requires consistent query/location/measurement conditions and enough independent listings | Observational only |
| Read competitor promotion bids/spend or exact price to outrank them | HUMAN_OR_EXTERNAL | No verified competitor-level bid/spend contract in the current Avito snapshot; never infer competitor spend from rank | Not available |
| Qualified leads | HUMAN_OR_EXTERNAL | Avito contacts are not qualified leads; qualification must come from CRM/company funnel | L0 ingestion |
| Deals/revenue/margin | HUMAN_OR_EXTERNAL | CRM/accounting source required | L0 ingestion |
| Read spendings time series | CONFIRMED_SNAPSHOT | `stats/v2/.../spendings` exists, but audit found it is date-grouped rather than a per-item replacement | L0, only if needed |
| Stats rate limits | NEEDS_LIVE_VERIFICATION | Bundled schema/audit reported one request/minute for relevant stats operation; design conservatively and verify current limit | L0 |
| Edit listing fields | CONFIRMED_REFERENCE | Existing integration materials include listing mutations; exact permitted fields/endpoint must be looked up before implementation | L2 |
| Change price | CONFIRMED_REFERENCE | A price mutation was among previously checked integration paths; account/category behavior still requires contract + live test | L2 |
| Autoload feed / lifecycle | CONFIRMED_REFERENCE | Autoload is a documented product area in supplied snapshot | L2 |
| Legacy Autoload methods | NEEDS_LIVE_VERIFICATION | Supplied docs contained migration/deprecation schedule; current replacement must be reverified before coding | L2 |
| Read current VAS service prices for own item | CONFIRMED_REFERENCE | `POST /core/v1/accounts/{userId}/vas/prices` accepts own item IDs and returns service slugs/prices; API access and real-estate eligibility still require live probe | L0 read-only |
| Read current CPX bid/budget data for own item | NEEDS_LIVE_VERIFICATION | Read contract/parser and Content Studio probe exist; actual availability for real-estate items/account remains untested | L0 read-only |
| Buy VAS services | NEEDS_LIVE_VERIFICATION | Purchase endpoints are separate financial mutations; VAS quote lookup does not buy anything | Disabled |
| Promotion information | CONFIRMED_REFERENCE | Promotion product paths are present in supplied materials | L0 |
| Read CPX bid options/forecasts for own item | NEEDS_LIVE_VERIFICATION | Exact read contract `GET /cpxpromo/1/getBids/{itemId}` and parser exist; availability for real-estate items and this account is not proven | Read-only probe only after account/category verification |
| CPX bid changes | NEEDS_LIVE_VERIFICATION | Mutation contracts exist in the bundled snapshot; real-estate eligibility, current account access and financial safety gates are unverified | Disabled until approval + caps + reconciliation |
| Start/change paid promotion | NEEDS_LIVE_VERIFICATION | Capability exists in reference layer, but product/account eligibility and exact current contract must be verified | L2 default |
| Autonomous paid promotion | NEEDS_LIVE_VERIFICATION | Product capability alone is insufficient; requires company policy + budget/concurrency guardrails | L3 only after proof |
| Messenger | CONFIRMED_REFERENCE | Messenger is a documented Business API section in supplied skill snapshot | L0/L2 depending operation |
| Read chats/messages | NEEDS_LIVE_VERIFICATION | Verify scopes, account availability, privacy and current endpoint before implementation | L0 |
| Send messages | NEEDS_LIVE_VERIFICATION | Mutation requires verified API, compliance, rate limits and human/autonomy policy | L2 |
| Tariff/composition data | CONFIRMED_REFERENCE | Tariff-related section exists; real-estate relevance/account availability must be verified | L0 |
| Realty reports / real-estate analytics | NEEDS_LIVE_VERIFICATION | Identified in supplied references as a potentially useful product; do not depend on it until verified | L0 |
| Auto-strategy | NEEDS_LIVE_VERIFICATION | Mentioned in prior reference analysis; exact availability and suitability require verification | L0/L2 |
| Moderation reason | NEEDS_LIVE_VERIFICATION | Use only reasons actually exposed by the platform/integration; never infer hidden moderation logic as fact | L0 |
| Fix rejected listing | CONFIRMED_REFERENCE | Agent can prepare compliant edits; execution depends on verified edit/publish capability | L1/L2 |
| Bypass moderation/block | NOT_ALLOWED_DESIGN | Explicitly prohibited by project policy | Never |
| CAPTCHA bypass | NOT_ALLOWED_DESIGN | Explicitly prohibited | Never |
| Rate-limit bypass | NOT_ALLOWED_DESIGN | Respect documented/current limits | Never |
| Device/fingerprint masking | NOT_ALLOWED_DESIGN | Not part of legitimate integration | Never |
| Duplicate rotation to evade rules | NOT_ALLOWED_DESIGN | Compliance architecture forbids it | Never |
| Automatic republish | NEEDS_LIVE_VERIFICATION | Only if explicitly supported/permitted for the listing/account; otherwise human workflow | L2 |
| Photo upload/reorder | NEEDS_LIVE_VERIFICATION | Product requirement exists; exact current Avito/Autoload mechanism must be verified | L2 |
| Web scraping avito.ru as primary integration | NOT_ALLOWED_DESIGN | Product is designed around official/allowed integrations, not anti-bot evasion | Never |

## Critical semantic findings already established from supplied sources

### Statistics

The supplied audit against the bundled official schema established that Stats v2 metrics are arrays of `{slug,value}` under groupings. A previous implementation that treated `metrics` as an object silently produced zeros. Therefore the new project must build contract tests from official-shaped fixtures before any live sync.

For per-listing analytics, the supplied audit determined that `grouping: day` is a time series and not a substitute for per-item grouping. Per-item metrics should use the contract's item grouping.

### Spend

The supplied audit found that the separate spendings response is date-grouped and should not be assumed to provide one row per listing. Per-item cost metrics such as `allSpending` were identified in Stats v2. Their units and real-account behavior must be verified before production financial decisions.

### Contacts vs qualified leads

Contacts from Avito are not qualified leads. The canonical system must never silently substitute contacts for qualified leads. CPQL/budget rules requiring qualified leads remain disabled when lead data is unknown.

## Implementation rule

Before implementing any Avito operation, create/update an entry in the operation registry with:

```yaml
operation:
  capability:
  evidence_status:
  source:
  verified_at:
  method:
  path:
  auth:
  request_schema:
  response_schema:
  rate_limit:
  mutation: false
  financial: false
  idempotency:
  account_verified: false
  notes:
```

No `path` should be guessed from memory.

## Live acceptance gates

A capability can move from reference/snapshot confidence to **ACCOUNT_VERIFIED** only after:

1. current documentation/contract is checked;
2. intended account credentials/scopes are configured outside Git;
3. a read-only or sandbox/test-account check succeeds where possible;
4. response is captured in sanitized contract fixtures;
5. rate-limit/error behavior is documented;
6. for mutations, preconditions and reconciliation are implemented;
7. for financial mutations, approval + monetary limits + concurrency safety are proven.

## Sources used for this matrix

This matrix is intentionally conservative. It is based on the user-provided Avito API/reference bundles and prior independent audits stored with the project context. It does **not** claim that the bundled snapshot proves current account entitlement on 2026-10-29. Live/current verification remains a separate gate.


## CPX and VAS verification note — 2026-11-08

The project has a typed read-only CPX bid reader, but this is not evidence that CPX supports every Avito category. The next acceptance test must use an authorized real-estate item ID and a token with `cpxpromo:read`; capture a sanitized success or explicit unsupported/forbidden response. Never substitute an automotive or other-category item as proof for real estate.

The CPX response fields `recBidPenny`, `minBidPenny`, `maxBidPenny` and forecast values must be described as the platform's returned bid/forecast data for that item/action type. They do not expose competitor spend or prove the minimum amount required to reach a particular search position.

The VAS price lookup is implemented as a read-only integration from the API reference contract. The code and fixtures are tested, but real-estate category/account availability remains NEEDS_LIVE_VERIFICATION until an authorized live item request succeeds.


### VAS price lookup

Content Studio now performs a read-only price lookup for the selected own listing using `GET /core/v1/accounts/self` followed by `POST /core/v1/accounts/{userId}/vas/prices` with `itemIds`. The returned per-listing `vas` array contains service `slug`, `price` and optional `priceOld`; available stickers are returned separately. Price quotes are saved as immutable timestamped snapshots in migrations `0044_promotion_vas_price_snapshots.sql`.

The VAS quote is a current price for a named promotion service, not a bid for search rank and not a guarantee of top-N placement. No purchase/mutation endpoint is called. A missing item in the response or 401/403/404 is reported as unavailable for that request; it does not prove global real-estate category ineligibility.


### Unified promotion evidence report — 2026-11-08

Content Studio now retains read-only CPX snapshots as well as VAS price snapshots. Each manual search-position observation is joined to:
- the latest Avito Stats record for the exact same listing and spend interval (impressions, views, contacts and promo spend);
- CRM lead events and first-response time inside that interval, when CRM events exist;
- deal count and recorded margin inside that interval, when linked financial outcomes exist;
- the latest VAS and CPX quote snapshots captured no later than the position observation.

Missing sources remain `null` / "нет данных", never zero. A VAS or CPX snapshot is time-stamped and does not prove that the quoted price was actually purchased or that a search rank was caused by it. CRM/deal values are reported only when source rows exist; their coverage and attribution must still be validated before causal or unit-economics claims.

New storage migrations: `0045_promotion_cpx_snapshots.sql`. Readiness checks require rank, VAS and CPX snapshot tables after all migrations are applied.
