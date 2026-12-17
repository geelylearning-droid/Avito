# 100-object Publication Studio orchestration — reuse audit

**Date:** 2026-12-17  
**Capability:** reuse the existing single-property review/generation flow across a bounded 100-object synthetic batch  
**Decision:** REUSE INTERNAL COMPONENTS + BUILD A NARROW APPLICATION ORCHESTRATOR; no new runtime dependency

## 1. Required capability

For each imported batch row, the system must resolve one stable source ID to one existing property and one reviewed passport, verify PKP facts, generate the same three content variants as the single-object flow, persist an attributable audit, and record a resumable per-item outcome. Retries must not duplicate content versions or generation audit events. Unresolved identity, missing passports, conflicting facts and invalid mappings must remain review/block states.

## 2. Existing internal components inspected

| Component | Existing capability | Gap for 100-object slice |
|---|---|---|
| `src/application/bulk-publication/csv-import.ts` / `xlsx-import.ts` | Bounded CSV/XLSX parsing, stable source ID, row diagnostics | No identity resolution to an existing property |
| `src/application/bulk-publication/passport-archive-import.ts` | Safe manifest-driven ZIP inspection; exactly one PDF/DOCX per source ID; streaming text extraction; per-document SHA and extraction status | Pure extraction result only; does not persist `passport_documents`, media bytes or a property association |
| `src/application/bulk-publication/field-mapping.ts` | Allowlisted canonical mapping and field provenance | Mapping is not fact approval or property identity |
| `src/infrastructure/db/postgres-bulk-publication-batch-store.ts` | Durable owner-scoped batch/items/events, bounded processing, leases and row progress | No preparation/generation stage |
| `src/infrastructure/db/postgres-bulk-publication-mapping-application-store.ts` | Immutable mapping snapshot application, canonical payload and per-field provenance, resumable cursor | Does not associate passport/property or generate content |
| `src/application/content/passport-import.ts` | Existing DOCX/text-PDF extraction and field suggestions | Reuse as-is; scanned PDF OCR is not supported |
| `src/application/content/passport-review.ts` and `passport-knowledge-import.ts` | Property-bound human passport review and separate PKP fact import/review with audit | Requires an existing property ID and authenticated reviewer |
| `src/application/content/fact-verification.ts` | Fail-closed verification of claims against confirmed PKP facts | Must remain mandatory for every batch item |
| `src/application/content/content-pipeline.ts` | Existing three-angle content generation | The surrounding orchestration is currently embedded in the HTTP `/api/draft` handler |
| `src/infrastructure/db/postgres-content-studio-store.ts` | Persists versions and append-only generation audit | Batch retry idempotency needs an explicit contract before worker reuse |
| `src/integrations/openai/openai-copywriter-model.ts` | Existing model adapter, supports local synthetic endpoint in tests | Reuse; no second model adapter |

## 3. Identity and passport constraints

- The batch row and ZIP manifest already share a stable `source_id`; the manifest rejects duplicate IDs.
- The current `passport_documents.property_id` contract requires a real existing property and a foreign-key relationship. A passport cannot safely be attached to a guessed or newly inferred property.
- Address, complex name, price or fuzzy similarity must never be used as an automatic identity key.
- Production association is **BLOCKED** until an authoritative agency inventory source and stable external-ID mapping are selected/configured.
- The 100-object engineering acceptance may use only a deterministic test fixture resolver mapping synthetic source IDs to pre-seeded synthetic property IDs/passport records. This resolver must be test-only and must not become a production fallback.

## 4. Open-source discovery and comparison

The existing bulk reuse audits already inspected:
- `pujansrt/data-genie` (MIT): broad ETL framework, adds a second orchestration layer and permissive transformations; PATTERN ONLY / DEFER.
- `snatalenko/morphos` (Apache-2.0): declarative mapper uses expression execution; PATTERN ONLY.
- `k61b/elekcsv` (Apache-2.0): mapping/fuzzy suggestions but no durable property/passport identity or generation workflow; PATTERN ONLY.
- `microsoft/datashaper` (MIT): broad workflow framework and UI/dependency footprint; REJECT as runtime.
- `timgit/pg-boss` (MIT): capable PostgreSQL queue, but duplicates the existing durable batch ledger; DEFER.
- `graphile/worker` (MIT): Node engine floor exceeds the repository's declared minimum; DEFER.
- `manticorp/csv-mapper` (MIT): useful mapping UX only; not suitable as authoritative processing runtime.

