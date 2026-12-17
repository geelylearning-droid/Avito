# 100-object Publication Studio vertical slice — acceptance contract

**Date:** 2026-12-17  
**Status:** BACKEND ORCHESTRATION SUB-SLICE IMPLEMENTED; exact-SHA CI pending on PR #225. Full 100-object vertical slice remains OPEN.  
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


## 8. Implementation evidence update — 2026-12-17

PR [#225](https://github.com/geelylearning-droid/Avito/pull/225) adds the first bounded preparation-orchestration sub-slice on top of PR #224's shared reviewed-draft service. Current latest candidate SHA: `3a76cb1cc0b4e5955b38e1d22934bc49a9951078`. CI is NOT VERIFIED. Per owner decision, all test and CI execution is paused until 2027-01-01 because the available GitHub quota is exhausted. Do not trigger or rerun workflows before January 2027. Run #50059348225 failed the test suite because the synthetic CSV fixture used a literal backslash-n delimiter; this was corrected in commit `77fb70f58656067fbc810353d5c207b73a5c343f`. Subsequent automatic runs #50060038039 and #50060243128 report failed jobs without step details or downloadable logs, so they do not establish whether tests ran. The latest candidate includes the CSV correction and an explicit batch-completion audit event; do not mark it green until a complete exact-SHA CI run is available.

Implemented in the candidate:
- New forward migration `0071_bulk_publication_preparation.sql` adds preparation state to the existing batch/item ledger and stable idempotency/result fields to the append-only generation audit. No second queue.
- `PostgresBulkPublicationPreparationStore` queues mapped batches, claims bounded chunks, records per-item outcomes, fences stale workers and resumes expired leases using database time.
- The worker calls the exact shared `generateReviewedDraft` service from PR #224; passport review and PKP fact verification remain mandatory.
- A stable batch-item idempotency key and deterministic version IDs prevent duplicate persisted versions/audit effects on retry. The saved response snapshot is returned on a repeated attempt.
- The identity resolver is injected and deliberately has no production fallback. The test resolver is deterministic and synthetic only.
- Rows are limited to explicitly mapped apartment records in this first slice. Generated rows remain `GENERATED_NEEDS_REVIEW`; invalid mapping, passport or fact evidence remains blocked/failed. No READY promotion or publication.

Three acceptance layers are now authored (not executed during the quota pause):
1. A 100-item worker/processor test uses a synthetic model, deterministic fixture identity, fake database/content store, two bounded runs and a retry after persistence. It expects 96 generated-for-review items and 4 blocked items (invalid passport, two duplicate IDs, one mapping error); the retry must not call the model or save again.
2. A real PostgreSQL store test uses a separate 100-item synthetic batch with 25-row chunks. It simulates an abandoned lease, expiry/reclaim, rejects stale-worker completion, and verifies 98 `GENERATED_NEEDS_REVIEW`, 1 `BLOCKED`, 1 `FAILED`, 100 item events and a completed batch.
3. The existing PostgreSQL-backed passport integration journey now also creates 100 synthetic properties, reviewed passport snapshots and confirmed PKP facts, inserts a real batch/item ledger, runs the actual `PostgresBulkPublicationPreparationStore` worker with the shared `generateReviewedDraft` processor and `PostgresContentStudioStore`, verifies 4 × 25 bounded chunks, 100 generated-for-review outcomes, 300 persisted content versions and 100 idempotency audit rows, then retries all 100 items and asserts no extra model calls or audit rows. This acceptance is authored but deliberately unexecuted until January 2027.

**Important acceptance boundary:** the combined PostgreSQL + worker + shared-generator + Content Studio persistence scenario is now authored, but it has not been run because of the owner-directed quota pause. Employee UI/progress/review surface, browser walkthrough and production inventory/passport association are still open. Production identity remains NOT_CONFIGURED; no CSV value, address or fuzzy match may substitute for it.

Next:
1. Do not run tests, typecheck or CI before 2027-01-01; continue static source review only.
2. In January 2027, run the combined PostgreSQL acceptance and full CI on the exact latest PR #225 SHA; fix any reproducible defects.
3. Expose a safe employee progress and per-object review path only after the identity boundary is defined; browser acceptance remains separate.
4. Keep production identity blocked until an authoritative agency inventory contract is selected.

PR #224 and PR #225 remain Draft/open/unmerged. No `main` changes, Avito/CRM access, live listing mutations, XML generation or Autoload submission are authorized.


## 9. Owner-directed test/CI quota pause

Effective 2026-12-17, the owner has instructed that no automated tests, typecheck, GitHub Actions workflow runs or manual reruns are to be started until 2027-01-01 because the available GitHub quota is exhausted. This is a scheduling constraint, not evidence that the latest code passed or failed. Continue bounded implementation and static source review only. Mark all affected acceptance/CI gates **PENDING — QUOTA PAUSE**. In January, resume with the exact current candidate SHA and record fresh results; never transfer old CI results to a newer SHA.
