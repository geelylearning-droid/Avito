# Contributing

This repository follows the mandatory [Development method](docs/DEVELOPMENT_METHOD.md). Read it before making changes. It is the single source of truth and overrides older branch-per-change / mandatory-PR guidance.

## Required workflow

1. Start from the current main, roadmap, and latest CI state.
2. Select one valuable end-to-end operator scenario and define its completion criteria.
3. Trace the full UI/API/domain/persistence/version/review/export path before editing.
4. Batch cohesive implementation, focused regression coverage, and required documentation into one logical package.
5. Review the complete diff, then run relevant CI for the coherent package.
6. Fix root causes, report CI truthfully, and update roadmap/evidence.
7. Deliver routine work directly to main in one logical commit where practical. Do not create routine feature branches or PRs.

## Efficient execution

- Batch independent GitHub reads and reuse unchanged file contents within the work cycle.
- Select work by operator outcome; use the smallest complete change that removes a demonstrated obstacle or protects a high-impact boundary.
- Finish relevant UI/API/domain/persistence and version-lineage discovery before the first write.
- Assemble and review source, focused regression coverage and required documentation as one coherent package before committing.
- Run relevant CI once per completed package; avoid rapid repeated polling and redundant full-suite runs. Diagnose failures from the relevant job/log and rerun only what is needed.
- Do not reduce necessary regression coverage to save time; eliminate waste through batching, reuse and focused diagnosis instead.
- Keep documentation and owner-facing updates concise; do not create process documents or status messages that add no operational value.


## Permanent anti-waste operating rules

The method is a standing default, not a topic to renegotiate every day. Do not repeat process retrospectives unless a failure recurs, a measured bottleneck appears, product priorities change materially, or an incident exposes a missing safeguard. Before coding, name the operator outcome, evidence/root cause, smallest complete change and acceptance criteria. Batch related code, tests and docs; reuse context; avoid repeated discovery, unchanged CI polling and progress narration. Preserve all risk-based verification and security controls. See [Development method](docs/DEVELOPMENT_METHOD.md) for the full mandatory controls.

## Quality and safety

- Tests must protect meaningful behavior or a demonstrated/high-impact risk; do not optimize for test count.
- Preserve provenance, applicability, exact version lineage, stale-state isolation, fail-closed data-integrity checks and export safety. Never reintroduce manager approval or publication-readiness gates into the MVP operator journey.
- Do not create duplicate generators, critics, workflows or scoring layers when existing systems can be completed.
- Do not require owner-side local commands, infrastructure setup, credentials or technical testing.
- Do not incur unapproved API spend, paid hosting, live account access or publication.
- Never claim unverified browser, database, live-model or business acceptance.

## Exceptions

Only an explicit owner decision or a technical constraint that makes the default unsafe may justify a deviation. Reconcile the current main head before writing; never overwrite concurrent work or force-push to bypass a conflict. Document any lasting method change in the canonical policy and linked architecture/roadmap docs.

Do not commit secrets, access tokens, API credentials, personal data or production dumps.
