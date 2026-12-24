# Development method — canonical project operating policy

**Status: mandatory. Effective: 2026-12-19.**  
This document is the single source of truth for how work is selected, implemented, verified and delivered in this repository. It applies to all future product, engineering, test, documentation and maintenance work.

## 1. Non-negotiable objective

Optimize for the fastest reliable path to a usable Content Studio MVP. Progress is measured by completed, coherent operator scenarios—not commits, pull requests, changed lines, endpoints, tests, or activity.

The owner provides product direction and evaluates outcomes. Do not turn the owner into a developer, tester, infrastructure operator, or experiment analyst. Do not require local commands, a workstation, paid/trial hosting, secrets, live accounts, or manual technical setup.

## 2. Mandatory work cycle

1. **Orient once.** Read `docs/PROJECT_CONTEXT.md` first, then the current `docs/ROADMAP.md`; inspect the latest main head and CI state. Open architecture or specialist documents only when the selected scenario requires them. Do not read the full docs directory, chronological evidence logs or archive by default. Reuse existing code and decisions; do not rediscover the same context in multiple small cycles.
2. **Choose one valuable scenario.** Select the highest-value unfinished part of the canonical passport-backed NEW_BUILD journey. State the operator outcome and completion criteria before editing.
3. **Trace the complete path.** Inspect the relevant UI → API → domain/application rules → persistence/version lineage → save/export path. Identify the root cause and all directly related changes before patching.
4. **Batch the whole scenario.** Implement related code, focused regression coverage, and necessary architecture/roadmap/audit updates together. Prefer one reviewable logical commit directly on main. Do not create a series of commits for fragments that are only useful together.
5. **Review the complete diff.** Check scope, data lineage, stale-state behavior, security-sensitive boundaries, accidental duplication and consistency with architecture. Do not widen scope to unrelated cleanup.
6. **Verify once per coherent package.** Run relevant existing CI checks after the package is assembled. Add or run a narrower check earlier only when it materially reduces risk or shortens diagnosis. If CI fails, inspect the failing job/log, fix the root cause in the same package and rerun only checks needed to establish the result. Never report queued, running, cancelled or failed checks as passing.
7. **Record evidence and continue.** Update the relevant roadmap/acceptance record with what changed and what the evidence proves. Explicitly label runtime/browser/database/live-model/business acceptance that remains unverified. Then choose the next scenario without asking the owner to perform technical steps.

## 3. Resource-efficient execution

Efficiency means removing repeated work and avoidable tool calls, not weakening product safeguards or reducing necessary verification.

**Owner-confirmed operating contract — 2026-12-20:** optimize for a working, high-quality listing journey, not coding activity or an arbitrary token/time target. Every package must remove a demonstrated operator obstacle, complete a necessary transition, or protect a high-impact data/security boundary. Prefer the smallest complete change using existing capabilities. Do not add speculative features, duplicate subsystems, broad refactors or extra tests without a concrete risk or product outcome. Batch related work, verify the assembled package once, and report one concise evidence-based result. Reduce waste by eliminating repeated discovery, unchanged CI polling, fragmented commits and narration—not by skipping reasoning, necessary regression coverage or risk-based safeguards.

- **Read once, reuse within the cycle.** Fetch the project entry points, current main/CI state and only the files needed for the selected scenario. Reuse retrieved file contents and line ranges; do not fetch the same unchanged file again to rediscover information already in context. Re-fetch only after a relevant write, a changed head, or when missing context could change the decision.
- **Batch independent reads.** Prefer one grouped request for the relevant files, metadata or workflow states over many serial calls. Use targeted ranges/search when the full file is unnecessary; fetch the full file when editing it or when surrounding contracts matter.
- **Complete discovery before writing.** Trace the end-to-end contract and identify all directly related changes before the first repository write. Check edit anchors and expected file versions before creating the commit. Do not make a speculative partial commit and then use follow-up commits for issues that a coherent preflight could have caught.
- **One assembled package.** Prepare related source, tests and required documentation together; review the assembled diff before committing. One logical package should normally produce one logical commit. A follow-up fix is appropriate for a genuinely discovered defect, not as a substitute for planning.
- **Verify proportionately.** Run focused repository checks only when they materially reduce risk; run relevant CI once after the coherent package is ready. Do not repeat a full suite or poll an unchanged workflow status in rapid succession. Prefer one batched status read for all jobs/workflows; check again only after meaningful work or elapsed time. On failure, inspect the failing job and relevant log once, fix the root cause in the same package, and rerun only the checks needed to establish the correction. Never spend multiple turns narrating CI while it is merely queued or initializing; continue useful repository work where safe, then report the final evidence once.
- **Keep documentation lean.** Update the canonical policy, roadmap, architecture or contributing guidance only where their authoritative meaning changes. Put implementation evidence in the existing acceptance/evidence record; do not duplicate the same narrative across multiple documents or create a new process document for a small rule.
- **Use context economically.** Carry forward verified decisions and current repository state. Do not re-open archives, old audits or unrelated subsystems unless the chosen scenario depends on them.
- **Keep communication outcome-focused.** Do not send progress narration for tool calls or intermediate edits. Report completed operator outcomes, material risks, verified CI/security results and explicitly deferred evidence. Never ask the owner to perform technical setup or checks. Default to one concise report per completed work package, not one message per tool call.


