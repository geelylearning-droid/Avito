# ADR: Strategy lock and development change control

- **Date:** 2026-12-17
- **Status:** Accepted
- **Scope:** Avito Content Studio repository and all active delivery tracks
- **Decision owner:** Product owner

## Context

The project repeatedly cycled through repository research, implementation, retrospective reconsideration, architecture changes and renewed research. This caused duplicated discovery, scope drift, repeated implementation and delayed employee-facing outcomes. The issue is not solved by another broad technical audit; the development process needs a binding control mechanism.

## Decision

1. The approved roadmap and current execution sequence are controlled baselines. They are not reopened merely because a new idea or alternative appears.
2. Existing research, reuse audits and ADRs are authoritative for their recorded scope. Repeating broad discovery requires a named new question and a documented trigger.
3. Each task begins with a bounded business outcome, scope, exclusions, chosen approach, dependencies and acceptance/exit criteria.
4. After the decision gate, implementation follows the selected approach. Optional improvements become backlog items rather than reasons to restart.
5. A strategy change requires concrete evidence: critical defect/risk, owner-approved requirement change, failed acceptance, disproved technical assumption, or a verified alternative that materially reduces cost/risk for the same requirements.
6. A change proposal must compare staying versus switching, identify completed work at risk, describe regression/security implications, migration/rollback, and schedule impact. Material changes require owner approval.
7. Preserve completed work unless evidence shows it is unusable or unsafe. Close tasks when written criteria pass; optional polish is separate work.
8. CI verification, employee acceptance and release are distinct states. Report each only with its own evidence.
9. Do not add a second generator, queue, canonical data store or parallel subsystem without an explicit architecture decision.
10. No direct `main` changes, PR merges, Avito/CRM connections, live publication or listing mutations are authorized by this ADR.

## Operating procedure

**Plan → Decide → Implement → Verify → Close.**

Before work, read the execution plan, roadmap, relevant ADRs, reuse audits, feature contract and current PR/CI state. During work, stay in scope and use existing evidence. When a change trigger occurs, pause only the affected work and prepare a concise proposal. At closure, record exact SHA, CI evidence, acceptance, limitations and next approved task.

## Research closure

A reuse audit closes the research gate for its defined scope. Reopen it only for material scope change, a new technical unknown, changed upstream license/maintenance/security, failed acceptance, or a credible new candidate with material evidence not previously assessed. A BUILD decision means proceed for that scope; it is not an invitation to search indefinitely.

## Consequences

- Fewer repeated searches and architecture resets.
- Faster delivery of end-to-end employee capabilities.
- Better traceability of why decisions were made.
- New ideas remain welcome, but cannot silently displace committed work.
- The owner retains control over material strategy changes and all release/live-operation approvals.

## Current application

The active next delivery remains the 100-object synthetic Publication Studio vertical slice using the extracted shared reviewed-draft service and existing batch ledger. The service extraction PR #224 passed exact-SHA CI on `909b0eae5bea7ed3da272e98f884d4000c64847f` (run #50054117943) and remains Draft/unmerged. The docs PR #202's previous head `82f4dd3aba24cfa4ef00cf85436565028595e988` passed CI run #50054393540; the governance additions in this ADR and related docs require fresh automatic CI on the resulting head.


## Mandatory best-system selection and sunk-cost rule (owner-approved clarification)

The strategy lock must never become protectionism for our own implementation. It freezes decisions against speculative churn, not against strong new evidence.

- Compare credible alternatives with the in-house implementation at the same capability boundary.
- When a candidate is demonstrably superior against the acceptance contract and passes license, security, privacy, platform-policy and operational gates, default to **ADOPT / INTEGRATE / MIGRATE**.
- Historical development effort is a sunk cost and is not a reason to retain an inferior system. Evaluate only forward migration, integration, operational, training, regression and security costs.
- If the candidate covers only a component (for example, Avito MCP as an API adapter), replace/adopt that component without pretending it replaces unrelated product domains.
- Pause expansion of the overlapping in-house component while a credible superior candidate is evaluated. Use a staged migration with parity tests and rollback for material cutovers.
- Record evidence, parity/gap matrix, total forward cost, migration plan and approval gates. Do not cut over or destroy data without separate owner authorization.

This superiority rule is a valid trigger to reopen a previously closed reuse/architecture decision. It does not permit endless research: compare against explicit acceptance criteria, decide, record and proceed.
