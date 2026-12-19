# Development method — canonical project operating policy

**Status: mandatory. Effective: 2026-12-19.**  
This document is the single source of truth for how work is selected, implemented, verified and delivered in this repository. It applies to all future product, engineering, test, documentation and maintenance work.

## 1. Non-negotiable objective

Optimize for the fastest reliable path to a usable Content Studio MVP. Progress is measured by completed, coherent operator scenarios—not commits, pull requests, changed lines, endpoints, tests, or activity.

The owner provides product direction and evaluates outcomes. Do not turn the owner into a developer, tester, infrastructure operator, or experiment analyst. Do not require local commands, a workstation, paid/trial hosting, secrets, live accounts, or manual technical setup.

## 2. Mandatory work cycle

1. **Orient once.** Read `docs/PROJECT_CONTEXT.md` first, then the current `docs/ROADMAP.md`; inspect the latest main head and CI state. Open architecture or specialist documents only when the selected scenario requires them. Do not read the full docs directory, chronological evidence logs or archive by default. Reuse existing code and decisions; do not rediscover the same context in multiple small cycles.
2. **Choose one valuable scenario.** Select the highest-value unfinished part of the canonical passport-backed NEW_BUILD journey. State the operator outcome and completion criteria before editing.
3. **Trace the complete path.** Inspect the relevant UI → API → domain/application rules → persistence/version lineage → review/approval/export path. Identify the root cause and all directly related changes before patching.
4. **Batch the whole scenario.** Implement related code, focused regression coverage, and necessary architecture/roadmap/audit updates together. Prefer one reviewable logical commit directly on main. Do not create a series of commits for fragments that are only useful together.
5. **Review the complete diff.** Check scope, data lineage, stale-state behavior, security-sensitive boundaries, accidental duplication and consistency with architecture. Do not widen scope to unrelated cleanup.
6. **Verify once per coherent package.** Run relevant existing CI checks after the package is assembled. Add or run a narrower check earlier only when it materially reduces risk or shortens diagnosis. If CI fails, inspect the failing job/log, fix the root cause in the same package and rerun only checks needed to establish the result. Never report queued, running, cancelled or failed checks as passing.
7. **Record evidence and continue.** Update the relevant roadmap/acceptance record with what changed and what the evidence proves. Explicitly label runtime/browser/database/live-model/business acceptance that remains unverified. Then choose the next scenario without asking the owner to perform technical steps.

## 3. Delivery and repository rules

- **Default delivery target: main.** Work directly on the existing main branch using available GitHub tooling. Do not create parallel branches or PRs for routine work. If the branch head changes during a write, stop, refresh the head and reconcile; never overwrite another commit or force-push to bypass a conflict.
- **One logical package, one logical commit** whenever practical. A package may touch multiple files and documentation. Split only when changes are independently useful, independently verifiable, or required by a platform/tooling limit.
- **No speculative scaffolding.** Do not add a new subsystem, abstraction, evaluator, status layer, generator, critic, workflow, dashboard or integration when an existing capability can be completed.
- **No test theatre.** Tests exist to protect meaningful behavior or prevent a demonstrated/high-impact regression. Do not add tests solely to increase counts and do not run the entire suite repeatedly without a diagnostic reason.
- **CI is a quality gate, not the goal.** Do not optimize for green badges at the expense of product completeness. A passing CI proves only the checks it actually ran.
- **No owner-side technical burden.** Never ask the owner to run local commands, provision PostgreSQL, configure hosting, obtain credentials, or perform technical acceptance. Keep blocked acceptance visible as deferred work and proceed with repository-verifiable tasks.
- **No unapproved spend or live actions.** No live OpenAI requests/API cost, paid hosting, Avito/CRM account access, external publication or autonomous execution without explicit approval.
- **Protect MVP focus.** Do not expand CRM, ROMI/analytics, budget optimization, publishing automation, hosting, or other secondary scope until the canonical Content Studio workflow is coherent, unless the owner explicitly reprioritizes it.

## 4. Quality constraints that batching must never weaken

Keep proportionate, risk-based protection for:
- exact passport, lot, construction-stage and content-version lineage;
- fact provenance, freshness, scope and applicability; no invented facts or cross-lot leakage;
- stale request/state isolation and immutable successor versions;
- preservation of structured characteristics through edit, history and export;
- fail-closed acceptance and compliance blockers;
- separation of automated checks from the manager's decision;
- no export/publication eligibility for unsaved, stale or unreviewed content;
- security, secrets and authorization boundaries.

When these risks are touched, focused regression tests are required. Do not trade these controls for fewer CI minutes or fewer commits.

## 5. Definition of done

A work package is done only when:
- the operator outcome and completion criteria are met across all relevant layers;
- the full diff has been reviewed for scope and lineage;
- proportionate regression checks and relevant CI have a truthful recorded result;
- docs/roadmap reflect implementation and remaining limitations;
- no unsupported claim is made about browser usability, live data, model quality, publication readiness or business impact.

A UI control, endpoint, isolated unit test, synthetic demo, passing CI job or commit is not by itself a completed operator scenario.

## 6. Precedence and change control

This policy supersedes older or conflicting repository guidance about routine branch-per-change, mandatory PRs, fragmented commits, test-count progress or owner-operated verification. In particular, older instructions in CONTRIBUTING.md must not override this document.

The owner may change product priorities or explicitly approve an exception. Otherwise, do not silently revert to the old workflow. Any proposed permanent change to this method must be documented here and reflected in docs/ROADMAP.md, docs/ARCHITECTURE.md and CONTRIBUTING.md in the same logical delivery.

## 7. Standard cycle summary

roadmap + latest main/CI → one high-value operator scenario → trace full path → batch implementation/tests/docs → review diff → relevant CI → record evidence → next scenario

**Success metric:** importance and number of operator scenarios completed with honest evidence—not commit/PR/test volume.
