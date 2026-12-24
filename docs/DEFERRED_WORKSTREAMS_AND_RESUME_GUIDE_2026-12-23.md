# Deferred workstreams and resume guide

**Snapshot date:** 2026-12-23  
**Purpose:** pause non-MVP work without losing implementation, dependency, review, or recovery context.  
**Status:** planning checkpoint; this document does not merge, close, revert, or disable any PR or runtime component.

## 1. Product boundary — what remains the priority

The active product goal is still the owner-directed bulk workflow: prepare 300–500 distinct apartment listings from project/inventory data, generate and quality-check each lot independently, produce a deterministic Avito feed, and ultimately publish through the owner's own authorized Avito account with per-item reconciliation.

The current active delivery chain is:

`PR #379 → PR #380 → PR #392`

- **#379** — inventory intake, durable batch generation, passport/copywriting integration.
- **#380** — read-only Avito MCP runtime and Autoload category/schema access required by feed preparation.
- **#392** — batch XML preview, pinned to approved passport versions and ready/validated generated drafts.

These PRs are the current MVP implementation path. Keep them in focus; do not expand them with unrelated capabilities. PRs remain Draft and unmerged. XML preview is not upload or publication. Actual Autoload submission remains access- and owner-authorization-gated.

This guide does **not** redefine the MVP as a manual-only product and does not supersede the owner decision recorded in `docs/ROADMAP.md` and `docs/MVP_REQUIREMENTS_MAP.md`.

## 2. Explicitly frozen workstreams

Freeze means: preserve the current code, branches, migrations, tests, documentation, and PR history; do not add features, broaden scope, or spend cycles polishing these areas while the MVP chain has blockers. Do not delete branches, close PRs, revert migrations, or merge merely to tidy the queue.

### F1. Avito Conversations ingestion, webhook processing, and synchronization

**Disposition: FROZEN.** Resume only after the core MVP delivery chain has passed its end-to-end acceptance gate, or if a concrete security/data-loss defect blocks the MVP.

Related PRs and exact snapshot heads:

