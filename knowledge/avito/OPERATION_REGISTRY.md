# Avito Operation Registry

This file is the working registry for operations the product actually intends to call.

Do not add guessed paths. Populate exact method/path/schema from the verified source immediately before implementing an adapter.

## Account identity

```yaml
capability: account_identity
evidence_status: CONFIRMED_SNAPSHOT
method: GET
path: /core/v1/accounts/self
mutation: false
financial: false
account_verified: false
notes: Used as an early read-only connectivity/scope check.
```

## Item inventory

```yaml
capability: list_items
evidence_status: CONFIRMED_SNAPSHOT
method: TBD_FROM_CURRENT_SCHEMA
path: TBD_FROM_CURRENT_SCHEMA
mutation: false
financial: false
account_verified: false
notes: Exact current operation must be copied from the current verified schema, not reconstructed from older code.
```

## Stats v2

```yaml
capability: item_statistics
evidence_status: CONFIRMED_SNAPSHOT
method: POST
path: TBD_FROM_CURRENT_SCHEMA
mutation: false
financial: false
account_verified: false
known_response_shape: result.groupings[].metrics[{slug,value}]
required_grouping_for_item_metrics: item
rate_limit: VERIFY_CURRENT; supplied audit reported one request/minute for relevant stats operation
notes: Contract-test official-shaped fixtures. Unknown metrics/shape must fail visibly.
```

## Qualified leads

```yaml
capability: qualified_leads
evidence_status: HUMAN_OR_EXTERNAL
provider: CRM/company funnel
mutation: false
financial: false
notes: Never substitute Avito contacts for qualified leads.
```

## Paid promotion

```yaml
capability: paid_promotion
evidence_status: NEEDS_LIVE_VERIFICATION
method: TBD_FROM_CURRENT_SCHEMA
path: TBD_FROM_CURRENT_SCHEMA
mutation: true
financial: true
account_verified: false
default_autonomy: L2
notes: Requires live eligibility/preflight, approval, monetary limits, concurrency-safe reservation and reconciliation.
```

## Messenger send

```yaml
capability: send_message
evidence_status: NEEDS_LIVE_VERIFICATION
method: TBD_FROM_CURRENT_SCHEMA
path: TBD_FROM_CURRENT_SCHEMA
mutation: true
financial: false
account_verified: false
default_autonomy: L2
notes: Verify scope, rate limits, privacy/compliance and exact current contract.
```
