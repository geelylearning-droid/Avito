# Development execution plan and progress ledger

**Last updated:** 2026-12-17  
**Status:** Active; this document is the operational source of truth for delivery order and stage progress.  
**Repository:** `geelylearning-droid/Avito`  
**Working integration line:** `integration/content-studio-stack-2026-12`

> Progress is recorded only from repository state, exact commit SHA, CI evidence, completed acceptance, or an explicitly recorded owner decision. A PR being open, code being present, or tests existing does not mean a stage is complete.

## 1. Product outcome and delivery principles

Content Studio must deliver useful employee workflows and measurable business value, not accumulate modules, branches, tests, or documentation.

The product remains separated into:
1. **Publication Studio** — property passport, reviewed facts, grounded title/description, photo preparation, readiness for manual publication.
2. **Listing Intelligence** — read-only understanding of an individual listing's performance and data quality.
3. **Competitive Intelligence** — separate, segment-based research of comparable competitor listings.
4. **Experiment & Learning** — controlled tests on our own listings, with measured outcomes and explicit evidence gates.

### Non-negotiable constraints
- No Avito or CRM connection until separately and explicitly authorized.
- No live listing publication, editing, promotion changes, or other remote mutations.
- No scraping, CAPTCHA bypass, private endpoint use, or claims unsupported by authorized data.
- Do not duplicate Avito's native descriptive analytics; reuse official data only after authorization.
- Unknown or incomplete data stays unknown; never turn missing values into zero.
- Competitor frequency is not proof of CTR, conversion, rank, or sales impact.
- Small samples must produce "данных недостаточно", not confident conclusions.
- No direct changes to `main`; no PR merge without a separate explicit owner authorization.
- No manual workflow runs or reruns without authorization. Normal automatic CI on PR/push is allowed.
- No empty/no-op commits merely to trigger CI.
- No unsafe rebase, force-push, or branch-history rewrite.
- Do not declare visual/user acceptance complete until a real employee walkthrough has occurred.
- Synthetic fixtures are clearly labeled and cannot be reported as business evidence.


### Mandatory open-source-first reuse gate (adopted 2026-12-17)

This is a required step in the development lifecycle, not optional research. Before any substantial new implementation (especially work expected to take more than 2–3 engineering days), translate the task into capabilities and acceptance criteria, search public GitHub repositories/code across owners and ecosystems, inspect real implementation/tests/CI/maintenance, verify the actual license, compare against our existing code, and record a decision: **ADOPT / INTEGRATE / ADAPT / PATTERN ONLY / BUILD / DEFER / REJECT**.

Required evidence includes search coverage and date, candidate repository/owner/commit, license proof, relevant source and tests, maintenance/security/dependency status, requirements met/unmet, integration and migration cost, risks, and the rationale. README claims alone are not proof. If no suitable project is found, record the search and why BUILD is justified. If discovery is incomplete, mark **BLOCKED — REUSE AUDIT REQUIRED**.

Search is not limited to repositories already known to us. Maintain and expand the owner/repository watchlist in [OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md](OPEN_SOURCE_FIRST_DEVELOPMENT_POLICY.md); inspect upstreams, forks and dependencies. Re-run a focused search when scope changes or new sub-capabilities appear. Never reuse code without a compatible verified license. Do not adopt tools that rely on scraping, private endpoints, anti-bot/CAPTCHA bypass or unauthorized access.

Prefer a narrow adapter or reusable component over rewriting a whole subsystem. Keep our property/fact/provenance model, employee workflow, audit trail and business rules independent. Do not replace existing tested code merely because a candidate exists; compare correctness, coverage, security, scale, operational fit and migration cost first.

**Current application:** The source-level comparative reuse audit for Bulk Publication is complete and recorded in [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md). Preserve B1; defer pg-boss because the current batch ledger already provides durable queue/lease/recovery and a second job ledger is not justified. B2 field mapping and reviewed passport linking can proceed offline, but authoritative inventory reconciliation/readiness remains blocked until an actual source is selected/configured. B3 remains blocked on the official current Avito real-estate category contract. No Avito/CRM connection, live upload, publication or listing mutation is authorized.


## 2. Current portfolio status (2026-12-17)

### Active and verified PRs