| PR | Branch | Head | Relationship / preserved context |
|---|---|---|---|
| [#381](https://github.com/geelylearning-droid/Avito/pull/381) | `fix/avito-conversation-worker-schema-readiness-2026-12-23` | `68cea1450bbbac87cfc236ac375c9cab10536594` | Independent startup schema guard for message table and `history_complete` |
| [#382](https://github.com/geelylearning-droid/Avito/pull/382) | `fix/avito-worker-profile-id-validation-only-2026-12-23` | `70ce454603eb7535614ff7f76fe3cbb67a7f913e` | Independent validation of optional MCP profile ID before DB/sidecar startup |
| [#383](https://github.com/geelylearning-droid/Avito/pull/383) | `fix/avito-webhook-permanent-event-failures-2026-12-23` | `bc865c0db179b61e14dc90537f8af59a07b5bcb9` | Base for #384; classifies unsupported webhook events as permanent |
| [#384](https://github.com/geelylearning-droid/Avito/pull/384) | `fix/avito-webhook-history-offset-cap-2026-12-23` | `8bcaba6e6866a043399471be36dcda583cf74fd5` | Stacked on #383; explicit dead-letter outcome at Messenger history offset ceiling |
| [#385](https://github.com/geelylearning-droid/Avito/pull/385) | `fix/avito-conversation-history-completeness-preservation-2026-12-23` | `a3399cfb74d0e8ebced404926517f0dd6a2dbebc` | Base for #386; preserves incomplete history and backfills older messages |
| [#386](https://github.com/geelylearning-droid/Avito/pull/386) | `feature/avito-conversation-sync-worker-2026-12-23` | `56998e582d8c1ebb7af755dc6a2ad6b10fec6148` | Stacked on #385; optional periodic read-only sync worker, webhook hardening, lease fencing and cooperative shutdown |

**Dependency graph:**

- #381 — independent, targets `integration/content-studio-mvp-2026-12-22`.
- #382 — independent, targets `integration/content-studio-mvp-2026-12-22`.
- #383 → #384 — review/merge order if ever resumed: #383 first, then #384.
- #385 → #386 — review/merge order if ever resumed: #385 first, then #386.

**What is already present and must not be rebuilt:**

- Conversation storage, encrypted identifier envelopes, inbox persistence and deduplication.
- Webhook ingress/worker and durable retry/dead-letter handling.
- Account-level synchronization state and leases.
- History completeness tracking and older-message backfill.
- Optional periodic read-only sync worker, disabled unless explicitly enabled.
- PostgreSQL integration coverage for duplicate deliveries, crash/retry, account isolation, lease expiry/fencing, and persistence boundaries.

Relevant migration range in the integration line: `0068_avito_conversations.sql` through `0072_avito_conversation_history_completeness.sql`. Confirm the current migration chain before changing it; do not assume the snapshot range is still the latest after future commits.

**Known unresolved design/contract point:** Messenger chat listing has a documented offset ceiling in the currently consulted third-party schema mirror. The current implementation reports partial results rather than claiming full coverage. Do not implement an `item_ids` partition strategy based only on the third-party mirror; confirm the pinned sidecar/provider contract first.

**Resume checklist:**

1. Refresh all six PRs and branch heads; this snapshot is not authority if GitHub has advanced.
2. Re-read current PR bodies and compare the current branch graph; preserve #383→#384 and #385→#386 stacking.
3. Re-run only the relevant CI for the current heads; do not rely on the historical test counts below.
4. Confirm the pinned MCP sidecar tool contract for chat pagination and webhook delivery semantics.
5. Review #381/#382 as small independent guards; then #383→#384; then #385→#386.
6. Keep the worker disabled by default and all operations read-only. No CRM, send-message, mark-read, listing mutation, live Avito calls, or deployment without separate explicit approval.

### F2. CRM integration and identity bridge

**Disposition: FROZEN / NOT STARTED.**

- Do not integrate with the CRM while its schema and product contract are still changing.
- Do not introduce foreign keys, data ownership assumptions, or runtime dependencies on CRM entities.
- Preserve the current standalone Avito Conversations storage and future identity-bridge seam.
- When resumed, first inspect the then-current CRM contract and design a one-way compatibility/identity mapping; do not retrofit assumptions from today's unfinished CRM.

There is no active CRM PR dependency in the MVP chain.

### F3. Conversation intelligence, automatic replies, lead routing, and messaging automation

**Disposition: FROZEN / NOT MVP-BLOCKING.**

- No AI reply generation, outbound messaging, automatic read/mark-read, lead qualification from chat, conversation assignment, or CRM-driven routing.
- No background agent that takes messaging actions.
- Preserve the read-only boundary of the existing Conversations work.
- Resume only after the MVP publication workflow is accepted and the CRM/message permissions and operating rules are explicit.

### F4. Advanced analytics, CPQL dashboards, A/B testing, and autonomous creative optimization

**Disposition: FROZEN / POST-MVP.**

- No new analytics dashboards or broad reporting layer.
- No autonomous A/B experiment orchestration, winner selection, listing rewrite, photo replacement, promotion, or ad-cabinet optimization.
- No budget/bid/promotion execution.
- Preserve existing metric adapters and research, but do not expand them as a parallel product.
- Resume after reliable listing-level publication outcomes and qualified-lead/funnel data exist. CTR alone must not be treated as the optimization objective; lead quality and CPQL require trustworthy outcome data.

### F5. Non-essential Avito statistics and VAS expansion

**Disposition: FROZEN except for a concrete MVP dependency.**

PR #380 is deliberately kept in the active MVP chain because it also supplies the read-only MCP runtime and Autoload category/schema access used by XML preparation. Do not freeze or discard that necessary foundation.

However, do not expand the separate VAS price lookup, statistics synchronization, extra reporting panels, or promotion-related capabilities unless a specific MVP acceptance criterion is blocked by them. If the mixed PR needs further work, first separate the required Autoload/schema slice from non-essential stats/VAS scope rather than growing the PR.

### F6. New discovery/enrichment sources beyond the current supported intake

**Disposition: FROZEN unless required to fix a demonstrated MVP blocker.**

- Do not start another broad search for ЖК discovery providers, scraping sources, or undocumented endpoints.
- Do not add fuzzy document mapping or duplicate existing DOCX/RTF/XLSX intake capabilities.
- Continue to use owner-supplied materials and already-supported input paths; keep unsupported or ambiguous facts explicit.
- Any new source must have a proven legal/technical access basis, clear ЖК-level identity, source provenance, and a concrete acceptance need before implementation.

This preserves prior decisions around name-only ЖК discovery and robots/permission boundaries. Re-read the relevant source audit before resuming.

## 3. Work that must NOT be frozen

The following are active MVP work, not optional side quests:

| Work | Current PR / evidence | Required outcome |
|---|---|---|
| Core inventory + batch generation + passport/copy handoff | [#379](https://github.com/geelylearning-droid/Avito/pull/379), head `a41afbebaece2c7c80e980b249132328591afaea` | One durable, resumable 1–500-lot workflow with no cross-lot fact leakage |
| Read-only Avito MCP and Autoload category/schema foundation | [#380](https://github.com/geelylearning-droid/Avito/pull/380), head `b5468e2a5a2425b0e4618c74a5d507967e67df3e` | Reuse the pinned MCP runtime and exact category contract; no invented defaults |
| Batch XML preview and export-readiness checks | [#392](https://github.com/geelylearning-droid/Avito/pull/392), head `bc0d1321f5cb5041a5bd87de6ac96109532dfcca` | Deterministic fail-closed XML preview tied to the exact approved passport and generated drafts |
| Listing copy quality and owner-selected lead magnet | Existing copywriter, skills, acceptance and benchmark code in #379 integration line | Strong fact-grounded listing, explicit CTA and owner-selected concrete lead magnet; no fabricated facts/offers |
| MVP end-to-end acceptance | Existing acceptance docs and tests | Prove the owner journey and identify real blockers; do not substitute unit-test count for operator acceptance |

**Active PR chain at this snapshot:**

- #379 targets `main`.
- #380 targets the #379 integration branch `integration/content-studio-mvp-2026-12-22`.
- #392 targets the #380 branch `integration/mcp-runtime-vas-cutover-2026-12-23`.

Review the current GitHub base/head relationships before any merge or rebase; do not assume these exact relationships remain unchanged.

## 4. Safety and operating rules during the freeze

- No PR is merged or closed merely because its workstream is frozen.
- No branch is deleted, rebased, force-pushed, or rewritten as cleanup.
- No Render usage, new hosting/service/database, paid cloud resource, or deployment.
- No live Avito account calls, feed upload/publication, outbound messages, paid promotion, or account mutation without explicit owner approval.
- No CRM integration or dependency.
- No browser automation or Android/WebView automation without explicit permission.
- Security/data-loss fixes that directly threaten the active MVP may be handled as exceptions; document why the exception is necessary and keep the change minimal.
- Keep the existing PRs Draft until the relevant acceptance and review criteria are met.

## 5. How to resume without rediscovering the project

When the owner asks to resume a frozen workstream:

1. Read this document first.
2. Read `docs/ROADMAP.md`, `docs/MVP_REQUIREMENTS_MAP.md`, and the relevant current acceptance/source-audit document.
3. Fetch the live PR metadata, branch heads, changed-file lists, latest CI and review comments. Treat all SHAs in this document as a historical checkpoint, not necessarily current.
4. Compare the current branch with the recorded SHA; identify commits added since the snapshot and any changed dependencies.
5. Read the PR body and relevant source/tests before changing code. Reuse the existing implementation; do not recreate it.
6. State the concrete user outcome, remaining gap, smallest change, and targeted acceptance test before implementation.
7. Keep the work in its existing PR/branch chain where safe. If the branch has materially drifted, explain the recovery plan before changing it.
8. Update this document with the new checkpoint (date, PR/branch/head, status, CI, unresolved risks) when the workstream is paused again.

## 6. Snapshot limitations

This document records the GitHub state observed on 2026-12-23. It does not claim that the listed PR heads are current forever, that CI evidence proves browser/operator acceptance, or that read-only XML preview proves Avito acceptance/publication. Always refresh live repository state before resuming.
