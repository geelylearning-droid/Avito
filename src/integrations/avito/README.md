# Avito Integration Policy

## Allowed dependency direction

```text
domain/application
      ↓
AvitoPort (our interface)
      ↓
integrations/avito adapter
      ↓
official/allowed Avito interface
```

Domain modules must not parse raw Avito JSON.

## Adapter requirements

Every adapter operation must:
- reference an operation-registry capability;
- validate response shape;
- preserve unknown values;
- apply bounded timeouts;
- respect rate limits;
- redact credentials/PII from logs;
- expose a typed domain result;
- classify errors as retryable/non-retryable/uncertain.

## Retry policy

Reads may use bounded retries for transient errors while respecting `Retry-After`.

Mutations must not be blindly retried after an uncertain network/server outcome. First reconcile platform state. A token refresh after an authentication failure is not permission to repeat arbitrary uncertain mutations without knowing whether the first request reached the platform.

## Financial mutations

Paid actions additionally require:
- current allowed range/product eligibility;
- exact monetary commitment;
- per-action limit;
- daily/account/portfolio limit;
- authenticated approval unless explicitly permitted by an L3 policy;
- concurrency-safe budget reservation;
- execution journal;
- post-action reconciliation.

## Capability downgrade

If a current contract disappears, access is denied, response shape changes, or documentation cannot support an operation, downgrade the capability and fail closed. Do not silently fall back to scraping or browser automation designed to evade platform controls.