| PR | Scope / branch | Exact head SHA and CI evidence | Status / next action |
|---|---|---|---|
| #187 | Publication Studio P0; base `main` | `46ee12e5c056a0ccca64b94169d37d2048189a6f`; CI #49910161321 passed | Draft/open, not merged. Employee walkthrough and final bounded review remain open; no merge without separate owner approval. |
| #203 | Listing Intelligence P1 + matured economics P2; base integration | `6a2cad05192509ff0a96090eb9322bd2983f40b5`; CI #49916633719 passed on exact SHA | Draft/open, not merged. P1/P2 implementation and CI verified; employee walkthrough remains open. Freeze feature expansion pending acceptance. |
| #204 | Photo Intelligence technical metadata foundation; base integration | `e667dfd9d83e65512b665028a25eadeac43a14b3`; CI #50006339573 passed on exact SHA | Draft/open, not merged. Metadata-only technical assessment integrated with upload response; no pixel-level or CTR claims. |
| #205 | Evidence-gated cover recommendation; base integration | `2b2fa555d9096752b896bd54be746b4fadfd7556`; CI #50006822619 passed on exact SHA | Draft/open, not merged. Recommendations return RECOMMEND / NO_CHANGE / INSUFFICIENT_DATA; employee acceptance and pipeline unification remain open. |
| #202 | Roadmap and execution ledger; base integration | latest docs head `78dd9c764525eb2c9749c6f33a4ea160b9b55bad`; CI for this latest docs state pending | Draft/open, not merged. Contains B0 findings, B1 progress, and B1f cursor defect/correction evidence. |
| #206 | Bulk Publication B1a offline CSV import core; base integration | `860c93672e48108e5a0bd23404873612b191331e`; CI #50009392642 passed on exact SHA | Draft/open, not merged. CSV parser, idempotent preview plan and 9,000-row chunking fixture. B1a code/CI verified; batch persistence and UI remain open. |
| #207 | Bulk Publication B1b XLSX + passport ZIP; stacked on #206 feature branch | `3903df94f6b68647d577d747a21a30756c86215f`; CI #50010859224 passed on exact SHA | Draft/open, not merged. XLSX parsing, guarded ZIP inspection and manifest-driven PDF/DOCX passport extraction; B1b code/CI verified, employee acceptance open. |
| #208 | Bulk Publication B1c persistent batch state; stacked on #207 feature branch | `e3083b7fc229381fa508fb7d95bd1e14a568d486`; CI #50013616763 passed | Draft/open, not merged. Persistent owner-scoped batch/items/events, idempotency, queue/pause, DB-clock leases, resumable chunk claims and row pagination; exact-SHA CI verified. |
| #209 | Bulk Publication B1d authenticated upload + batch monitor; stacked on #208 | `6235a1a2ab90df191585931cf0363434dc564e8d`; CI #50015590386 passed | Draft/open, not merged. CSV/XLSX upload, stable-ID-column selection, strict UTF-8/ZIP validation, persisted idempotent batch creation, owner-scoped batch list/detail, row-level issues and paginated employee UI. HTTP integration tests cover CSRF, retry, invalid UTF-8 and owner isolation. Exact-SHA CI #50015590386 passed repository-sanity, TypeScript, all tests and isolated media backup/restore. Employee acceptance remains open. |
| #211 | Bulk Publication B1d persisted 9,000-row HTTP acceptance; stacked on #209 | `5eac634c378a6d119bd66bf53bb01202a1390d9e`; CI #50016277740 passed | Draft/open, not merged. Authenticated upload of 9,000 unique CSV rows, durable PostgreSQL item count and first/last 100-row pagination through sequence 9,000. Local app storage/API acceptance only; no Avito platform-limit implication. |
| #212 | Bulk Publication B1e offline intake worker + queue controls; stacked on #209 | `3f0a51e8604f5505ab7bc0adbe129bd27b31e512`; CI #50016760406 passed | Draft/open, not merged. One-shot `npm run bulk:worker` scans bounded queued/expired-lease batches, claims bounded chunks with DB leases, and persists conservative intake outcomes. Invalid rows become BLOCKED; valid imported rows become NEEDS_REVIEW until mapping, reviewed passport linkage and inventory reconciliation exist. Queue/pause API and employee controls require CSRF and owner authorization. No property/listing generation, XML or external effects. |
| #213 | Bulk Publication B1f real PostgreSQL 9,000-row worker acceptance; stacked on #212 | `7b898570c6508b558034eced3dc45da5e0716071`; CI #50018229480 passed | Draft/open, not merged. Parses/plans/persists 9,000 rows, inserts in 36 chunks of max 250, verifies idempotency, 2,500-row checkpoint, active-lease exclusion, forced crash/lease recovery, 250 retried items only, append-only event counts and no terminal reprocessing. Initial run exposed and fixed `next_sequence` cursor defect. Exact-head CI verified. |
| #214 | Bulk Publication B2a canonical field mapping engine; stacked on #213 | `a3195d41279f585ddb272acbdc0af1eefff002b2`; CI run #50030009425 passed on this exact SHA (repository-sanity, typecheck, full tests, isolated media backup/restore) | Draft/open, not merged. Adds allowlisted typed conversions for existing Property fields, header fingerprint checks, stable source ID and duplicate checks, field-level unverified provenance, fail-closed row diagnostics, and prototype-like CSV header regression. Clean rows remain NEEDS_REVIEW. Exact-SHA CI is verified; employee acceptance remains open. |
| #215 | Bulk Publication B2b immutable mapping templates and per-batch snapshots; stacked on #214 | `4a080b29025b0919a93c138860b1947309b9a57d`; CI #50032761898 passed on exact SHA | Draft/open, not merged. Adds migration 0069, owner-scoped immutable template versions, advisory-lock version allocation, optimistic version check, canonical definition digest, source-header persistence/fingerprint on imported batches, owner/status/header-gated snapshot application and immutable per-batch mapping snapshot. Exact-SHA CI is verified; employee acceptance remains open. |
| #216 | Bulk Publication B2c employee field mapping editor; stacked on #215 | `964d8dab265c620d1ce2aa27fcc26a43e4a894ac`; CI #50033783281 passed on exact SHA | Draft/open, not merged. Adds the employee-facing header-to-canonical-field editor, safe DOM rendering of untrusted headers, owner-scoped context endpoint and CSRF-protected reviewer/admin save route. Saves immutable mapping template version and attaches its snapshot to the imported batch. No facts are approved. Employee walkthrough remains open. |
| #222 | Bulk Publication B2d resumable mapping application; stacked on #216 | `a0de38fb6570152c7c789e7c980fdf64941e1981`; CI #50048326792 passed on exact SHA (repository-sanity, TypeScript, all 914 tests, isolated media backup/restore) | Draft/open, not merged. Adds migration 0070, canonical mapped payload separate from original source, per-field provenance, independent mapping cursor and bounded atomic chunks up to 250, resume after process restart, and duplicate canonical-ID reconciliation across chunks. PostgreSQL acceptance processed 9,000 rows in 36 chunks, stopped after 2,500, resumed the remaining 6,500, and blocked both rows with duplicate canonical IDs; 8,998 rows remain NEEDS_REVIEW. Open-source reuse audit found no justified new runtime dependency. Employee acceptance remains open. |
| #223 | Bulk Publication B2e mapping progress and transformed-row preview; stacked on #222 | exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382`; CI #50050267027 passed (repository-sanity, typecheck, full tests and isolated media backup/restore) | Draft/open, not merged. Extends owner-scoped batch detail with mapping status/counts/cursor and row-level canonical values, mapping issues, provenance and snapshot hash. UI distinguishes original and mapped unverified values, shows source-column lineage and refreshes the selected batch. Text-only DOM rendering. Previous CI #50049611829 found an isolated auth integration schema missing migration 0070 and a test assertion checking the wrong SQL predicate; both were fixed on the current head. CI VERIFIED for implemented scope; employee acceptance remains OPEN. |
| #224 | Extract reusable reviewed-draft application service; stacked on #223 | exact head `909b0eae5bea7ed3da272e98f884d4000c64847f`; automatic CI run #50054117943 in progress (repository-sanity passed; typecheck/tests/media restore pending at latest check) | Draft/open, not merged. Moves the existing `/api/draft` form mapping, reviewed-passport gate, PKP verification, provenance restoration, three-angle generation, content version/generation audit persistence and preparation checklist into `src/application/content/reviewed-draft-service.ts`. HTTP authentication, CSRF, role and property-grant checks remain in the route. Synthetic passport HTTP test now asserts readiness blockers and final photo count. No new dependency, queue, Avito/CRM access or listing mutation. Exact-SHA CI pending. |

### Confirmed integration event
- PR #201 was explicitly approved and squash-merged into `integration/content-studio-stack-2026-12`, merge commit `46ee12e5c056a0ccca64b94169d37d2048189a6f`.
- Its CI-trigger correction includes `integration/**` as a valid pull-request target.
- `main` has not been changed by the current work.

