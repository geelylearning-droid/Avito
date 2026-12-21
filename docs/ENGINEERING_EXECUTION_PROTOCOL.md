# Engineering Execution Protocol

**Purpose:** minimize time and engineering effort between a product need and a verified, usable outcome. This protocol applies to Content Studio and Passport Builder work.

## 1. Optimize for product outcomes

Before changing code, state:
- the user-visible or system-level outcome that is currently missing;
- the evidence that it is missing (code path, failed scenario, user journey, or recorded limitation);
- the smallest existing component that can close the gap;
- the acceptance condition that proves the gap is closed.

Do not create work because a component could be made more sophisticated. A change must improve at least one of: end-to-end task completion, output quality, factual reliability, autonomy, operational reliability, or user effort.

## 2. Inspect before implementing

1. Read the relevant roadmap item and its current status.
2. Inspect the existing implementation, tests, interfaces and data model.
3. Search for an existing component that can be extended.
4. Check whether the limitation is actually code, missing authorized data/access, or deferred live acceptance.

Do not repeat completed audits or research. Do not build a parallel store, generator, agent, scoring engine, parser or workflow where an existing contract can be extended.

## 3. Prefer the smallest complete change

- Batch related code, tests and documentation into one logical change.
- Keep changes inside the owning domain boundary.
- Avoid speculative abstractions, optional frameworks, extra dependencies and unrelated refactors.
- Do not add operator steps to compensate for automation gaps unless the operator truly has to make that decision.
- Keep human review for exceptions and decisions that require authority; automate routine work.
- Preserve explicit responsibility boundaries. Listing Studio generates listing content; it does not take responsibility for the agency's fulfilment of owner-selected lead magnets.

## 4. Test proportionately

Use the narrowest test that gives useful evidence after each edit:
- focused unit/regression test for changed logic;
- integration test when a boundary or multi-component interaction changes;
- full CI after a coherent batch is complete.

Add a regression test for a real defect, a high-risk invariant, or a new product requirement. Do not create tests for every wording permutation or implementation detail when a semantic invariant is sufficient.

Do not weaken acceptance criteria to make tests pass. Do not encode incidental prose as a product rule. Prefer semantic assertions and representative edge cases. Keep test fixtures complete and representative.

After a full CI run starts, do not poll repeatedly. Check at sensible intervals or when a result is available; continue independent, non-conflicting work where possible. If a change depends on the run, wait for the actual terminal result before declaring it complete.

## 5. Evidence and release discipline

- Report only checks that actually completed, on the exact commit being discussed.
- A green test suite proves repository checks, not live model quality, browser acceptance, external permissions or production readiness.
- Keep unverified live acceptance explicitly marked as such.
- No paid API calls, live model calls, unauthorized scraping, undocumented endpoints, production migrations, deployment or PR merge without the required explicit authorization.
- Keep pull requests open until the owner approves merging.

## 6. Stop conditions

A task is done when:
1. the stated acceptance condition is met;
2. relevant tests and required checks pass;
3. no known regression or boundary violation remains;
4. the roadmap records the result and any genuine remaining limitation.

Do not continue polishing a passing feature without new evidence of a meaningful gap. Move to the highest-value unfinished roadmap item.

## 7. Progress reporting

Report progress in terms of:
- completed user capability;
- remaining blocker and whether it is code, access, evidence or live acceptance;
- exact commit/check result;
- next highest-value action.

Do not use commit count, line count, number of tests or research volume as a proxy for product progress.