### Permanent anti-waste controls — mandatory, not a daily discussion

These controls are the default operating system for the project. Apply them automatically; do not spend a new development cycle re-evaluating whether to follow them.

- **No routine process retrospectives.** Do not reopen the efficiency discussion or redesign the workflow every day. Revisit this policy only when the same avoidable failure recurs, measured cycle data shows a material bottleneck, product priorities materially change, or a security/data incident exposes a missing control. Fix the cause in this document once, then return to product work.
- **Start from the current checkpoint, not from memory reconstruction.** At cycle start, read the short Project Context and Roadmap, inspect the current main head and its relevant CI state once, then open only the files required by the selected task. Treat older chat summaries, old audits and archived roadmaps as historical when they conflict with the current repository.
- **Use a four-part preflight before any change:** (1) the exact operator outcome or high-impact risk; (2) evidence of the current obstacle and its root cause; (3) the smallest complete change across all affected layers; (4) observable acceptance criteria and proportionate verification. If no concrete outcome or risk can be named, do not code.
- **One coherent package, not a stream of micro-fixes.** Discover all directly related prompt, skill, runtime, validation, test and documentation changes before writing. Make them together where possible. One logical package normally means one logical commit and one relevant CI run. Split only for independent value, verification or platform limits.
- **Spend tokens on decisions, not rediscovery.** Batch independent reads; search before opening large files; fetch only relevant ranges; reuse unchanged content already retrieved; do not repeat an audit, explain the same context back to the owner, or poll unchanged CI. Do not produce long progress narration. Give one concise report when the package is complete.
- **Tests must earn their cost.** Add regression coverage for changed behavior and high-impact risks, not for counts. Prefer existing fixtures and test harnesses. Run focused checks when they shorten diagnosis; run the relevant full CI once after assembly. On failure, inspect the failing job/log, fix the root cause and rerun only what is needed. A passing test is evidence only for the behavior it exercises.
- **Treat knowledge as executable only when runtime proves it.** A skill, reference, research note or prompt file is not considered integrated merely because it exists in the repository. Trace it to the actual runtime consumer and payload; verify the resulting contract with a focused test or deterministic fixture. Never add a second skill loader, agent or prompt layer before proving the existing path cannot meet the need.
- **Protect owner attention and budget.** Do not ask the owner to run commands, inspect logs, repeat settled decisions, provide synthetic-test data, or approve routine implementation choices already covered by the product contract. No paid API, hosting, live account action or external publication without explicit authorization. Synthetic data is the default for repeatable repository validation.
- **Stop low-value work early.** Do not continue a tool/search/test loop when the next call is unlikely to change the decision. If a capability is unavailable, stop retrying equivalent paths, use the supported alternative or clearly mark the evidence as deferred. Never claim an unverified result.
- **Do not promise a speed multiplier.** Track cycle time and completed operator outcomes when evidence is available. Optimize measured bottlenecks; do not claim 2×/3× improvement from intuition or commit volume.

The policy is considered active by default. Its success is demonstrated by fewer repeated investigations and fragmented follow-ups, lower time/token cost per completed operator outcome, and unchanged or improved product quality and safety—not by more process documentation.

## 3. Delivery and repository rules

- **Delivery and branch safety for this project.** Do not push to `main`, merge, deploy, or perform live Avito/CRM/account actions without explicit owner authorization. During the current reconciliation phase, do not create new branches or PRs. Continue only on an already-authorized existing feature/documentation branch when its current PR base/head and target file SHAs have been refreshed. Use a new commit on that same branch with an expected-head lease; if the head changes, stop and reconcile. Never force-push, rewrite history, or use a contents update that may target the default branch. Keep PRs Draft and unmerged until the owner authorizes the next delivery step.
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
- technical integrity of saved content, exact version lineage and data isolation;
- truthful rendering of source facts and no cross-lot leakage;
- security, secrets and authorization boundaries.

When these risks are touched, focused regression tests are required. Do not trade these controls for fewer CI minutes or fewer commits.

**Product-owner decision (2026-12-20):** Do not add manager approval steps, presentation/lead-magnet presence checks, publication-readiness gates, content acceptance gates, or pre-export permission blockers. The owner is responsible for checking presentation availability and deciding whether to publish. The product should help prepare, edit, save and export the listing with minimal friction. Retain only invisible technical protections required to prevent data loss, unauthorized access or incorrect cross-property/version data; these must not create new operator steps or approval workflows.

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
