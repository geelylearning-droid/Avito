# Development Architecture and Efficiency Guardrails

**Status:** normative project rule  
**Applies to:** all Content Studio product, architecture, implementation, testing, research, and release work.

This document turns the product owner's development principles into enforceable working rules. It exists to prevent overengineering, repeated research, unnecessary tests, wasted tool calls, and technical progress that does not move the product toward a usable result.

## 1. North star: ship user value, not engineering activity

The product outcome is the end-to-end workflow:

`ЖК name / URL → factual property passport → marketing profile → ready-to-publish Avito listing → publication → performance feedback`

The first useful MVP must produce a strong, evidence-grounded, complete listing from minimal user input. The system should do routine work autonomously; the human handles genuine exceptions and product decisions.

Measure progress by working user outcomes, not lines of code, number of commits, number of tests, abstractions, documents, or research findings.

Every task must name:
- the user-visible or operational outcome;
- the current blocker it removes;
- an observable acceptance criterion;
- the smallest safe implementation that meets it.

If a task cannot state these clearly, do not start implementation.

## 2. Priority and scope control

Use only three priorities:
- **P0 — MVP blocker:** prevents the end-to-end workflow or makes its output unsafe/unusable.
- **P1 — material improvement:** demonstrably improves output quality, reliability, conversion, or operating efficiency.
- **P2 — optional:** polish, speculative capabilities, infrastructure for hypothetical future needs.

P0 always wins over P1 and P2. P2 work must not interrupt a P0 slice.

Before adding a feature, ask:
1. Does it unblock or materially improve the target workflow?
2. Can an existing module or dependency already do it?
3. Is a simpler implementation sufficient?
4. What concrete failure or cost justifies the complexity?
5. Can it be deferred until real usage proves the need?

Do not build infrastructure "just in case". Add queues, abstractions, tables, caches, generic frameworks, extra metadata, and configuration only when the current workflow needs them or a demonstrated risk justifies them.

Keep changes focused. Do not mix unrelated refactors, speculative features, and product work in one pull request.

## 3. Mandatory short planning pass before coding

For each meaningful task, perform one bounded inspection:
1. Read the relevant existing implementation, callers, tests, and current roadmap item.
2. Search the repository for reusable code before creating new code.
3. Check whether a previously researched skill/library/pattern already answers the problem. Re-open research only when a specific unanswered question remains.
4. Write a short implementation decision: reuse / extend / replace / defer, with the reason.
5. Define the smallest acceptance test that proves the user outcome.

Do not re-audit the whole repository for a local change. Do not repeat external research without a new decision to make. Research is complete only when it produces an implementation, a documented decision not to implement, or a specific unresolved blocker.

## 4. Vertical slices over disconnected components

Prefer one thin, working vertical slice through the real system over several isolated technical capabilities.

For the MVP, prioritize:
1. real public-source intake and a persisted factual passport;
2. reliable handoff from passport to marketing profile and copywriter;
3. a high-quality complete listing that follows the copywriting contract;
4. publication workflow;
5. measurement and automated optimization.

Do not declare a stage complete because an extractor, adapter, endpoint, or test fixture exists. Completion means the output reaches the next stage and is usable there.

Use realistic public-site fixtures and isolated test databases for repeatable integration checks. A fixture-only pass is not proof of live-site acceptance. Clearly label simulated, fixture, smoke, and production evidence separately.

## 5. Testing policy: risk-based, not volume-based

Tests protect behavior; test count is not a goal.

### On every small change
- Run formatting/lint/typecheck only when relevant and available.
- Run the directly affected unit or focused integration tests.
- Inspect the diff for unintended changes.
- Do not rerun unrelated suites merely for reassurance.

### At a meaningful slice boundary or before merge
- Run the repository's full required CI suite once on the final candidate commit.
- Run the relevant integration/acceptance scenario through actual boundaries (HTTP, persistence, downstream consumer).
- Run security checks when code, dependencies, permissions, parsing, networking, or data handling changes.

### Always test high-risk behavior
Authentication/authorization, SSRF and network boundaries, data integrity, migrations, idempotency/recovery, publication side effects, and secret handling require targeted regression coverage.

### Avoid test waste
- Do not add a test for every trivial line or duplicate an existing assertion.
- Prefer a small number of high-value behavior tests over brittle implementation-detail tests.
- Do not create elaborate test harnesses unless the risk and reuse justify their maintenance cost.
- Do not repeatedly poll CI jobs/logs. Fetch status once after a reasonable wait; inspect logs only for a failure or a specific unresolved state.
- Never close/reopen a PR or make no-op commits just to retrigger CI. Use the supported rerun mechanism if available; otherwise make a meaningful fix or report the CI limitation.
- Do not claim a test or scan passed unless it ran against the exact commit being reported.

## 6. CI and tool-call efficiency

Use batched reads for independent files/statuses where possible, but keep writes to the same file sequential.

For each commit:
1. make a coherent change;
2. run focused local checks if available;
3. push once;
4. inspect the workflow run once;
5. if it fails, inspect the failing job/log once, fix the root cause, and repeat only the necessary checks.

Do not issue repeated identical GitHub/CI queries while a job is still running. Do not repeatedly fetch the same file or PR metadata without a changed state or a concrete question. Summarize the result and continue with the next useful action.

Avoid spending tokens narrating progress. User-facing updates should contain durable findings, completed work, blockers, and the next concrete milestone—not tool-call play-by-play.

## 7. Definition of done

A task is done only when all applicable conditions hold:
- acceptance criterion is met;
- behavior is connected to its real caller/consumer;
- relevant tests pass on the final commit;
- data provenance, scope, and failure behavior are safe;
- documentation/roadmap is updated only where it helps future work;
- no unrelated changes were introduced;
- status is reported honestly, including what was not tested.

For a user-facing workflow, the strongest proof is a repeatable end-to-end run that produces the intended usable artifact.

## 8. Architecture and data-safety constraints

- Preserve the separation between factual property passport and marketing profile/copywriting.
- Never turn unverified page text into a verified fact or silently mix complex, building, and lot scopes.
- Keep source provenance and confidence explicit; fail closed on ambiguous identity/scope.
- Do not scrape around login, CAPTCHA, anti-bot controls, or access restrictions.
- Do not add paid APIs, paid services, paid infrastructure, or billable model/API calls without explicit owner approval.
- Do not apply production migrations or deploy to production without the required release approval.
- Prefer existing, dependency-light solutions; add a dependency only with a documented need and maintenance/security rationale.

## 9. Roadmap discipline

Maintain one prioritized roadmap, not competing plans in multiple documents. Every active item must have a priority, owner (system or human), acceptance criterion, and status.

After completing a slice:
- update the roadmap once;
- remove or defer obsolete subtasks;
- select the next highest-value blocker;
- avoid expanding scope based on incidental discoveries.

A technical improvement that does not move an active roadmap item forward should be deferred unless it fixes a concrete security, data-integrity, or reliability risk.

## 10. Required response format for autonomous work

When reporting a development cycle, provide only:
1. **Outcome:** what now works or what blocker was removed.
2. **Evidence:** exact commit/PR and relevant checks, with tested commit SHA.
3. **Remaining limitation:** what is still not proven or implemented.
4. **Next P0:** the next concrete action.

Do not imply continuous background execution or claim work continued between turns. Resume from repository state when the user asks to continue.

---

## Decision rule

When uncertain between a broader, more sophisticated implementation and a smaller implementation that proves the real workflow, choose the smaller implementation—unless it compromises security, data integrity, correctness, or the user's explicit product requirements.