Additional GitHub repository/code searches on 2026-12-17 for bulk property-listing enrichment, property passport processing and real-estate feed orchestration returned no credible end-to-end candidate. Search results were mostly unrelated lexical matches; no candidate was treated as evidence based on README claims.

## 5. Build/reuse decision

**REUSE** the existing parsers, batch ledger, mapping engine, passport extraction/review, PKP verification, content pipeline, model adapter and content store.

**BUILD** only:
1. a reusable application-level reviewed-draft service extracted from the HTTP route, preserving its current behavior and validation gates;
2. a narrow preparation orchestrator that calls that service for resolved fixture properties and persists item-level outcomes using the existing batch lifecycle;
3. explicit retry/idempotency protection so a resumed batch cannot create duplicate versions/audit records.

Do not:
- add a second queue or job ledger;
- create a second content generator or fact model;
- trust mapped values or extracted passport fields without review;
- create/update real property/listing records from import rows;
- add a production identity adapter before the agency inventory source is selected;
- add a new runtime dependency.

## 6. Implementation order and gates

1. Extract the existing `/api/draft` application logic into a reusable service. Keep HTTP authentication, CSRF, role and property-grant checks in the route. The route and future worker must call the same service.
2. Add parity tests proving the HTTP contract, fact-verification blockers, three variants, version persistence, generation audit and preparation checklist remain unchanged.
3. Define an idempotency key over the batch item, resolved property/passport, reviewed fact snapshot and generation input hash. A repeated worker attempt must return the prior result, not create another set of versions.
4. Implement a test-only source-ID resolver for the 100 synthetic fixture properties. Production resolver stays NOT_CONFIGURED until the owner selects an authoritative source.
5. Add bounded, resumable orchestration and the 100-row synthetic acceptance with deliberate failures and interruption/restart.
6. Re-run the open-source audit if the scope expands to a real inventory connector, continuous scheduler, XML builder or new document-storage pipeline.

## 7. Evidence and limits

- Single-property HTTP journey: `tests/passport-http.integration.test.ts` on PR #187 candidate; exact SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f`, CI run #49910161321.
- Bulk mapping progress/preview: PR #223 exact SHA `0c9d1221ffc07d7f2bb46e9fa19093db12560382`, CI run #50050267027 passed both required jobs.
- This audit authorizes no Avito/CRM connection, live listing mutation, publication, feed submission or production inventory inference.

## 8. Implementation outcome — 2026-12-17

The reuse decision above has been implemented in a staged candidate:

- PR #224 extracts the existing single-property reviewed-draft orchestration into `generateReviewedDraft`; its exact-SHA CI passed on `909b0eae5bea7ed3da272e98f884d4000c64847f` (run #50054117943).
- PR [#225](https://github.com/geelylearning-droid/Avito/pull/225) adds a bounded preparation stage on the existing batch ledger and calls the shared service. Latest candidate SHA `e98524c5166a8b72c25dda17364f866d39010a88`; CI is NOT VERIFIED. Run #50059348225 found a literal backslash-n delimiter in the new synthetic CSV fixture; corrected in commit `77fb70f58656067fbc810353d5c207b73a5c343f`. Subsequent automatic runs #50060038039 and #50060243128 show failed jobs without steps or downloadable logs. No exact-SHA CI pass is claimed.
- The preparation store uses the existing batch/item/event tables, database-clock leases, bounded claims, per-item results and stale-worker fencing. No new queue or runtime dependency.
- Generation persistence adds a stable batch-item idempotency key and a stored response snapshot to the existing append-only audit. Deterministic version IDs and transaction-scoped persistence prevent duplicate stored versions/audit events after a retry.
- Tests cover 100 synthetic rows through the processor using a deterministic fixture resolver (96 generated for review, 4 blocked) and separately cover real PostgreSQL batch preparation state (98 generated-for-review, 1 blocked, 1 failed, 25-row chunks, lease recovery and stale-worker rejection).

**Not yet proven:** the two test paths are not yet one combined end-to-end PostgreSQL test using the real Content Studio store and shared generator. Employee UI and per-object review surface are not implemented. Production identity/passport association remains blocked pending an authoritative agency inventory contract. No production resolver, Avito/CRM connection or publication action has been added.

The original REUSE + BUILD NARROW ORCHESTRATOR decision remains valid. No broader repository search is warranted; reopen only if a concrete new capability boundary or materially superior candidate appears.
