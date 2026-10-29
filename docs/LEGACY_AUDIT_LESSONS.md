# Legacy Avito audit lessons

This document records engineering lessons from earlier Avito-agent audit material. It is a knowledge input only; no legacy project code or RC build is imported into this repository.

## Safety and execution

- A successful API call and a successful database write are separate states. If a mutation may have reached Avito but local persistence failed, the operation must become `UNCERTAIN` and remain reconcilable.
- A financial reservation must not be created before all execution gates pass.
- Replays of the same action plan or approval must validate immutable identity instead of silently accepting conflicting payloads.
- Paid actions require explicit caps, idempotency and a remote-state reconciliation path.
- Unknown remote state must not be treated as failure and must not trigger an automatic retry.

## Statistics

- Missing metrics must remain unknown, not be converted to zero.
- Contacts are not qualified leads.
- Read-only POST statistics calls may be retried with a bounded policy; mutation POSTs must not be blindly retried.
- Retry-After must have a hard upper bound.
- Unexpected response shapes must fail closed rather than silently producing an empty or zeroed dataset.
- Pagination must be complete and must not repeatedly fetch the same first page for every item batch.

## Inventory synchronization

- An incomplete or empty platform response must never be interpreted as proof that listings disappeared.
- Missing-item reconciliation is allowed only after a complete successful inventory snapshot.
- A sync run must not be marked successful before reconciliation and persistence finish.

## Content and compliance

- AI-generated text cannot create property facts.
- Unknown/unsupported claims must block or require review rather than being inferred.
- Platform limits and moderation rules need an explicit evidence level and freshness boundary.
- Static source-string checks are not sufficient proof of behavior; critical paths need executable tests.

## Operator workflow

- Approval without an executable plan is a dead-end state.
- Work queues need explicit state transitions and must not let stale actions block new valid recommendations.
- Reports must distinguish observed data, derived metrics, hypotheses and decisions.

These lessons reinforce the current fail-closed architecture and are not a license to invent undocumented Avito capabilities.
