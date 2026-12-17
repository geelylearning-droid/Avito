# ADR: Vertical-slice-first product delivery

- **Date:** 2026-12-17
- **Status:** Accepted by owner
- **Scope:** Immediate delivery order for Avito Content Studio / Publication Studio
- **Supersedes:** Any earlier implication that B2 infrastructure sub-stages should continue automatically after B2e

## Context

The project has accumulated substantial, tested infrastructure across property passports, content preparation, Listing Intelligence and Bulk Publication. B1/B2 provide import, durable batch state, mapping, provenance, progress and 9,000-row subsystem-level recovery evidence. However, CI and subsystem tests do not establish that an employee can complete the business workflow end to end.

Continuing to add technical sub-stages without proving a complete employee outcome risks optimizing the infrastructure rather than delivering the product.

## Decision

Adopt vertical-slice-first delivery. Preserve the existing architecture and completed work, but change the immediate execution order:

1. Freeze B2 infrastructure expansion after B2e. No B2f/B2g or additional queue/orchestration layer without a demonstrated blocker.
2. Reconcile PR dependencies and update the progress ledger. Keep PRs Draft/unmerged until their acceptance gates and separate owner approval.
3. Complete one single-property Publication Studio workflow: passport/source facts → human review/provenance → grounded title/description → readiness → employee-visible output.
4. Extend that same workflow to a 100-object synthetic batch with per-item results, diagnostics and safe retry/resume.
5. Add reviewed passport association and authoritative inventory reconciliation only when an agency inventory source and stable identity contract are available. No unsupported READY state.
6. Continue official Avito XML/schema discovery as a bounded parallel activity. B3 remains blocked until current official residential-real-estate schema and media rules are verified.
7. After schema verification, implement offline XML generation, validation and export. Live Autoload, Avito/CRM connections and remote mutations require separate explicit authorization.
8. After employee acceptance of the complete workflow, validate the 100-object batch, then run the 9,000-object scale/recovery gate against the completed workflow.
9. Defer expansion of Listing Intelligence, Photo Intelligence, Competitive Intelligence and Experiment & Learning until the Publication Studio slice is accepted or the owner explicitly reprioritizes.

## Acceptance and evidence

- A technical PR or passing CI is not a product acceptance.
- CI VERIFIED, employee ACCEPTED, live integration VERIFIED and business impact MEASURED are separate statuses.
- Every task must state the employee outcome, acceptance criteria, dependencies and out-of-scope actions before implementation.
- When the user lacks hardware/access for a walkthrough, record acceptance as OPEN and continue only bounded work that does not depend on that walkthrough.
- Reuse audit, provenance, fail-closed, privacy, security, no-scraping and no-live-mutation constraints remain in force.

## Consequences

- The next implementation target is the single-property vertical slice, not another bulk infrastructure substage.
- Existing B1/B2 code and test evidence are retained; they are not discarded or overstated.
- Official schema uncertainty does not block unrelated offline content preparation, but it does block Avito-specific XML generation.
- The 9,000-row target remains an internal acceptance target, not a claimed Avito limit or proof of end-to-end publication capability.

## Immediate next action

The single-property backend workflow is already implemented in PR #187 and covered by the synthetic HTTP journey in `tests/passport-http.integration.test.ts`; exact-SHA CI is recorded in the execution ledger. Browser-level employee acceptance remains OPEN. Do not rebuild this path. The next implementation target is the 100-object synthetic Publication Studio vertical slice defined in `docs/VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md`, reusing the existing batch ledger, passport review, PKP and content generator.