### Product portfolio decisions
- P0 Publication Studio is implementation/CI verified but not employee-accepted or released.
- P1/P2 Listing Intelligence is implemented and exact-SHA CI verified in PR #203; stop expanding this slice until employee acceptance or a concrete defect.
- P4 Photo Intelligence has a CI-verified technical metadata foundation (#204) and evidence-gated cover recommendation slice (#205). The next product work should unify the existing assessment contracts and employee gallery flow only where it closes a concrete workflow gap; do not build a second vision pipeline.
- P3 Bulk Publication Studio is the active Publication delivery priority. B0 remains blocked on verified official XML/category schema. B1a CSV, B1b XLSX/ZIP and B1c persistence/leases are exact-SHA CI verified in PRs #206/#207/#208. B1d authenticated CSV/XLSX upload and batch monitor passed exact-head CI in Draft PR #209. B1d HTTP upload/persistence acceptance for 9,000 rows passed in PR #211. B1e offline intake worker and queue/pause controls passed exact-head CI in PR #212. B1f real PostgreSQL end-to-end worker acceptance passed exact-head CI in PR #213; it found and corrected the persisted next-sequence cursor bug. Mapping, reviewed passport association, internal inventory reconciliation, full B2, B3 XML and B4 export remain incomplete. B5 live submission remains unauthorized.
- Employee walkthroughs remain open because a PC is currently unavailable. Continue bounded work that does not depend on visual acceptance; do not label it accepted.
- No PR other than #201 has been merged in this delivery sequence. Keep all current feature/docs PRs Draft until their acceptance gates are met and obtain separate owner approval before any merge.

## 3. Stage plan and completion gates

### Stage 0 — Delivery governance and PR consolidation
**Status: IN PROGRESS**

Purpose: establish one clear product route, stop parallel branches from becoming the default development method, and prevent avoidable bespoke implementation when a suitable existing solution can be reused.

Tasks:
1. Keep this plan and `docs/ROADMAP.md` aligned; this plan is the detailed progress ledger.
2. Maintain one primary integration candidate for Publication Studio (#187) and one active P1 feature PR (#200).
3. Keep deferred features visible but out of the active lane.
4. Audit legacy PRs by exact diff and ancestry; close only after unique work is preserved or explicitly discarded.
5. Keep PR descriptions accurate: current base, head SHA, test evidence, open risks, and acceptance gaps.
6. Avoid duplicate documentation and duplicate implementations.

Exit criteria:
- PR inventory has a recorded disposition for every open PR.
- Only #187 and #200 remain primary active delivery lanes (plus a narrowly scoped governance/CI fix when necessary).
- Legacy unique changes are either preserved deliberately or explicitly retired.
- No unreviewed branch is silently merged.

Evidence/progress:
- [x] Open PR inventory retrieved on 2026-12-17.
- [x] PR #201 merged into integration to fix CI target filtering.
- [x] Integration CI passed on exact SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f`.
- [ ] Exact diff/ancestry audit for every legacy PR.
- [ ] Record final keep/close/archive decision for every legacy PR.
- [ ] Reconcile PR #198 with this plan and integrate governance documentation.

### Stage 1 — Stabilize Publication Studio (P0)
**Status: IMPLEMENTATION CANDIDATE; EMPLOYEE ACCEPTANCE OPEN**

Employee outcome:
An employee can select an authorized property, upload its passport, review extracted suggestions, separately verify PKP facts, generate/edit title and description variants, select a primary version, upload and organize property photos, and see preparation readiness — without publishing to Avito.

Tasks:
1. Review the current #187 candidate against the employee journey and property-scope/security boundaries.
2. Complete bounded migration, storage lifecycle, auth/role/grant and data-provenance review.
3. Confirm no unintended competitor-photo/advanced analytics scope is required for P0.
4. Confirm automatic CI on the exact candidate SHA.
5. Conduct one end-to-end employee browser walkthrough when a PC is available.
6. Fix only concrete blockers found by review or walkthrough.
7. Present the exact candidate and evidence for a separate owner merge decision.

Evidence/progress:
- [x] Continuous synthetic HTTP employee journey exists in the candidate.
- [x] Migration clean-install/idempotent acceptance was previously recorded for the candidate lineage.
- [x] Targeted auth, property-scope, PKP fact verification and own-photo lifecycle source review completed; this was not a penetration test or exhaustive line-by-line audit.
- [x] CI run #49910161321 passed on exact candidate SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f`.
- [ ] Final bounded review of all changed files and exact branch divergence.
- [ ] Manual visual/usability walkthrough with an employee.
- [ ] Owner's separate decision to merge PR #187 into `main`.
- [ ] Post-merge smoke check on the resulting `main` SHA, if merge is authorized.

Release gate: no claim of P0 employee acceptance or production readiness before the manual walkthrough and owner-approved integration.

### Stage 2 — Deliver Listing Intelligence first vertical slice (P1)
**Status: IMPLEMENTED; EXACT-SHA CI VERIFIED; EMPLOYEE ACCEPTANCE OPEN**

Employee outcome:
An employee selects an accessible property and listing, sees available listing observations for a defined period, understands metric provenance/completeness, and can inspect the performance history of assigned content versions. This first slice is read-only. It must not invent recommendations unsupported by evidence.

Tasks:
1. Keep the P1 feature on the current integration base; do not revive the stale original branch when a safe transplant exists.
2. Verify automatic CI on the exact current feature SHA.
3. Review the read-only GET flow, property-scoped authorization and data-source contracts.
4. Verify source labels and completeness gates: Avito Stats values, CRM qualified leads only when coverage is complete, margin only when financial evidence is matured.
5. Verify missing values display as unavailable/insufficient data, not zero.
6. Add a thin, explainable diagnostic layer only where existing data supports it; distinguish observed facts from hypotheses and avoid causal claims.
7. Perform one employee walkthrough when a PC is available.
8. Fix only confirmed defects; keep the feature PR Draft until the required acceptance evidence is available.
9. Present a separate integration decision after evidence is complete.

Evidence/progress:
- [x] Property/listing selectors and read-only listing analytics panel implemented.
- [x] Feature safely transplanted from stale PR #200 to current integration base in PR #203; only `scripts/content-studio-server.ts` changed (+86/-1).
- [x] Existing property/listing, daily trend and content-performance GET endpoints reused; no new ingestion engine.
- [x] No Avito/CRM integration, scraping, publication, or listing mutation added.
- [x] Automatic CI run [#49911995647](https://github.com/geelylearning-droid/Avito/actions/runs/49911995647) completed successfully on prior PR #203 SHA `47a18b58da75f0b43e00d68d7169a7f24b675b30`.
- [x] Bounded source review confirmed all P1 data requests are GET-only and property-scoped: object listing routes are checked against the selected property grant; listing trend/content-performance routes resolve the listing's property and check the same grant.
- [x] Reviewed PostgreSQL metric units and ordering: money is stored in kopecks and rendered in rubles; daily history is ordered by UTC observation day; missing values remain unavailable.
- [x] Clarified version-period CRM figures as observed CRM events, not verified unique leads; explicitly disclose that CRM completeness is unverified.
- [x] Automatic CI run [#49913570031](https://github.com/geelylearning-droid/Avito/actions/runs/49913570031) passed on SHA `2a85608f5bf9d0a2079084e6bf27af8160c00719`.
- [x] Added a descriptive contact-to-view ratio for the latest UTC-day observation; it is displayed only when views are positive and both source values exist. The UI explicitly says this is not a benchmark or an effectiveness verdict.
- [x] Verified the daily history API returns observations in ascending UTC-day order and numeric database values as strings; the UI converts them safely before deriving the ratio.
- [x] Automatic CI run [#49914289610](https://github.com/geelylearning-droid/Avito/actions/runs/49914289610) passed on exact PR #203 SHA `6f5bce03bd349977ff097265bff6e3896222ddb2`; both `repository-sanity` and `typecheck-and-tests` completed successfully.
- [x] PR #203 is based on current integration SHA `46ee12e5c056a0ccca64b94169d37d2048189a6f`; no force-push/rebase or unrelated file overwrite.
- [ ] Review remaining empty-state and data-freshness behavior during the employee walkthrough; no PC is currently available.
- [x] Added a 7-day evidence-gated diagnostic panel on the latest feature branch: it requires seven consecutive UTC-day observations, flags samples below the existing 100-view minimum without calling this a market benchmark, reports views with no contacts as an observation, and withholds economic conclusions when qualified-lead coverage or financial maturity is incomplete.
- [x] The diagnostic panel distinguishes missing daily coverage from zero values and labels all outputs as observations rather than recommendations or causal conclusions.
- [x] Automatic CI run [#49915046190](https://github.com/geelylearning-droid/Avito/actions/runs/49915046190) passed on exact diagnostic SHA `5ecb952bbec811f398292b8f0d501f69c4961e72`; both `repository-sanity` and `typecheck-and-tests` completed successfully.
- [ ] Manual employee walkthrough when a PC is available.
- [ ] Owner-approved merge into integration after evidence.


### Stage 3 — Economic decision usefulness
**Status: IMPLEMENTED; EXACT-SHA CI VERIFIED; EMPLOYEE ACCEPTANCE OPEN**

Purpose: show historical financial outcomes only for acquisition cohorts that have completed the configured maturation horizon. Keep recent operational signals separate from matured financial results.

Operator questions supported:
- For the latest seven consecutive fully matured daily acquisition cohorts, did directly attributed deal margin exceed or fall below Avito spend for those same acquisition days?
- What was observed Avito spend per qualified lead, where qualified-lead evidence and sample size are sufficient?
- Separately, what happened to views and contacts in the latest seven completed calendar days?

Evidence gates:
1. Operational diagnostics use the latest seven consecutive completed UTC days ending yesterday.
2. Economic analysis uses the latest seven consecutive acquisition-cohort days ending at the cutoff implied by the API's configured `cohortMaturationDays`; do not use the most recent seven calendar days for financial outcomes.
3. Exact daily Avito spend exists for every economic cohort day.
4. CRM qualified-lead coverage is complete for every economic cohort day.
5. Every economic cohort day is `MATURED` with a non-null margin after the existing direct originating-CONTACT attribution and 90-day maturation checks.
6. CPQL is displayed only when there are at least 3 qualified leads and positive Avito spend.
7. Missing data remains unknown; no missing value is converted to zero.

Implementation/evidence:
- [x] Reused the existing property-scoped read-only daily trend endpoint; no new API, ingestion, database schema, or analytics engine.
- [x] Added a per-listing economic panel in PR #203 showing attributed deal margin, Avito spend, margin less Avito spend, qualified-lead count and gated CPQL.
- [x] Found and corrected a temporal mismatch: latest calendar days are immature for financial outcomes. The panel now selects the latest seven matured acquisition cohorts based on the API-provided maturation horizon, while operational diagnostics remain on the latest completed calendar week.
- [x] The economic window must contain seven consecutive rows and end exactly at the latest matured-cohort cutoff; stale or incomplete windows are withheld.
- [x] The panel identifies the cohort period and explicitly states that margin less Avito spend is not agency net profit and does not prove causal advertising impact.
- [x] No budget increase/cut recommendation, publication, listing mutation, or live integration is added.
- [x] Prior freshness-guard SHA `9fda9e8b5b9be5e6d3316b16dad8197c5886bfe5` passed exact-SHA CI run [#49916065202](https://github.com/geelylearning-droid/Avito/actions/runs/49916065202), but the subsequent cohort-window correction supersedes that SHA.
- [x] Final cohort-window correction SHA `6a2cad05192509ff0a96090eb9322bd2983f40b5` passed automatic CI run [#49916633719](https://github.com/geelylearning-droid/Avito/actions/runs/49916633719); both `repository-sanity` and `typecheck-and-tests` completed successfully on that exact SHA.
- [ ] One employee walkthrough when a PC is available.
- [ ] Owner-approved merge into integration after evidence.

Exit criteria:
- The selected listing shows a reproducible historical margin-versus-spend result only when all matured-cohort gates pass.
- Recent operational metrics and matured economic cohorts are clearly separated.
- CPQL is withheld below the minimum sample or without spend.
- Incomplete/missing evidence is visible as a gap, never as zero.
- No causal or budget action is inferred from observational economics.

### Stage 4 — Bulk Publication Studio (P3)
**Status: ROADMAP APPROVED; B1a–B1f CI VERIFIED; 9,000-ROW POSTGRESQL RECOVERY TEST PASSED; EMPLOYEE ACCEPTANCE OPEN; B2 MAPPING CONTRACT DEFINED; UI PROOF / SOURCE SELECTION NEXT; INVENTORY AUTHORITY NOT CONFIGURED; B3 OFFICIAL-SCHEMA BLOCKED**

Business outcome:
An employee prepares and exports a batch of up to 9,000 real-estate listings as one managed workflow instead of opening, preparing and publishing each listing individually. The 9,000 figure is an internal acceptance target for batch processing, not a claim about Avito's per-request limit or guaranteed acceptance.

Architecture:
- Reuse the existing property passport, PKP fact statuses, Description Intelligence, media/photo pipeline and property-scoped authorization.
- Import CSV/XLSX inventory plus passport archives and media manifest; support versioned field mappings.
- Use stable source IDs, idempotent imports, duplicate/conflict preview and explicit create/update/no-op decisions.
- Process records in resumable bounded chunks with queue/backpressure, bounded memory, per-item trace and isolated row errors.
- Generate title/description from confirmed facts only; preserve provenance and uncertainty.
- Show READY / NEEDS_REVIEW / BLOCKED per listing and aggregate batch progress.
- Build category-specific Avito XML only from verified current official Autoload schemas; validate required fields, encoding, escaping, category and media references.
- Export immutable XML feed snapshot plus item-level error report; later reconcile platform upload/item statuses.
- Do not create a second text-generation pipeline or duplicate Avito analytics.

Delivery stages:
1. B0 — current Autoload contract/category discovery; verify official XML schema, realty fields, media rules, upload/auth/status workflow, deprecations and actual limits. No guessed tags or limits.
2. B1 — offline bulk import and batch control; acceptance fixture of 9,000 records, stable IDs, idempotent retry, row-level isolation and bounded memory.
3. B2 — bulk enrichment and employee review; process 9,000 synthetic listings without manually starting each one; resume after interruption; never promote unverified facts.
4. B3 — deterministic XML feed generation and validation with realty category fixtures, immutable feed hash and localized errors.
5. B4 — operator batch screen, dry-run, progress, filters, item preview, downloadable XML/report and employee walkthrough.
6. B5 — Autoload live submission and item-level reconciliation only after separate explicit owner authorization, current official/account verification, preflight, safe retry/uncertain-result handling, audit and stop switch.

**First-pass open-source reuse audit — COMPLETE (2026-12-17):**
- [x] Compared B1 import/batch persistence, bounded chunks, idempotency, leases and crash recovery with Web-A1/avito. Decision: PATTERN ONLY; its domain is construction materials, it has no verified license, and it does not demonstrate our durable owner-scoped batch lifecycle.
- [x] Compared real-estate XML/feed code separately from API/MCP adapters. Found nick4man/victory residential Avito mapper/XML endpoint; decision PATTERN ONLY because no verified license and the repository's own testing notes report no feed-controller specs.
- [x] Inspected Avito MCP/API candidates: elchin92/avito-mcp, ilyautov/avito-mcp-ru and MissiaL/avito-api. Decision: potential future API/contract references only; no account connection or live operation.
- [x] Verified candidate license evidence and recorded gaps. No third-party code copied and no runtime dependency added.
- [x] Compared generic worker/queue and XML components. pg-boss is the worker-orchestration candidate for a focused spike; fast-xml-builder is the preferred B3 serializer candidate; fast-xml-validator is not an XSD/Avito acceptance validator.
- [x] Preserved B1; no candidate justifies replacing our batch/item ledger.
- [x] Kept official current Avito real-estate schema verification as a separate hard gate.
- [ ] Run pg-boss vs current one-shot worker PostgreSQL spike before building continuous worker/scheduler.
- [ ] Obtain official real-estate category contract before B3 serializer implementation.
See [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md) for source revisions, findings and detailed decisions.


Evidence / progress:
- [x] Existing project reference records POST /autoload/v1/upload and Autoload v4 upload-status read operations.
- [x] Existing operation registry keeps autoloadUpload disabled (executable: false); autoloadCurrent is read-only.
- [x] Confirmed XML generator, bulk import and batch UI are not implemented in the current code baseline.
- [x] Added detailed design and acceptance plan in docs/BULK_PUBLICATION_STUDIO.md.
- [x] Located the current Avito developer-catalog entry for Autoload and its linked official documentation route; the documentation endpoint and official XML template page are not readable through the current public research channel, so their contents are not treated as verified.
- [x] Confirmed an official Avito for Business instructional video points users to the official category-template page (`https://www.avito.ru/autoload/documentation/templates`) and XML checker (`https://autoload.avito.ru/format/xmlcheck/`). These pages must still be inspected directly before schema rules are accepted.
- [x] The current published Autoload API catalog mirror lists 22 operations, including category tree `GET /autoload/v1/user-docs/tree`, leaf-category fields `GET /autoload/v1/user-docs/node/{node_slug}/fields`, upload trigger `POST /autoload/v1/upload`, and v4 history/current/last-successful upload + item read endpoints. Source: [APIs.io Autoload catalog](https://apis.io/apis/avito/avito-autoload-api/), crawled 2026-12-17. This is a third-party mirror of the published contract, not official account certification.
- [x] The mirrored API documentation describes `POST /autoload/v1/upload` as triggering the feed URL already configured in the Autoload profile (not uploading XML bytes in the request) and documents a one-run-per-hour trigger interval. Treat both as medium-confidence until checked against official docs/account access. This materially separates feed generation/hosting from the future trigger operation.
- [x] The mirrored migration note says v4 upload APIs were introduced 2026-06-08; v2/v3 report APIs were deprecated, history older than seven days became incomplete from 2026-09-08, and legacy reports are scheduled for removal/410 on 2027-03-08. Prefer v4 for future reconciliation; do not build on deprecated report endpoints. Source: [Autoload API migration notes](https://github.com/MissiaL/avito-api/blob/main/references/sections/autoload.md).
- [x] Mirrored v4 semantics distinguish `current` (latest upload that has processed at least one feed item) from `last_successful` (latest fully processed upload); corresponding item endpoints exist. The mirrored docs map pagination/filter names to `perPage`, `dateFrom`, `dateTo`.
- [x] The bundled project contract snapshot also records `POST /autoload/v1/upload` and v4 read endpoints; its source snapshot is dated 2026-10-03 and is not sufficient by itself to certify the current contract.
- [ ] B0 — obtain/inspect the official XML template and official XML checker; verify exact XML version/root/tags, real-estate category slugs, required/conditional fields, dependencies and allowed values.
- [ ] B0 — verify official media rules, feed bytes/item/URL limits, fetch behavior, auth/account binding, upload trigger semantics/rate limit and complete v4 status/item schemas.
- [ ] B0 — compare verified category fields with the current property passport and produce a source/date/confidence contract matrix.
- [ ] B0 — decide whether category schema can be sourced from public documentation or requires a separately authorized account-scoped metadata read. Do not connect Avito as part of this discovery step.
- [x] Opened Draft PR #206 for B1a offline CSV import core: RFC-style parsing, per-row diagnostics, stable source IDs, duplicate conflicts, deterministic SHA-256 row/batch fingerprints, CREATE / UPDATE_CANDIDATE / NOOP / CONFLICT preview, and bounded chunk iteration.
- [x] Added a 9,000-row synthetic fixture asserting deterministic planning and 36 bounded chunks of 250 records. This is a focused code test, not yet a full load/performance or memory benchmark.
- [x] PR #206 exact head `860c93672e48108e5a0bd23404873612b191331e` passed CI run [#50009392642](https://github.com/geelylearning-droid/Avito/actions/runs/50009392642); both `repository-sanity` and `typecheck-and-tests` succeeded, including the 9,000-row fixture.
- [x] Opened stacked Draft PR #207 for B1b: ExcelJS XLSX parser, selected-sheet handling, formula/error rejection, ZIP path/symlink/encryption/duplicate/size/ratio guards, root `manifest.csv` mapping, and streamed PDF/DOCX extraction through the existing passport parser.
- [x] Added internal ZIP limits (XLSX 32 MiB compressed / 256 MiB expanded; passport ZIP 128 MiB compressed / 512 MiB expanded; 10 MiB per passport) and isolated NEEDS_REVIEW outcomes for per-document extraction failures. These are application safety settings, not Avito limits.
- [x] PR #207 initial head exposed an ExcelJS CommonJS/ESM runtime interop issue; fixed by loading ExcelJS through `createRequire(import.meta.url)` in the importer and test harness.
- [x] PR #207 exact head `3903df94f6b68647d577d747a21a30756c86215f` passed CI run [#50010859224](https://github.com/geelylearning-droid/Avito/actions/runs/50010859224); both `repository-sanity` and `typecheck-and-tests` succeeded, including the full test suite and isolated media restore drill.
- [x] Opened stacked Draft PR #208 for B1c: persistent owner-scoped batch/item/event records, idempotent creation, row-level preview state, bounded 250-row chunk claims, DB-clock lease expiry, stale-worker fencing, pause/resume, paginated owner-scoped item reads and append-only event history.
- [x] Added focused persistence tests for creation/idempotency, owner-scoped pagination, active-lease exclusion, bounded chunk claims, complete-claim fencing and pause recovery; migration-chain acceptance now checks 0068 tables and append-only event trigger.
- [x] Initial exact-head CI run #50012247558 found TS7053 at action-count indexing; narrowed the validated action before indexing. All 885 tests passed on that initial head.
- [x] CI #50012694765 typecheck passed; focused tests exposed an idempotency query that did not select `source_format` before comparing it, plus a missing `SKIP LOCKED` clause. Both were corrected.
- [x] Verified PR #208 exact head `e3083b7fc229381fa508fb7d95bd1e14a568d486` on CI #50013616763: repository-sanity, TypeScript, all tests and isolated media backup/restore passed.
- [x] Opened PR #209 (B1d): authenticated reviewer/admin CSV/XLSX upload, owner-scoped batch monitor, row-level issue display and pagination. Reader cannot upload; all writes require CSRF/same-origin.
- [x] Added HTTP integration coverage for missing CSRF, import, idempotent retry, list/detail, pending row states, invalid UTF-8 rejection and cross-employee ownership isolation.
- [x] Verified PR #209 exact head `6235a1a2ab90df191585931cf0363434dc564e8d` on automatic CI #50015590386: repository-sanity, TypeScript, all tests and isolated media backup/restore passed.
- [x] Opened PR #212 (B1e): one-shot bounded offline intake worker, CSRF-protected queue/pause, employee status counts and conservative row states.
- [x] Verified PR #212 exact head `3f0a51e8604f5505ab7bc0adbe129bd27b31e512` on automatic CI #50016760406; repository-sanity, TypeScript, all tests and isolated media backup/restore passed.
- [x] Opened PR #213 (B1f): real PostgreSQL acceptance for 9,000 rows, 36 bounded insert chunks, idempotency, 2,500-row checkpoint, active-lease exclusion, forced lease expiry/recovery, exact attempt/event counts and no reprocessing after completion.
- [x] Verified PR #213 corrected exact head `7b898570c6508b558034eced3dc45da5e0716071` on automatic CI #50018229480; repository-sanity, TypeScript, all tests and isolated media restore passed. Initial run #50017678724 exposed a real persisted cursor defect, corrected in this PR.
- [ ] Remaining: authoritative internal inventory source contract, versioned field mapping, reviewed passport-to-row linking, inventory reconciliation, pg-boss worker-orchestration spike, progress refresh while processing and employee walkthrough. The 9,000-row HTTP/PostgreSQL and crash/recovery acceptance tests are CI verified.
- [x] B1 — code/CI acceptance for 9,000-record offline import and batch control: bounded chunks, idempotent retry, row-level errors, persisted progress and resume after interruption. Employee walkthrough remains open.
- [ ] B2 — bulk preparation/readiness and resumable processing.
- [ ] B3 — official XML generation and schema validation.
- [ ] B4 — export UX and employee acceptance.
- [ ] B5 — live Autoload submission; separately gated and not authorized.

Hard boundary:
Current approval covers roadmap/design only. No Avito or CRM connection, no real feed submission, no live publication or listing mutation. The initial deliverable is offline batch preparation + downloadable validated XML.

Exit criteria:
A user can import, prepare, review and export a batch of up to 9,000 listings in one managed job; row-level errors do not force manual processing of all other listings; repeat imports are safe; output is validated against the current official real-estate feed contract; no real listing is sent or changed without a separate authorization.

### Stage 5 — Photo Intelligence foundation and integration
**Status: METADATA FOUNDATION IMPLEMENTED; EXACT-SHA CI VERIFIED; EXISTING VISUAL PIPELINE AUDITED; UNIFICATION/UI ACCEPTANCE OPEN**

Employee outcome:
An employee can understand whether uploaded property photos are technically usable, what each image visibly depicts, which frame is a defensible cover candidate, and what remains uncertain. Recommendations must be explainable and must not imply CTR/ranking/conversion lift without controlled listing-level evidence.

Existing capability audit:
- The integration branch already has an employee photo upload flow using `OpenAIVisionMediaAnalyzer`, persisting visual quality, brightness, clutter, scene, text/watermark flags, attractiveness/information scores and visual feedback.
- Competitor galleries have a separate vision analyzer and persisted visual-analysis state.
- Cover-intelligence, gallery ordering and cover/gallery experiment primitives already exist.
- Therefore Photo Intelligence must unify and connect these capabilities; do not build a parallel vision pipeline or duplicate competitor analysis.
- Model attractiveness is a heuristic visual assessment, not measured click-through or conversion performance.

P4 foundation:
- [x] Added `assessPhotoTechnicalQuality` over `PhotoAsset` metadata in PR #204.
- [x] Reports PASS / REVIEW / BLOCK, pixel count, megapixels, aspect ratio, bytes, issue codes and limitations.
- [x] Missing dimensions remain unknown/REVIEW; unsafe or invalid numeric metadata is rejected.
- [x] Default 1 MP threshold is an internal editorial heuristic, not an Avito requirement.
- [x] Earlier PR #204 foundation CI run [#49918047612](https://github.com/geelylearning-droid/Avito/actions/runs/49918047612) passed on its then-current SHA `cb8d17449d7b0ca73e61cd05300560de6a310ec8`.
- [x] Latest PR #204 head `e667dfd9d83e65512b665028a25eadeac43a14b3` passed CI run [#50006339573](https://github.com/geelylearning-droid/Avito/actions/runs/50006339573); both `repository-sanity` and `typecheck-and-tests` succeeded, including the isolated media backup/restore drill.
- [x] PR #205 adds an evidence-gated cover recommendation and returns RECOMMEND / NO_CHANGE / INSUFFICIENT_DATA; it excludes non-photo assets, non-PASS technical assessments and incomplete/low-confidence visual evidence.
- [x] PR #205 exact head `2b2fa555d9096752b896bd54be746b4fadfd7556` passed CI run [#50006822619](https://github.com/geelylearning-droid/Avito/actions/runs/50006822619); both required jobs succeeded.
- [x] Internal thresholds (1 MP, 0.70 model confidence, 0.15 score gap) are conservative heuristics only, not Avito rules or validated CTR benchmarks.
- [ ] Reconcile the new metadata contract with the existing upload/vision pipeline; do not duplicate image decoding or AI analysis.
- [ ] Verify image-role classification and explainable cover recommendation are connected to the employee's own-photo gallery.
- [ ] Ensure the recommended cover is a candidate only; require employee confirmation and never mutate a live Avito listing.
- [ ] Validate that cover tests change only the cover and use verified impression-to-view denominators; do not claim CTR impact from heuristic scores.
- [ ] Employee walkthrough when a PC is available.
- [ ] Owner-approved integration decision; PR #204 remains Draft and unmerged.

Exit criteria:
- One coherent own-photo pipeline uses a shared, validated assessment contract.
- Technical metadata checks, AI visual observations and measured listing outcomes are separately labelled.
- Cover recommendations explain their reasons and uncertainty; they do not automatically change published listings.
- A cover-performance claim is made only after a controlled, sufficiently powered experiment with complete source metrics.

### Stage 6 — Official Avito data access (deferred; separate authorization)
**Status: BLOCKED BY OWNER AUTHORIZATION AND ACCOUNT ACCESS**

Tasks after authorization only:
1. Review current official API catalog and account eligibility/scopes.
2. Map each desired field to an official endpoint and existing internal field.
3. Request the minimum read-only scopes.
4. Implement a read-only connector with audit, rate-limit and failure handling.
5. Reconcile imported totals with Avito's own interface/exports.
6. Keep CRM separate until separately authorized.

No API connection or account access is to be attempted before explicit authorization.

### Stage 7 — Competitive Intelligence
**Status: DEFERRED**

Tasks:
1. Define comparable property segments before collecting observations.
2. Set minimum sample size and observation period for each analysis.
3. Separate frequency observations from performance evidence.
4. Compare title/description/photo structures without blindly copying competitor language.
5. Tie any proposed change to verified facts of the user's property.
6. Report "данных недостаточно" when sample or comparability is weak.

### Stage 8 — Experiment & Learning
**Status: DEFERRED**

Tasks:
1. Define experiment unit, hypothesis, variant, period and success metric.
2. Preserve content versions and exact exposure periods.
3. Control or record price, promotion, listing age, seasonality and other material confounders.
4. Require verified exposure/delivery and complete outcome windows.
5. Distinguish upper-funnel changes from qualified-lead, deal and contribution-margin outcomes.
6. Never present observational difference as causal lift.

### Stage 9 — Live pilot and bounded execution
**Status: OUT OF SCOPE / NOT AUTHORIZED**

Any live promotion changes, listing mutations, automatic publication, CRM/Avito write access or autonomous action requires a separate explicit owner decision, account-level safety design, financial limits, rollback/reconciliation evidence and a controlled pilot.

## 4. Development operating cadence

For every stage, maintain this small status record:

| Field | Required content |
|---|---|
| Stage | Stage ID and name |
| Status | NOT STARTED / IN PROGRESS / BLOCKED / IMPLEMENTED / CI VERIFIED / ACCEPTED / RELEASED |
| Product outcome | What an employee/business user can now do |
| Evidence | PR, exact SHA, CI run, review result, walkthrough result |
| Open gaps | Only confirmed outstanding work |
| Next action | One concrete next action |
| Updated | Date of the evidence/status change |

Status definitions:
- **NOT STARTED:** no implementation work started.
- **IN PROGRESS:** work is underway; no completion claim.
- **BLOCKED:** a named dependency prevents progress.
- **IMPLEMENTED:** code exists, but required CI/acceptance may remain.
- **CI VERIFIED:** required automatic checks passed on the exact current SHA.
- **ACCEPTED:** required employee/user walkthrough passed and evidence is recorded.
- **RELEASED:** owner-approved integration completed and post-merge check passed on exact target SHA.

Rules:
1. Update this ledger after each meaningful stage transition, not after every trivial commit.
2. Never promote status based on an earlier SHA after the branch has changed.
3. If CI has no runs/statuses, record "not run / no evidence", never "passed".
4. If user hardware or access prevents visual acceptance, keep that gate open and continue only bounded work that does not depend on it.
5. One bounded test pass and one end-to-end walkthrough per meaningful feature; repeat only after code changes, a defect, or a specific risk.
6. Prefer a finished vertical slice over broad unfinished module work.
7. Every new PR must name the employee outcome, exact scope, acceptance evidence and explicit out-of-scope items.
8. Before creating another PR, check whether the work belongs in the current active PR.
9. Do not create a documentation-only PR to restate a plan already recorded here.
10. Report progress in terms of user-visible capability and business value, not commit/test counts alone.
11. Before every substantial new feature or expansion, satisfy the open-source-first reuse gate; repeat discovery when scope changes. A candidate found mid-development triggers a build-versus-reuse comparison before more bespoke code is added.

## 5. Immediate next actions (ordered)
> **Historical action list — superseded by the owner-approved delivery reset at the end of this document.** Do not follow the older B2f/passport-linking-first sequence. B2 expansion is frozen after B2e; the next product milestone is the 100-object synthetic Publication Studio vertical slice defined in `VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md`.


1. Source-level pg-boss comparison completed. Defer the runtime spike and dependency: current batch/item tables already provide durable queue state, leases, stale-worker fencing and crash recovery; pg-boss would add a second job ledger and would not by itself enable parallel chunks inside one batch. Revisit only if measured B2/B3 work requires delayed retries/DLQ, multi-queue priority, scheduled orchestration or worker-fleet management beyond the current ledger and deployment scheduler.
2. Select/configure the authoritative internal inventory source (or obtain explicit owner approval for a controlled operator-managed registry as the initial source). The structural source contract is already documented, but no authoritative source is configured.
3. The mapping-library comparison is complete: `manticorp/csv-mapper` is PATTERN ONLY; do not add it as a runtime dependency. Use the existing inline Content Studio UI and safe DOM rendering.
4. B2a (#214), B2b (#215) and B2c (#216) are CI VERIFIED on their exact recorded SHAs. The mapping editor stores immutable snapshots; employee walkthrough remains open.
5. B2d (#222) is CI VERIFIED on exact head `a0de38fb6570152c7c789e7c980fdf64941e1981`; CI #50048326792 passed repository-sanity, TypeScript, all 914 tests and isolated media backup/restore. The PostgreSQL acceptance processed 9,000 rows in 36 chunks of 250, resumed after a 2,500-row checkpoint, and reconciled a cross-chunk duplicate by blocking both affected rows.
6. B2e is in Draft PR #223 on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382`; CI #50050267027 is in progress after fixing the isolated auth-test migration list and mapping-count assertion. Wait for exact-head CI before marking it verified.
7. After B2e, proceed to reviewed passport association and internal inventory reconciliation. The property inventory source contract exists, but no authoritative agency source is configured; readiness/portfolio completeness remain blocked.
8. B0: obtain a usable official current residential-real-estate Autoload category tree/field definition and inspect the XML checker; if inaccessible without account connection, document the blocker and request an official template from the owner before schema-specific XML work.
9. B0: complete a field-by-field passport-to-category contract matrix with source, retrieval date, required/conditional status, enum values, dependencies and confidence. Keep unknown fields explicitly UNKNOWN.
10. After official schema verification, run a small fast-xml-builder proof using approved fixtures; evaluate fast-xml-validator only for local business-rule diagnostics, not as XSD or Avito acceptance.
11. Keep PRs #206–#216 and #222–#223 Draft and unmerged until a separate owner acceptance/integration decision.
12. Keep PR #187, #203, #204 and #205 Draft until employee acceptance or a concrete bounded review gate is met; no merge without separate owner approval.
13. Keep live Autoload submission (B5), all other Avito/CRM integrations, live listing mutations and budget execution deferred without separate authorization.

**Bulk Publication decision (2026-12-17):** approved for roadmap as the next Publication Studio priority after the active P1/P2 slice. B1a–B1f have substantial code and exact-SHA CI evidence, including PostgreSQL 9,000-row crash/recovery acceptance; employee acceptance remains open. The first-pass side-by-side reuse audit is complete and recorded. Preserve B1; defer pg-boss unless measured B2/B3 orchestration needs justify a second queue layer; use fast-xml-builder as a later B3 serializer candidate only after official schema verification. The initial scope remains offline-first preparation and XML export for up to 9,000 listings, with live Autoload submission separately gated.

**Current overall position (2026-12-17):** P0 is implemented/CI verified but employee acceptance remains open. P1/P2 are implemented in PR #203 and exact-SHA CI passed on final feature SHA `6a2cad05192509ff0a96090eb9322bd2983f40b5` (run #49916633719); employee acceptance remains open and feature expansion is frozen. Photo Intelligence PR #204 and evidence-gated cover PR #205 passed exact-head CI on their recorded SHAs. Bulk Publication B1a–B1f are CI verified for their implemented scope, including 9,000-row PostgreSQL crash/recovery acceptance; employee acceptance remains open. B2a (#214), B2b (#215) and B2c (#216) passed exact-SHA CI. B2d (#222) passed exact-head CI on `a0de38fb6570152c7c789e7c980fdf64941e1981` (run #50048326792), including all 914 tests, the 9,000-row PostgreSQL mapping/resume acceptance and media backup/restore. B2a–B2d are CI verified for their implemented scope; employee acceptance remains open. B3 remains blocked because the official current Avito real-estate XML/category schema and media rules are not verified. No Avito/CRM integration, live listing mutation, publication, budget execution, or merge to `main` is authorized.


## Owner-approved delivery reset — vertical-slice-first (2026-12-17)

**Decision:** keep the existing architecture and completed work, but change the immediate execution order. The goal is a working employee workflow, not further infrastructure accumulation.

### Current priority
1. Freeze expansion of B2 infrastructure after B2e. Do not start B2f/B2g or another queue/orchestration layer unless the end-to-end workflow exposes a concrete blocker.
2. Reconcile the current PR chain and documentation. PR #223 (B2e) passed both required CI jobs on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382`, run #50050267027. This is CI evidence, not employee acceptance or release.
3. Build and verify one complete single-property Publication Studio workflow: passport/source facts → fact review and provenance → grounded title/description → readiness result and employee-visible output.
4. Extend the same workflow to a 100-object synthetic batch. Verify per-row status, errors, safe retry/resume, generated content and downloadable/reviewable results. Do not create a second content-generation pipeline.
5. Add reviewed passport association and authoritative internal inventory reconciliation only after the inventory source and identity contract are defined. Until then, preserve NEEDS_REVIEW and do not claim readiness.
6. Continue Bulk Publication B0 discovery in parallel only as a bounded documentation/research task. B3 XML remains blocked until the current official Avito residential-real-estate template/schema, required fields, enums, dependencies and media rules are obtained and recorded.
7. Complete offline XML generation/validation/export only after the official contract is verified. Live Autoload submission, Avito/CRM connections and listing mutations remain separately gated and unauthorized.
8. Once the employee workflow is accepted, run a 100-object end-to-end batch; then perform the 9,000-row scale/recovery acceptance against the completed workflow, not merely the intake/mapping subsystem.
9. Return to Listing Intelligence expansion, Photo Intelligence expansion, Competitive Intelligence and Experiment & Learning only after the Publication Studio vertical slice is accepted or a documented business priority supersedes it.

### Stop/go rules
- One primary product direction at a time.
- Every implementation task must name the employee outcome and acceptance evidence before coding.
- Prefer completing an existing PR/vertical slice over opening another PR. Keep PRs Draft until their defined acceptance is met; no merge without separate owner approval.
- CI, unit tests and synthetic load tests prove only the behavior they exercise. They do not prove employee usability, live source correctness, Avito acceptance or business impact.
- No feature is ACCEPTED until the complete relevant employee workflow has been walked through and its evidence recorded. If hardware/access prevents walkthrough, mark acceptance OPEN and continue only bounded work that does not depend on it.
- Do not add a dependency, queue, parser, adapter or parallel subsystem without a task-specific reuse audit and demonstrated need.
- Do not widen scope because a technical subtask is convenient. Re-check the roadmap before every new substantial PR.
- Preserve all existing security, provenance, fail-closed, open-source-first, no-live-mutation and no-`main`-direct-change constraints.

**Progress update — 2026-12-17:** PR #223 B2e passed both required CI jobs on exact head `0c9d1221ffc07d7f2bb46e9fa19093db12560382` (run #50050267027). PR #202 latest documentation head `e2f59478609b5d73bd64c04994b13bac6c0776a7` passed automatic CI run #50053500961: repository sanity, typecheck, full tests and isolated media backup/restore. PR #224 reviewed-draft service refactor is open Draft on exact head `909b0eae5bea7ed3da272e98f884d4000c64847f`; automatic CI run #50054117943 is in progress, so no exact-SHA success is claimed yet.

The single-property workflow is already implemented in PR #187 and covered by `tests/passport-http.integration.test.ts`: synthetic passport import/review, separate PKP confirmation, three variants via a local synthetic model endpoint, generation audit, photo lifecycle, content edit and primary-version selection. This is HTTP integration evidence, not browser-level employee acceptance. Browser/usability acceptance remains OPEN because no desktop walkthrough has occurred.

**Progress update — 2026-12-17:** the 100-object orchestration contract and targeted reuse audit are recorded in `VERTICAL_SLICE_100_OBJECT_ACCEPTANCE.md` and `100_OBJECT_ORCHESTRATION_REUSE_AUDIT_2026-12-17.md`. PR #224 now extracts the existing `/api/draft` orchestration into a reusable application service so the future batch worker can call the same gates and generator. The passport ZIP importer still returns extracted text/status without persisting/linking passport documents to properties. Production property identity remains blocked without a configured authoritative agency source.

**Immediate next action:** finish exact-SHA CI and review for PR #224. If it passes, build the bounded 100-object worker against the shared service using only a deterministic test fixture resolver, with explicit per-item idempotency and resume. Do not rebuild the single-property workflow, add a second queue/generator, or infer production inventory identity.


## 7. Mandatory operating protocol — strategy lock and anti-loop control (2026-12-17)

This section governs how work is started, continued, changed and closed. It prevents repeated research → implementation → retrospective reversal cycles.

### Before starting a task
- Read this execution ledger, the active roadmap section, relevant ADRs, feature acceptance contract, existing reuse audits and current PR/CI state.
- Reuse existing evidence; do not ask the owner to repeat decisions already recorded.
- State the business outcome, scope, exclusions, chosen implementation path, reuse disposition, dependencies and pass/fail acceptance criteria.
- If a required decision is already recorded and no trigger for reopening it exists, proceed without another broad research cycle.

### During implementation
- Stay within the approved scope and architecture.
- Do not introduce parallel services, queues, generators, schemas or duplicated domain logic without an explicit decision.
- Do not broaden the task because of optional improvements. Add them to a backlog or separate follow-up.
- Do not repeat broad GitHub discovery unless a named new question or trigger exists.
- If new evidence suggests a change, pause only the affected work and prepare a concise change proposal. Preserve unaffected work.

### Allowed change triggers
1. Critical correctness/security/privacy/legal/platform-policy issue.
2. Owner-approved business requirement or priority change.
3. Reproducible failure of an agreed acceptance criterion.
4. Verified incompatibility or unsupported assumption in the selected technology.
5. A credible new solution materially lowers total cost/risk for the same scope, after comparison with migration and regression cost.

Aesthetic preference, speculative future scale, generic “best practice”, or the mere discovery of another repository is not a trigger.

### Required change proposal
Record: new evidence; previous decision affected; stay-vs-switch options and cost; completed work at risk; regression/security implications; migration and rollback plan; schedule impact; and the smallest decision needed from the owner. Material strategy changes require owner approval. Until then, continue the approved safe path or mark only the blocked item as BLOCKED.

### Task closure
A task is closed when its written acceptance criteria pass on the exact candidate revision and required employee/product acceptance is recorded. Record exact SHA, CI run/conclusion, acceptance evidence, remaining limitations and next approved task. Do not reopen a closed task for optional polish; create a separately prioritized backlog item instead.

### Current immediate sequence (unchanged)
1. PR #224 shared reviewed-draft service: exact SHA `909b0eae5bea7ed3da272e98f884d4000c64847f`; automatic CI run #50054117943 completed SUCCESS. PR remains Draft/unmerged.
2. Build the 100-object synthetic Publication Studio vertical slice against the shared service and existing batch ledger, only after the recorded 100-object reuse/acceptance contract is reviewed. Do not create a second generator or queue.
3. Run mixed-failure, idempotency, interruption/restart, provenance and employee-review acceptance.
4. Combined isolated PostgreSQL + shared-generator acceptance for PR #225 is now authored in `tests/passport-http.integration.test.ts`: 100 fixture properties/passports/PKP facts, real PostgreSQL batch ledger and worker, shared generator, Content Studio persistence, 4 × 25 chunks, 300 versions, 100 idempotency audit rows and retry without extra model calls. Execution is deferred to January 2027 by owner decision.
5. Add the employee batch-progress and per-object review surface after the identity boundary is defined; browser walkthrough remains open because desktop hardware is unavailable.
6. Only then select/configure an authoritative production inventory source for real passport/object association. Until selected, production identity remains NOT_CONFIGURED and no READY status may be inferred.
7. Keep B3 XML blocked until the current official Avito residential category contract and media rules are verified. No live Autoload or listing mutation.

The documentation baseline PR #202 head `82f4dd3aba24cfa4ef00cf85436565028595e988` passed automatic CI run #50054393540. This records CI for that exact prior documentation revision; subsequent governance-document edits require their own automatic CI evidence.


## 8. Superior-system replacement gate — mandatory, no sunk-cost bias (2026-12-17)

The team must not defend in-house code merely because it has already been implemented. For every credible external candidate overlapping an existing/planned capability, compare both systems at the same capability boundary.

**Decision:** if a candidate is demonstrably superior against the acceptance contract and passes license, security, privacy, platform-policy and operational gates, the default is to ADOPT / INTEGRATE / MIGRATE. Past engineering effort is a sunk cost and must not be used to justify keeping an inferior solution.

Comparison must include functional fit, architecture, production readiness, test/CI quality, maintenance, security/license, platform compliance, scale/recovery, integration compatibility and total forward cost. Count future migration, integration, operational, regression and training costs—not historical spend.

Do not compare unlike scopes. For example, Avito MCP may be a superior official-API adapter without replacing our property passport, content generation, batch orchestration or provenance model. Adopt the superior boundary and retain only capabilities it does not cover.

If a candidate looks materially better during implementation:
1. Pause expansion only of the overlapping in-house component; safety fixes may continue.
2. Produce a source-backed parity/gap matrix and verify license, tests, releases, dependencies and security.
3. Compare forward cost and migration risk against continuing the current implementation.
4. Recommend adopt/migrate if it wins; otherwise record why it does not.
5. For a material cutover, define adapter, parity tests, data compatibility, staged migration, rollback and owner approval before any destructive/release action.

A candidate's popularity or README is not proof. A failed hard gate means reject/defer and document evidence. A completed in-house implementation is not protected from replacement if the candidate is better. Conversely, do not replace a whole system when the candidate only covers one component.

This is an explicit exception to research freeze: verified superiority is a valid trigger to reopen a decision. Research still ends once the comparative decision is supported.


**Progress update — 2026-12-17, PR #225:** the bounded preparation-stage store and worker now reuse the PR #224 reviewed-draft service and existing batch ledger. The candidate adds migration 0071, database-clock leases, bounded claims, per-item outcomes, stale-worker fencing, durable generation idempotency and stored retry responses. A synthetic processor test covers 100 rows with mixed outcomes and a retry; a separate real PostgreSQL test covers a 100-row preparation batch, lease expiry/reclaim, stale-worker rejection and final status/event reconciliation. Latest candidate SHA `3a76cb1cc0b4e5955b38e1d22934bc49a9951078`; CI is NOT VERIFIED and test/CI execution is PAUSED until 2027-01-01 by owner decision. Run #50059348225 exposed and isolated a literal backslash-n delimiter defect in the synthetic CSV fixture, fixed in `77fb70f58656067fbc810353d5c207b73a5c343f`. Runs #50060038039 and #50060243128 failed without job-step details or downloadable logs. Do not mark the candidate CI VERIFIED until a complete automatic run reports both required jobs successful. PR #225 is Draft/open/unmerged and stacked on PR #224.

**Acceptance boundary:** do not call the 100-object vertical slice complete yet. The combined PostgreSQL + shared-generator acceptance is authored but unexecuted pending January 2027 quota recovery. Employee progress/review UI and browser acceptance remain open. Production identity/passport association remains NOT_CONFIGURED until an authoritative agency inventory contract is selected.


## Owner-directed test and CI pause — 2026-12-17

The owner has confirmed that the repository's available GitHub quota is exhausted and there is no value in launching test workflows until January 2027. Therefore, until **2027-01-01**:

- Do not start or rerun GitHub Actions workflows.
- Do not run the test suite or typecheck as a substitute for CI.
- Do not attempt to bypass quota limits or use alternate accounts/runners.
- Continue implementation, code reading, SQL/migration review, diff review and documentation updates without claiming automated verification.
- Label validation status **PENDING — QUOTA PAUSE**; distinguish this from a code failure and from a successful run.
- Do not merge or release any candidate on the basis of static review alone.

In January 2027, run the combined PostgreSQL 100-object acceptance and full CI against the exact then-current PR #225 head. Any later commit requires fresh exact-SHA evidence. The latest PR #225 head when this pause was recorded is `3a76cb1cc0b4e5955b38e1d22934bc49a9951078`; its combined PostgreSQL worker/generator acceptance has been authored but not executed.
