# Content Studio — delivery roadmap and execution plan

**Status date:** 2026-12-16  
**Document role:** operational delivery plan. The strategic architecture and evidence gates remain in [ROADMAP.md](ROADMAP.md); this document translates them into an ordered engineering programme.

## 1. Product outcome

Build an agency intelligence layer for real-estate listings that turns verified property information into high-quality listing content, helps operators prepare publication packages, and later measures which changes improve qualified leads and contribution margin.

The system is not a generic copywriter and must not duplicate Avito-native analytics. It must distinguish:

- **Facts:** property claims supported by evidence and an auditable review.
- **Hypotheses:** editorial or market ideas that may be worth testing.
- **Observed results:** measured outcomes with known source, time window, completeness and attribution.
- **Causal evidence:** results from a valid controlled experiment; not inferred from frequency or simple before/after changes.

Unknown or incomplete data must remain unknown, not become zero or a confident recommendation.

## 2. Product structure

### A. Publication Studio
Passport upload → extraction → conflict/missing-field review → Property Knowledge Profile (PKP) → fact verification → title/description generation → photo selection → final human preflight → publication-ready package.

The current scope ends at a reviewed draft/package. No Avito publishing or listing mutation is enabled.

### B. Listing Intelligence
Future analysis of the agency's own listings: platform metrics, listing lifecycle, contact conversion, lead quality, cost per qualified lead, deal outcomes and economics. Reuse platform-provided metrics through permitted official interfaces rather than recreating Avito analytics.

### C. Competitive Intelligence
Separate research workspace for comparable listings and market segments: titles, descriptions, semantic coverage, hooks, CTAs, photos and observable promotion signals. Competitor frequency is descriptive evidence only; it is not proof of conversion or effectiveness.

### D. Experiment & Learning Engine
Hypothesis registry, control/test variants, assignment and exposure evidence, measurement windows, sample sufficiency, outcome reconciliation and learning records. No winner or causal lift may be claimed without valid delivery and outcome evidence.

### Shared platform capabilities
Property Knowledge Profile; Fact Verification; provenance/source registry; immutable review and generation audit; employee authentication and property grants; content/media versioning; PostgreSQL persistence; API boundaries; observability; backups and restore; CI and test fixtures.

## 3. Repository inventory and boundaries

| Repository | Verified role | Current decision |
|---|---|---|
| `geelylearning-droid/Avito` (private) | Main application repository: TypeScript server, UI, PostgreSQL migrations, domain/application modules, tests, CI and product documentation | Continue as the canonical implementation repository |
| Other repositories mentioned in earlier discussions | Exact repository names and their roles could not be independently recovered from the currently available GitHub/retrieval context | Inventory is OPEN. Do not invent names, duplicate code, connect repositories or split modules until each repository is identified and audited |

Before adding another repository to the programme, record: exact owner/name and URL; visibility and access; purpose; default branch; language/runtime; deployment and data ownership; dependencies; overlap with Avito; maintenance state; security/secret exposure; CI status; proposed keep/integrate/archive decision.

**Repository strategy:** keep a modular monolith in `geelylearning-droid/Avito` for now. Split a service or package into another repository only when there is a demonstrated independent deployment/security boundary, separate ownership/release cadence, or reusable product need. Do not split merely to create more repositories.

GitHub is the canonical home for source, architecture, decisions, migrations, tests and delivery status. Notion is a fallback for ChatGPT work that exceeds file/analysis limits or when GitHub operations are unavailable; do not maintain competing copies of the same living specification.

## 4. Current implementation baseline

### Stacked pull requests — all still open and unmerged

