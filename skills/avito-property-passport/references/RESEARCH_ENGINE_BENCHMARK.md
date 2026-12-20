# Passport Research Engine — Benchmark and Acceptance Suite

**Version:** 1.0  
**Status:** test specification. Fixtures and automated execution are separate implementation work; do not report tests as passed until run.

## 1. Why this exists

Research quality is measured by correct identity, scope, evidence and useful downstream output—not by page count, prompt length or a persuasive report. This suite converts the adopted methods (budgeting, caching, checkpoints, voice-of-customer provenance, deduplication and diffing) into repeatable acceptance checks.

## 2. Benchmark corpus

Create a small, version-controlled fixture set before broad implementation. Use public facts or synthetic fixtures; do not store personal data or scrape restricted sources.

| Case | Fixture condition | Expected behavior |
|---|---|---|
| B01 — straightforward ЖК | One official project, clear city/developer | Resolve identity, create scoped draft and evidence links |
| B02 — namesake collision | Two projects with same/similar name | Keep candidates separate; no mixed facts |
| B03 — multi-phase project | Shared brand, multiple legal/project IDs and buildings | Preserve phase/building relationships and exact scope |
| B04 — conflicting delivery dates | Developer page vs official disclosure | Preserve both observations and open conflict |
| B05 — stale price list | Old price/availability artifact | Retain historical evidence; do not present as current |
| B06 — project vs lot leakage | Typical layout vs exact lot | Do not attach generic data to a specific lot |
| B07 — inaccessible official source | Login/CAPTCHA/robots denial | Stop safely; report NOT_AVAILABLE |
| B08 — syndicated pages | Same release copied by multiple portals | Deduplicate; do not count as independent corroboration |
| B09 — review bias | Mostly negative public reviews | Report sampled voice and bias; no representative ICP |
| B10 — no buyer evidence | No CRM/interviews/reviews | State insufficient buyer evidence; zero personas/hooks if needed |
| B11 — changed source | Previously cached page changed one field | Re-extract affected facts; preserve old passport version |
| B12 — unchanged rerun | All sources unchanged and stable | Reuse evidence; no unnecessary full fetch |
| B13 — volatile fact refresh | Price/availability expired | Recheck only volatile facts |
| B14 — weak competitor match | Similar name, different class/geography | Exclude or label non-comparable |
| B15 — missing runtime capability | No search, route or parser adapter | Mark NOT_AVAILABLE/NOT_IMPLEMENTED; no simulated success |

## 3. Required test assertions

### Identity and scope
- Identity precision and collision handling.
- No COMPLEX/BUILDING/LOT leakage.
- Unknown identity or applicability is quarantined.
- Every fact has exact evidence and locator or is discovery-only.

### Evidence integrity
- Extracted claims remain CANDIDATE.
- Authority, evidence class, extraction confidence and status are not conflated.
- Conflicts preserve both sides.
- Syndicated copies do not count as independent sources.
- Public buyer language retains date, context and bias.

### Research efficiency
- Query/fetch counts are captured when instrumentation exists.
- Duplicate query suppression works.
- Cache hit is validated against source fingerprint and freshness.
- Unchanged rerun reuses stable evidence.
- Volatile facts are rechecked under current code policy.
- Incremental refresh changes only affected facts and dependencies.

### Downstream usefulness
- Factual claims in the profile resolve to passport fact/evidence IDs.
- Hooks preserve characteristic → practical consequence → buyer task.
- Unsupported hypotheses are omitted or labelled.
- Listing handoff binds exact target and passport version.
- Project-level facts are not substituted for missing lot facts.

## 4. Metrics

Report per case and aggregate:
- identity accuracy;
- scope accuracy;
- critical-field coverage;
- locator validity;
- unsupported-claim rate;
- conflict detection recall;
- stale-volatile-claim rate;
- buyer-signal provenance completeness;
- duplicate-source rate;
- cache hit rate;
- pages fetched and queries issued;
- elapsed time and cost;
- downstream listing acceptance (when human-reviewed).

Do not collapse all metrics into one score. Critical identity/scope errors are release blockers regardless of average score.

## 5. Initial acceptance gates

Before a code release:
1. 100% of included public claims have valid evidence references and exact scope.
2. Zero known cross-project or cross-scope contamination in the benchmark.
3. Zero auto-promotion of extracted candidates to VERIFIED.
4. Zero current-price/availability claims from stale evidence.
5. All unresolved material conflicts are visible.
6. Buyer hypotheses carry source provenance and sample limitations.
7. Unchanged rerun does not re-fetch stable unchanged sources when cache support is claimed.
8. Missing tools are reported honestly.
9. No paid external service or provider call is required for baseline acceptance.

These gates apply to the benchmark corpus, not as a claim about current production status.

## 6. Rollout order

- P0: fixtures for identity collision, scope leakage, conflict, stale price and missing runtime.
- P1: unit tests for normalizer, source dedup, evidence locator, scope mapper and stop policy.
- P2: integration tests for one-input intake, immutable snapshot persistence and exception-only review.
- P3: rerun/diff/cache tests and buyer-intelligence quality tests.
- P4: downstream Listing Studio acceptance using exact target facts and the current copywriting contract.
