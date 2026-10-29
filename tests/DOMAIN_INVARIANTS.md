# Domain Invariants

These invariants are intended to become executable tests.

1. Missing metric values remain `undefined/null`; ingestion must not coerce them to zero.
2. CPQL cannot be calculated without known qualified leads and known spend.
3. CPL/CPQL with zero denominator is undefined, not infinity and not zero.
4. AI-generated property claims cannot be marked verified without non-AI evidence.
5. A Decision cannot call an external mutation directly.
6. An ActionPlan requiring approval cannot execute without a valid authenticated Approval.
7. An expired ActionPlan cannot execute.
8. An `UNCERTAIN` execution cannot be automatically retried without reconciliation.
9. Paid actions must pass per-action, daily/account and portfolio budget limits.
10. L3 actions must be explicitly allowed by a versioned autonomy policy.
11. Compliance BLOCKED prevents publication/mutation.
12. External Avito IDs are never the sole internal entity identity.
13. Historical content/media versions are immutable.
14. Experiment outcome cannot be labeled causal solely from before/after movement.
15. Stale compliance rules are surfaced and can require human review.
16. Platform response shapes are translated inside the Avito integration boundary.
17. Money used for limits/execution is integer kopecks.
18. Stored timestamps are timezone-aware.
19. Raw secrets must never be persisted in domain/audit payloads.
20. Person correlation identifiers should be pseudonymized before analytical storage.