| PR | Branch | Base | Scope | State |
|---|---|---|---|---|
| [#176](https://github.com/geelylearning-droid/Avito/pull/176) | `feat/photo-upload-storage-p0` | `main` | Photo storage/ordering and passport import foundation | Open, non-draft |
| [#177](https://github.com/geelylearning-droid/Avito/pull/177) | `feat/property-knowledge-profile-p0` | PR #176 branch | PKP, evidence/provenance, fact review and verification gate | Open, Draft |
| [#179](https://github.com/geelylearning-droid/Avito/pull/179) | `feat/pkp-employee-review-auth-p0` | PR #177 branch | Employee auth, property grants, PKP review UI/routes, passport-property binding and append-only passport review audit | Open, Draft |
| [#181](https://github.com/geelylearning-droid/Avito/pull/181) | `test/photo-upload-http-lifecycle-p0` | PR #176 branch | Own-photo HTTP lifecycle integration suite and local Vision stub | Open, Draft; CI passed |

Automated CI for the current PR heads was checked on 2026-12-16:

- PR #176 head `9f52a04929a011fb4cf74c72af5a64972725a91a`: run `49652420254` — success.
- PR #177 head `984cfefa70427e2aaf60e565f165d0efb0a8c5d7`: run `49763115443` — success.
- PR #179 head `b1435a263b0500dbfafb8bccb3496cf064f246f8`: run `49778308701` — success, including typecheck, tests and isolated media backup/restore drill.


**Follow-up after the PR #176 audit (2026-12-16):**
- PR #176 remediation baseline `3151a741b7c723bd45a42e9f583f991f8cfa62a8`; CI run `49783989656` passed (typecheck, 824 tests, isolated restore drill). Latest PR #176 branch HEAD after the gallery-position fix: `ed6674f32d96400ec84e80f776cc3cd4192f3e5f`.
- PR #176 CI now accepts pull requests targeting `main`, `feat/**` and `test/**`; push CI remains restricted to `main`.
- PR #179 adds migration `0065_passport_document_review_audit.sql` and atomic append-only employee review history. Latest HEAD `74ce499381c9b8ee419f13ea021ed333c9618ae7`; automatic CI run `49787779338` passed repository-sanity, TypeScript, 859 tests (0 failed/skipped) and isolated media backup/restore.
- PR #181 adds the full own-photo HTTP lifecycle suite, local Vision stub, gallery property-isolation and upload-limit checks. Exact HEAD `06443f62e54aa83aebbd3c61ebcb02fafbb96cda`; automatic CI run `49788295529` passed typecheck, 824 tests (0 failed/skipped), the photo lifecycle integration test and isolated media backup/restore.
- The first PR #181 CI run found that a second upload batch reused position 1. The upload transaction now locks the property row and appends after the current maximum position. The test glob was also quoted so Node discovers both root and nested test files.
- PR #176, #177, #179 and #181 remain open and unmerged. No manual workflow reruns.
- **Branch ancestry blocker found during follow-up:** PR #177 was forked from PR #176 at `9f52a04929a011fb4cf74c72af5a64972725a91a`; PR #176 has since advanced to `ed6674f32d96400ec84e80f776cc3cd4192f3e5f`. Compare reports PR #177 is 10 commits behind and the branches diverged. PR #179 is based on PR #177 and inherits that older foundation. PR #181 was forked at PR #176 HEAD `3151a741b7c723bd45a42e9f583f991f8cfa62a8` and is 2 commits behind current PR #176.
- The individual CI results are valid only for their exact tested heads; they do not prove the latest combined stack. Synchronize/rebase dependent branches and run final CI on the integrated chain before merge or production-readiness claims. No force-push or branch rewrite was performed.
A green CI run validates the tested code paths; it does not prove production deployment, external account connectivity, live data quality or business impact. No PR is merged by this document. Merge/rebase decisions remain explicit owner decisions. PR #176 must not be modified as part of work on PR #177/#179 without a separate reason and approval.

### Known boundaries that remain

- Avito and CRM are not connected. Do not connect them until the owner explicitly authorizes that phase and supplies the permitted access/data.
- No automatic publication or listing mutation.
- Server remains loopback-only; network deployment hardening, HTTPS termination and Secure-cookie configuration are not claimed complete.
- Non-admin draft generation remains blocked. It must not be enabled until property-scoped authorization and immutable generation audit are implemented.
- Historical passport rows without valid property binding remain preserved but require controlled reconciliation before property-scoped access.
- Passport extraction review is not the same as PKP fact confirmation. Facts remain pending until individually verified with acceptable evidence.
- Scanned PDFs without a text layer are not currently covered by OCR.

## 5. Ordered delivery programme

The order below is the implementation critical path. Future work can be designed in parallel, but implementation must respect dependencies and exit gates.

### Stage 0 — Repository and product baseline
**Status: PARTIAL; continue as an audit, not a rewrite.**

Actions:
1. Complete repository inventory, including the additional repositories once their exact URLs/names are available.
2. Map each existing document/module to the product domains in section 2.
3. Identify duplicate or conflicting specifications and designate one canonical document per domain.
4. Record PR dependencies, migration order, CI state and known production limitations.
5. Establish a single delivery board/issue sequence in the canonical repository.

Exit criteria:
- Every repository has an explicit keep/integrate/archive decision.
- Every active module has an owner domain and a source-of-truth document.
- No unexplained duplicate implementation or conflicting active contract remains.

### Stage 1 — Security and persistence foundation
**Status: CODE IMPLEMENTED IN PR STACK; review and owner-controlled integration remain.**

Order:
1. Review PR #176 storage, upload validation, property linkage, migration sequence `0055–0060`, persistent media volume and backup/restore.
2. Review PR #177 PKP schema, atomic facts, evidence provenance, conflicts, freshness, append-only review audit and draft claim gate.
3. Review PR #179 authentication, session/CSRF handling, role checks, explicit property grants, property-scoped reads, passport binding and legacy API guards.
4. Reconcile historical unbound passport records through a controlled process; never silently attach them to a guessed property.
5. Keep loopback-only deployment until a separate network security/deployment review is complete.

Exit criteria:
- CI is green on the exact proposed heads.
- Migrations apply in order on a clean isolated database.
- Negative authorization tests prove anonymous, cross-property, revoked-grant and CSRF failure paths.
- Backup and restore includes both database metadata and media files.
- No employee identity or property scope is accepted from untrusted client input.

### Stage 2 — Complete the employee fact-review and draft workflow
**Status: NEXT CRITICAL IMPLEMENTATION SLICE.**

Actions:
1. Add property-scoped draft generation for reviewer role only after resolving the property from the persisted passport/listing server-side.
2. Require an active session, explicit property grant, role permission, same-origin and CSRF validation.
3. Require every requested claim to pass PKP fact verification for that exact property.
4. Add immutable generation audit: actor, property, passport/document and version, requested claims, verification decisions/reasons, model/prompt version, generated result hash and timestamp.
5. Make the audit write and generation authorization atomic enough that a failed audit cannot leave an unaudited generated draft available.
6. Add tests for anonymous access, missing CSRF, no/revoked grant, cross-property passport/claim, spoofed reviewer identity, missing audit, pending/rejected/stale/conflicting facts and successful eligible generation.

Exit criteria:
- An authorized employee can generate a draft only from verified facts belonging to the selected property.
- Every generation can be reconstructed from immutable audit evidence.
- Unauthorized and ambiguous requests fail closed.

### Stage 3 — Passport-to-PKP end-to-end reliability
**Status: PARTIAL; build on existing import and verification modules.**

Actions:
1. Standardize passport field extraction into typed candidates with source location/page/table evidence.
2. Preserve all conflicting candidates; never silently select the first value.
3. Report missing, ambiguous, stale and contradictory fields in a clear review queue.
4. Keep extraction approval separate from fact approval.
5. Support repeatable import/idempotency and correction history.
6. Add a synthetic acceptance suite covering DOCX, text PDF, tables, free text, incomplete passports, conflicting facts, changed values and cross-property isolation.
7. Consider OCR only as a separate scoped capability with confidence thresholds and human verification; do not imply scanned PDF support before it exists.

Exit criteria:
- The same passport produces deterministic candidates and provenance.
- Every fact has property scope, source, status, evidence and review history.
- Corrections create traceable history rather than overwriting evidence.
- A complete synthetic passport can move through extraction, fact review and verified PKP without bypasses.

### Stage 4 — Description Intelligence and content generation
**Status: EXISTING PARTIAL CAPABILITIES; consolidate against verified PKP.**

Actions:
1. Make PKP the only authoritative fact input to generation.
2. Implement/complete semantic clusters tied to property facts and buyer intent.
3. Generate multiple editorial angles only when supported by facts; explain the rationale as a hypothesis.
4. Run checks for factual consistency, numeric claims, clarity, specificity, readability, hook, one clear CTA and compliance.
5. Treat lead magnets as optional and only offer a real, deliverable asset.
6. Apply `Пиши, сокращай`: useful information first, concrete wording, no filler or misleading hype.
7. Keep competitor observations separate from facts and do not automatically copy common phrases.
8. Save variants as immutable content versions; manual edits create a new review-required version.
9. Show unresolved questions and "данных недостаточно" where evidence or sample size is insufficient.

Exit criteria:
- A verified synthetic property passport produces a fact-grounded title and full description.
- Unsupported claims are blocked or clearly marked for review.
- Every version has provenance, author/actor, timestamp and review status.
- Offline quality scores are not presented as measured conversion or ranking lift.

### Stage 5 — Publication Studio operator experience
**Status: PARTIAL UI EXISTS; consolidate after security and generation gates.**

Actions:
1. Provide a property workbench with accessible properties and passport history.
2. Show extraction candidates, conflicts, evidence and PKP review status.
3. Provide a generation panel with explainable alternatives and editable output.
4. Add photo library, cover selection, order and media quality feedback.
5. Add a final preflight checklist and downloadable/copyable publication package.
6. Keep final publication approval human-controlled; no Avito posting action in current scope.

Exit criteria:
- An employee can complete the entire preparation workflow for an authorized property without admin-only workarounds.
- The interface never hides unresolved fact or permission failures.
- The output is a publication-ready package, not a claim that the listing has been published.

### Stage 6 — Photo Intelligence
**Status: STORAGE/UPLOAD AND INITIAL ANALYSIS EXIST IN PR #176; performance learning is future work.**

Actions:
1. Validate media durability, metadata, ordering and cover selection.
2. Add technical quality checks: resolution, blur, exposure, duplicates, watermarks and room/scene classification where supported.
3. Provide explainable cover and gallery-order recommendations as hypotheses.
4. Compare visual patterns only within comparable property segments.
5. Later connect image variants to valid listing/time-window metrics and controlled experiments, after permitted data is available.

Exit criteria:
- Photo recommendations are reproducible and traceable to the exact image/version.
- No CTR or conversion claim is made from model opinion alone.

### Stage 7 — Competitive Intelligence
**Status: DOCUMENTED DOMAIN; separate research workflow to be implemented/validated.**

Actions:
1. Define lawful source policy, collection limits, source timestamps and provenance.
2. Segment comparable listings before analysis (geography, property type, price, rooms, area, class/complex and lifecycle where available).
3. Analyze titles, description structure, semantic clusters, specificity, hooks, CTAs, photo patterns and observable promotion labels.
4. Separate frequency, expert interpretation and measured effectiveness into distinct evidence classes.
5. Store sample size and uncertainty; small samples must return "данных недостаточно".
6. Publish research reports and candidate hypotheses; do not inject competitor wording directly into an individual listing without fact validation and operator review.

Exit criteria:
- Every finding identifies segment, sample, source and observation window.
- Competitor data never becomes a property fact.
- No competitor views, leads, conversion or spend are invented.

### Stage 8 — Listing Intelligence and data contracts
**Status: SIGNIFICANT DESIGN/BACKEND WORK EXISTS IN THE WIDER ROADMAP; LIVE VALIDATION BLOCKED BY OWNER'S NO-INTEGRATION DECISION.**

Actions after explicit authorization only:
1. Verify official Avito capabilities and account scopes; reuse Avito-native descriptive metrics.
2. Verify the agency's authoritative property inventory and lifecycle source.
3. Verify CRM export/connector semantics, stable contact IDs, lead-stage history and deal/margin completeness.
4. Define freshness, completeness, attribution and reconciliation watermarks.
5. Join listing exposure intervals to originating CRM contacts and mature deal outcomes without guessing.
6. Build read-only listing and portfolio views with coverage and uncertainty displayed.

Exit criteria:
- Source ownership and account scope are verified.
- Platform spend and CRM/accounting records reconcile.
- Unknown or incomplete attribution blocks economic claims.
- No Avito-native analytics are duplicated without a clear agency-specific value layer.

### Stage 9 — Experiment & Learning Engine
**Status: INFRASTRUCTURE/DESIGN EXISTS; causal evidence remains gated.**

Actions:
1. Register a hypothesis, experimental unit, control, variant, assignment and exposure.
2. Verify that the channel actually delivered the intended variant; internal assignment alone is not delivery proof.
3. Predefine primary metric, guardrails, sample/power requirement and measurement window.
4. Avoid changing title, description, photo, price and promotion simultaneously when the aim is to isolate one effect.
5. Use comparable cohorts and preserve price, promotion, property and lifecycle context.
6. Reconcile arm-specific CRM contacts, qualified leads, deals and margin before claiming financial impact.
7. Keep insufficient, immature or unlinked results as unknown; do not crown a winner on views alone.

Exit criteria:
- Delivery, sample sufficiency and outcome completeness are independently verified.
- Causal claims match the actual experimental design.
- Financial lift is based on reconciled contribution margin, not just upper-funnel metrics.

### Stage 10 — Unit economics and optimization
**Status: DECISION MODEL AND CONTRACTS EXIST IN PART; LIVE ACCOUNT VALIDATION NOT AUTHORIZED.**

Actions after the data gates pass:
1. Calculate qualified-lead cost, deal acquisition cost, contribution margin and ROI/ROMI with explicit denominators and windows.
2. Rank listings and actions by incremental contribution per invested ruble.
3. Estimate marginal promotion return only from valid causal dose evidence, not average ROMI alone.
4. Add budget scenarios, constraints, approval and audit.
5. Keep recommendations read-only until a separately approved execution pilot.

Exit criteria:
- Recommendations reconcile to source data and agency economics.
- Incremental value is distinguishable from correlation.
- Every financial recommendation carries evidence, uncertainty, cost, risk and rollback/approval requirements.

### Stage 11 — Authorized integrations and bounded execution
**Status: NOT OPEN.**

Only after explicit owner authorization:
1. Connect permitted official data sources in read-only mode first.
2. Validate coverage, freshness and reconciliation.
3. Add human-approved mutations only after capability, policy, rollback and financial limits are verified.
4. Keep autonomy disabled until a measured, reversible pilot proves incremental value.

Exit criteria:
- Exact account scopes and allowed operations are documented.
- Human approval, audit, idempotency, limits, circuit breaker and recovery are tested.
- No bypass of platform moderation or access controls.

## 6. Dependency map

```text
Repository inventory
        |
Security + persistence foundation (PR #176 -> #177 -> #179)
        |
Property-scoped employee review + generation audit
        |
Passport extraction -> PKP -> verified facts
        |
Description Intelligence -> versioned draft
        |
Publication Studio workbench <---- Photo Intelligence
        |
Competitive Intelligence (separate evidence/hypothesis stream)
        |
[explicit owner authorization]
        |
Avito read-only + CRM/property source validation
        |
Listing Intelligence + reconciled outcomes
        |
Verified experiment delivery + mature outcomes
        |
Unit economics -> recommendations -> approved execution
```

Competitive research can be developed alongside the publication workflow after the shared evidence/source contracts are stable. Live performance learning cannot be treated as complete until permitted real data and attribution are available.

## 7. Engineering operating rules

- One critical-path feature at a time; avoid broad parallel rewrites.
- Each PR should have a narrow scope, explicit dependency/base, migration impact, test plan, rollback considerations and acceptance criteria.
- For stacked PRs, validate the full chain and exact head SHAs. Do not merge a child before its base is integrated.
- Do not merge PRs, rerun workflows manually, change PR #176, or enable Avito/CRM integrations without explicit owner approval.
- Automatic CI on push/PR is expected. A running test is not a passing test; empty workflow results are not success.
- Use synthetic fixtures when real data is unavailable and label them as synthetic.
- Tests must validate user-visible capabilities and security boundaries, not exist as work for its own sake.
- No production readiness claim from unit tests alone. Distinguish code implemented, CI validated, isolated integration tested, live source verified, shadow-proven and business impact measured.
- Do not store credentials, tokens, personal data or production exports in documentation or fixtures.
- Prefer a simple modular monolith until a real deployment/ownership boundary justifies repository separation.

## 8. Immediate next actions

1. **Resolve stacked branch ancestry first.** PR #177 must be synchronized/rebased onto the latest PR #176 head `ed6674f32d96400ec84e80f776cc3cd4192f3e5f`; inspect conflicts in `.github/workflows/ci.yml` and `scripts/content-studio-server.ts` rather than force-pushing.
2. **Carry dependent work forward.** Rebase/synchronize PR #179 on the updated PR #177 branch and PR #181 on the latest PR #176 branch. Preserve the existing review/audit and HTTP lifecycle changes.
3. **Run automatic CI on the exact updated heads.** Require repository sanity, typecheck, complete test discovery, integration suites and media backup/restore where applicable. Do not manually rerun workflows.
4. **Perform one combined synthetic acceptance run:** passport upload → extraction review → PKP fact import → per-fact review → authorized draft generation → immutable audit/history → own-photo upload/gallery lifecycle. Validate property isolation, CSRF, reviewer identity and failure compensation.
5. **Complete security review before widening capabilities.** Keep non-admin draft generation disabled until property-scoped authorization and immutable generation audit are verified on the synchronized chain. Keep loopback-only deployment until HTTPS/Secure-cookie hardening is complete.
6. **Only after the combined chain is green and reviewed**, prepare sequential integration PRs. Merging remains an explicit owner decision; do not merge automatically.
7. In parallel, complete the exact repository inventory. Do not create or split repositories until their roles are known.

Current tooling limitation: the connected GitHub operations available in this workflow do not expose a safe branch-rebase/update-branch action. No branch rewrite has been attempted. If that operation remains unavailable, perform the rebase in a trusted local Git environment with repository write access, preserve the current heads as recovery refs, and push with lease protection; then return to automatic CI validation.

## 9. Definition of done for each stage

A stage is done only when all applicable conditions are met:

- user-visible capability works in its intended role and property scope;
- source/evidence and uncertainty are visible;
- authorization and failure paths are tested;
- data persistence and migrations are verified in an isolated environment;
- CI passes on the exact proposed commit;
- docs and runbooks match implementation;
- unresolved external dependencies are explicitly listed;
- no unapproved integration, publication or financial action is performed.


## 10. Branch integration update — 2026-12-16 (latest)

**PR #183 — synchronized and full-suite green.** Current head `dca83c909e18a9ad0271497cf245bf9525aa5cec`, based on current #179 `765b9e1...`; 21 commits ahead / 0 behind. Automatic run `49799789403` validated the same tree: 860 tests passed, 0 failed; typecheck and repository-sanity passed. PR remains Draft and unmerged.

**Photo test decision:** PR #183 already includes the meaningful #181 lifecycle coverage plus authentication, CSRF, role and property-grant checks. Do not copy #181's older unauthenticated route test or duplicate server fixes.

**Remaining integration gate:** PR #177 remains diverged from #176 (71 ahead / 10 behind), mergeable=false. Four shared paths need manual reconciliation. PR #179 builds PKP and employee auth on #177; PR #183 adds secure photo lifecycle on #179. None of these yet contains all ten latest #176 media-storage/reconciliation commits in one validated branch. A dedicated unified integration branch is still required.

Current branch gates:
- **PR #176** — photo-storage baseline, exact-head CI passed.
- **PR #177** — PKP branch, isolated CI passed, but branch conflict/integration unresolved.
- **PR #179** — selected employee-auth/passport-audit branch; current HEAD `765b9e1...`, exact-head CI passed.
- **PR #181** — older standalone photo lifecycle suite; retain as reference, no unique coverage requiring port identified.
- **PR #183** — secure photo routes and lifecycle; synchronized with #179 and full suite green (860/860).
- **PR #178** — alternative trusted-proxy HMAC design; do not combine with #179.
- **PR #180** — roadmap/audit documentation; latest documentation CI is being checked.

Next order: create/review a unified integration branch that combines current #176 media storage + reconciliation, #177 PKP fact/evidence core, #179 employee auth/audit and #183 secure photo routes → validate migrations 0055–0065 → run the combined synthetic acceptance flow (passport → PKP review → auth/grants → draft fact gate → photo lifecycle → reconciliation → backup/restore). Do not merge any PR before that evidence exists.

See `docs/audits/PR176_REVIEW_2026-12-16.md` §§11–16 for commit IDs, CI evidence and the coverage comparison.

No PR merge, force-push, manual workflow rerun, Avito integration or CRM integration has been performed.
