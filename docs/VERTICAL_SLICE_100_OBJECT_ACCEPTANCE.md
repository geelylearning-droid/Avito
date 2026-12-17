# 100-object Publication Studio vertical slice — acceptance contract

**Date:** 2026-12-17  
**Status:** Approved next implementation target; specification only  
**Parent decision:** [Vertical-slice-first delivery ADR](adr/2026-12-17-vertical-slice-first-delivery.md)  
**Operational ledger:** [DEVELOPMENT_EXECUTION_PLAN.md](DEVELOPMENT_EXECUTION_PLAN.md)

## 1. Why the single-property slice is not being rebuilt

The existing Publication Studio candidate in PR #187 already implements the principal single-property path. Its synthetic HTTP integration test, `tests/passport-http.integration.test.ts`, exercises one property through:

1. isolated PostgreSQL and a loopback Content Studio server;
2. synthetic DOCX passport import, bound to the selected property;
3. extracted suggestions retained as unverified;
4. employee passport review with append-only reviewer audit;
5. PKP facts created as pending review, then separately confirmed by an authenticated employee;
6. three generated content variants from a local synthetic model endpoint;
7. generation audit with actor, property, passport, input hash and generated version IDs;
8. photo upload, protected gallery read, reorder, cover selection and deletion;
9. content edit and primary-version selection;
10. property-scope and negative authorization checks.

PR #187's exact candidate SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f` has recorded exact-SHA CI evidence in run #49910161321. This is a server/API integration journey, not browser-level employee acceptance.

**Status distinction:** single-property backend workflow = IMPLEMENTED / CI VERIFIED for the tested path; visual browser usability and employee acceptance = OPEN. Do not duplicate the existing generator, passport importer, PKP review or photo pipeline to re-create this slice.

## 2. Next product milestone

Extend the existing property workflow to a **100-object synthetic batch**, preserving the same facts-first and employee-review rules.

The goal is not merely to process 100 CSV rows. The goal is to demonstrate that a managed batch can produce a traceable, reviewable preparation result for each object by reusing existing Publication Studio capabilities.

## 3. Scope

### In scope
- Use clearly labelled synthetic property records and synthetic DOCX/PDF passports.
- Import the batch through the existing Bulk Publication intake.
- Apply the saved immutable mapping snapshot and preserve original source payloads.
- Associate each synthetic source ID with exactly one fixture property and its passport; association must be deterministic and explicit.
- Reuse existing passport review, PKP fact review, description generation and photo/readiness logic. No second generator or parallel fact model.
- Process bounded chunks and persist per-item progress.
- Produce per-object output references, statuses, diagnostics and provenance.
- Support interruption and safe resume without duplicate content versions or duplicate audit effects.
- Keep unverified, conflicting or missing facts in NEEDS_REVIEW / BLOCKED; never infer READY from successful parsing or mapping.
- Provide a batch summary and a per-object review path.

### Out of scope
- Connecting Avito, CRM or an agency production inventory.
- Publishing, editing or promoting real listings.
- Live Autoload submission or XML generation before the official schema is verified.
- Treating synthetic fixtures as agency inventory, market evidence or business results.
- Building a second queue, generator, passport parser or photo analyzer.
- Auto-approving imported facts or auto-promoting rows to READY.

## 4. Acceptance criteria

A disposable isolated PostgreSQL test environment and local synthetic model endpoint must demonstrate:

1. Exactly 100 synthetic source records are imported under one managed batch.
2. Every row retains its original source payload, stable source ID, file hash, mapping snapshot hash and field-level provenance.
3. Each source ID resolves to exactly one fixture property and one intended passport; missing, duplicate or ambiguous associations are blocked with row-level diagnostics.
4. Passport suggestions are not trusted automatically. Passport review and PKP fact confirmation remain distinct, attributable actions in the test fixture.
5. The existing generator is invoked for each eligible object using only confirmed facts; the local synthetic endpoint records exactly the expected request count.
6. Each eligible object receives the expected editable variants and a generation-audit record tied to its property, passport and actor.
7. One deliberately invalid passport, one duplicate source ID and one mapping error remain isolated as NEEDS_REVIEW or BLOCKED; they do not stop unrelated rows.
8. Interrupt the worker after a known chunk boundary, restart it, and verify that completed rows are not regenerated and audit/version counts do not duplicate.
9. Batch and item status counts reconcile exactly to 100; every row has a terminal or explicitly reviewable status and an actionable diagnostic where needed.
10. No row is marked READY solely because import, mapping or generation succeeded. Readiness is evaluated using the existing property-specific gates.
11. No external network service is called; no Avito/CRM account or live listing is accessed or mutated.

## 5. Implementation sequence

1. **Contract and reuse review — complete:** batch, mapping, passport, PKP and generation contracts were inspected. Findings and build/reuse decision are in `100_OBJECT_ORCHESTRATION_REUSE_AUDIT_2026-12-17.md`.
2. **Reusable generation service:** extract the existing `/api/draft` application logic into one service used by both the HTTP route and future batch worker; preserve authentication/CSRF/property grants at the HTTP boundary and preserve all fact-verification gates in the service.
3. **Parity acceptance:** prove the existing single-property HTTP contract is unchanged: passport review, separate PKP confirmation, three variants, generation audit, photo workflow, edit/selection and preparation checklist.
4. **Synthetic association boundary:** use a deterministic test-only source-ID resolver for pre-seeded fixture properties/passports. Production inventory reconciliation remains BLOCKED until an authoritative agency source is selected.
5. **Preparation worker:** add bounded, resumable per-item orchestration that calls the shared service and persists item-level outcomes/idempotency. Do not create a second job ledger.
6. **Acceptance:** run the 100-object synthetic test with deliberate row failures and an interruption/restart.
7. **Employee surface:** expose batch progress and per-object review only where it materially improves the current employee workflow. Browser-level usability remains a separate acceptance gate when hardware is available.

## 6. Stop/go gates

- Stop if the implementation requires guessing an agency identity, ownership, availability or property fact.
- Stop if it requires a new generator, second queue or arbitrary user-supplied code.
- Stop if a source ID maps to multiple properties/passports or if provenance cannot be preserved.
- Do not begin official XML serialization until the current official Avito real-estate category contract and media rules are verified.
- Do not merge any PR or change `main` without separate explicit owner authorization.

## 7. Evidence record

- PR #187 single-property candidate: [#187](https://github.com/geelylearning-droid/Avito/pull/187), exact SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f`, CI run #49910161321.
- PR #223 B2e mapping progress/preview: [#223](https://github.com/geelylearning-droid/Avito/pull/223), exact SHA `0c9d1221ffc07d7f2bb46e9fa19093db12560382`, CI run #50050267027; both required jobs succeeded.
- PR #202 documentation ledger: [#202](https://github.com/geelylearning-droid/Avito/pull/202), exact SHA `507d75a715d495d92a3b3564bafa23a0f6dbf2d8`, CI run #50052162731; all required jobs succeeded. PR remains Draft/open and unmerged.
