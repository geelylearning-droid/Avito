# Repository and pull-request engineering audit — 2026-12-16

**Scope:** canonical private repository, previously discussed external repositories with recoverable GitHub URLs, and the active PR/branch/CI graph for the Content Studio foundation.
**Method:** read-only GitHub metadata, README/documentation, changed-file inventories, commit comparisons, workflow metadata and selected job logs. No product-branch source changes were made during this audit.
**Boundaries:** no PR merge, no manual workflow rerun, no Avito/CRM connection, no scraping or anti-bot bypass.

## 1. Executive assessment

Keep the project as a **single modular monolith in geelylearning-droid/Avito**. The repository already contains substantial domain code for analytics, budget decisions, experiments, content intelligence, competitor research, Avito API scaffolding and CRM batch ingestion. Creating more repositories or rebuilding these modules now would increase fragmentation without solving the immediate delivery risk.

The immediate blocker is **integration integrity across stacked pull requests**:
- PKP is based on an older photo-foundation commit and has diverged from current PR #176.
- Employee authentication inherits that stale foundation.
- The photo-auth branch is behind/diverged from the employee-auth base and its latest CI is red.
- Alternate trusted-proxy authentication PR #178 is also red and represents a different security model from #179.
- PR #183 runs only one nested test because its test glob is still shell-expanded; it does not execute the full test suite.

The current state is an advanced backend prototype with meaningful automated coverage, **not an integrated release candidate and not production-ready**.

## 2. Canonical repository

| Repository | Verified state | Decision |
|---|---|---|
| [geelylearning-droid/Avito](https://github.com/geelylearning-droid/Avito) | Private; TypeScript; PostgreSQL migrations; modular domain/application/infrastructure/integrations layout; only repository visible in the connected account inventory | Canonical source of truth. Keep the modular monolith; do not split repositories now |

The existing architecture is directionally aligned:
- Property facts and media feed the Property Knowledge Core.
- Content Engine and Photo Intelligence are separate capabilities.
- Platform metrics are meant to be sourced from Avito, not reimplemented.
- Agency outcomes and margin are meant to come from CRM/accounting.
- Decision, compliance, approval, execution, experiment and learning layers already exist.

The repository already has substantial analytics and experiment code. **Do not start a second Listing Intelligence or Experiment Engine implementation.** First validate and expose existing modules, then fill only demonstrated gaps.

The Content Studio server includes a lightweight HTML operator surface for passport, PKP review, employee access and media workflows. This is useful foundation, but it is not yet a complete employee product/dashboard for all publication, analytics and competitive workflows.

### Operational limits
- README and architecture documents explicitly state that Avito and CRM are not live-connected. Source scaffolding and commands do not prove account connectivity or real data.
- No production publication, listing mutation or paid promotion is established by current CI.
- The server remains loopback-only; HTTPS termination, secure network cookies and deployment hardening remain open.
- The media restore drill is synthetic and does not prove a full production backup/restore across the complete migration chain and all media namespaces.
- The root repository listing has no committed package-lock.json, while CI uses npm install and package ranges. Add a committed lockfile and use npm ci before relying on reproducible builds.
- Migration files are sorted by filename and tracked by filename/checksum. The repository already has repeated numeric prefixes (0003, 0004, 0006, 0007, 0008, 0009, 0027, 0045 and 0046). This is deterministic under the current runner, but numeric prefixes are not unique sequence IDs; preserve lexical dependency order and add a migration naming invariant/documentation.

## 3. External repository inventory

These repositories are references, not approved dependencies. Metadata and README content were checked on 2026-12-16. No code was copied, installed or executed.

| Repository | Verified purpose / state | License / maintenance evidence | Decision |
|---|---|---|---|
| [souljaion/Avito-Autoload](https://github.com/souljaion/Avito-Autoload) | Python + PostgreSQL; product/account management, XML feed generation, Avito Autoload API upload/report workflow | No license declared; last update 2026-04-26 | Reference only. Not a substitute for passport-first real-estate Publication Studio; do not reuse code without a license grant. |
| [Web-A1/avito](https://github.com/Web-A1/avito) | Rust-first XML/feed pipeline; XLSX input, photo processing, old-ad update rules. README says Avito API integration is not working and current upload is manual | No license declared; last update 2026-01-26 | Reference only for feed validation/process ideas. Do not make it a dependency or copy code without permission. |
| [Guynullin/Avito-Feed-Processor](https://github.com/Guynullin/Avito-Feed-Processor) | Python batch processor for XML/XLSX and multi-account/city feeds; README describes long-running client production use | GPL-3.0; last update 2025-11-12 | Do not import code into the proprietary project without an explicit GPL compatibility decision. Operational ideas only. |
| [ilyautov/avito-mcp-ru](https://github.com/ilyautov/avito-mcp-ru) | Avito-specific MCP adapter; README lists 64 API methods covering listings, stats, chats, orders, autoload, promotion and reviews | MIT; updated 2026-11-09. README says live run on real cabinets has not yet been performed and account scopes vary | Best narrow candidate for a future official-API adapter/reference, subject to contract review and explicit integration approval. No connection now. |
| [ilyautov/marketplaces-mcp-ru](https://github.com/ilyautov/marketplaces-mcp-ru) | Shared multi-marketplace MCP core; README advertises 1,072 methods across WB/Ozon/Yandex Market/Avito. Some core paths were checked on real cabinets; other methods are imported from specifications | MIT; updated 2026-12-16; alpha | Reference shared core only if a future adapter is needed. Do not add both this and the Avito-only package as parallel dependencies. Not a replacement for our agency-specific data/provenance/economics layer. |
| [Egor01KKK/avito-parser](https://github.com/Egor01KKK/avito-parser) | Avito search/monitoring and owner-listing filters; README also documents legacy firewallPow/QRATOR/GeeTest solving | No license declared; updated 2026-12-14 | **Exclude from implementation.** CAPTCHA / anti-bot solving conflicts with project rules. Do not execute, integrate or copy. |
| [Miraines/real-estate-parser](https://github.com/Miraines/real-estate-parser) | Go monitoring daemon for Avito/Cian/Yandex with Telegram alerts; README describes TLS-fingerprint and proxy-pool Cloudflare bypass techniques | No license declared; updated 2026-10-24 | **Exclude from implementation.** Anti-bot / fingerprint / proxy evasion conflicts with project rules. Do not execute, integrate or copy. |
| [colosss/real-estate-parser-service](https://github.com/colosss/real-estate-parser-service) | Playwright research prototype; README says project is frozen, main entry is a stub, PostgreSQL layer and tests/migrations are unfinished | No license declared; updated 2026-06-08 | Do not integrate. Retain only as historical research reference if needed. |
| akov40320/avito_analytics | Previously mentioned, but GitHub repository API returned 404 during this audit | Not verifiable | Do not count as an audited repository or dependency. |
| “Avito Max Parser” | Name appeared in earlier research, but exact owner/repository URL could not be established; GitHub search did not return a matching canonical repository | Not verifiable | Inventory gap. Do not invent a URL or rely on remembered implementation details. |

### External-repository conclusion

Only the canonical private repository should contain project code. External repositories remain research references unless exact identity, license compatibility, security, maintenance, architectural fit and explicit adoption approval are all established.

For future official Avito data access, prefer the permitted official API contract or one reviewed adapter. Do not use scraping, CAPTCHA solving, proxy/fingerprint evasion or hidden endpoints.

## 4. Pull-request and branch graph

```text
main
├── PR #176  photo storage + passport foundation
│   ├── PR #177  PKP / fact verification       (10 commits behind; diverged)
│   │   ├── PR #178  trusted-proxy HMAC review (alternate security design; CI failed)
│   │   └── PR #179  employee sessions/grants  (CI green; inherits stale #177 base)
│   │       └── PR #183  photo auth + scope    (2 commits behind/diverged; CI failed)
│   └── PR #181  photo HTTP lifecycle tests    (2 commits behind current #176)
└── PR #180  documentation / delivery roadmap (independent docs branch)

PR #182: closed unmerged; superseded by PR #183.
```

### Current PR status at audit time

| PR | Head / base | CI evidence on exact head | Audit assessment |
|---|---|---|---|
| [#176](https://github.com/geelylearning-droid/Avito/pull/176) | ed6674f32d96400ec84e80f776cc3cd4192f3e5f → main | Run [49787933929](https://github.com/geelylearning-droid/Avito/actions/runs/49787933929): repository sanity, typecheck, 824 tests and media restore drill passed | Foundation candidate. Keep changes narrowly scoped; no merge performed. |
| [#177](https://github.com/geelylearning-droid/Avito/pull/177) | 984cfefa70427e2aaf60e565f165d0efb0a8c5d7 → PR #176 at 9f52a049... | Run [49763115443](https://github.com/geelylearning-droid/Avito/actions/runs/49763115443): passed on exact head | PKP is individually green but its base is 10 commits behind and diverged from current #176. Synchronize and retest. |
| [#178](https://github.com/geelylearning-droid/Avito/pull/178) | 94f654a140f6fb6c2c883749da9b727b3b6556a1 → PR #177 | Run [49765351866](https://github.com/geelylearning-droid/Avito/actions/runs/49765351866): 860 passed, 1 failed | Trusted reverse-proxy HMAC assertion design. Confirmed failure: replayed nonce expected HTTP 409 but received 200. This is a security-test failure, not green CI. |
| [#179](https://github.com/geelylearning-droid/Avito/pull/179) | 74ce499381c9b8ee419f13ea021ed333c9618ae7 → PR #177 at 984cfefa... | Run [49787779338](https://github.com/geelylearning-droid/Avito/actions/runs/49787779338): 859 passed, 0 failed/skipped; typecheck and restore drill passed | Preferred employee-auth implementation: sessions, roles, explicit property grants, CSRF, reviewer identity and append-only passport audit. Still inherits stale #177 base. |
| [#180](https://github.com/geelylearning-droid/Avito/pull/180) | c54d59e79d9b5734330f94d0ed121545e3b2a08b → main | Run [49789515979](https://github.com/geelylearning-droid/Avito/actions/runs/49789515979): success; 793 tests passed | Documentation-only branch. Update it with this audit. Its CI validates main + docs, not the stacked feature chain. |
| [#181](https://github.com/geelylearning-droid/Avito/pull/181) | 06443f62e54aa83aebbd3c61ebcb02fafbb96cda → PR #176 at 3151a741... | Run [49788295529](https://github.com/geelylearning-droid/Avito/actions/runs/49788295529): 824 passed, 0 failed/skipped; photo lifecycle test and restore drill passed | Valuable full photo HTTP lifecycle suite, but branch is 2 commits behind current #176 and does not include employee-auth layer. Retain as test baseline until #183 subsumes it and passes. |
| [#182](https://github.com/geelylearning-droid/Avito/pull/182) | Closed, not merged | Failed intermediate validation | Superseded by #183. No further work should target this PR. |
| [#183](https://github.com/geelylearning-droid/Avito/pull/183) | a0cb91f842fa063e70b987621278f066aa48ba1f → PR #179 at 74ce499... | Latest run [49788718077](https://github.com/geelylearning-droid/Avito/actions/runs/49788718077): failed | Critical unfinished integration. See findings below. |

### Confirmed PR #183 blockers

1. **TypeScript failure:** three calls in tests/integration/photo-upload-http.integration.test.ts (lines 225, 249 and 279 in the tested merge ref) pass four arguments where the helper accepts two or three.
2. **Rollback/cleanup test failure:** synthetic database-failure scenario expected HTTP 400 but received HTTP 200. Do not simply change the expected status; first prove that the trigger is reached, the DB insert fails and persisted media is compensated.
3. **Incomplete test discovery:** the job ran node --import tsx --test tests/**/*.test.ts without quoting the glob. The shell expanded it to the nested integration test only; the log reports 1 test total. Root-level tests were not run. PR #181 contains the quoted-glob correction, but that change is not present in PR #179's base and therefore is not inherited by #183.
4. **Branch ancestry:** compare reports #183 is 10 commits ahead and 2 behind its #179 base; the branch has diverged. The passing #179 run does not validate the combined #179 + #183 state.

### Security architecture decision

PR #178 and PR #179 should not both become the canonical authentication layer without an explicit design decision:
- #178 trusts a reverse proxy to sign short-lived HMAC assertions and protects only the PKP review workflow.
- #179 provides application-managed employee accounts/sessions, roles, property grants, CSRF and a central legacy API guard.

For the intended employee-facing Content Studio, **#179 is the stronger canonical product direction** because it supplies the employee lifecycle and explicit property grants. Keep #178 parked as an alternative deployment pattern; do not combine the two by default. If #178 is eventually abandoned, close it only after confirming no unique capability is still required.

### PR dependency and synchronization recommendation

- Preserve #176 as the photo/passport foundation; its current exact head has green CI.
- Synchronize #177 with current #176 using a non-destructive merge/update strategy, not an unreviewed force-push. Re-run automatic CI on the resulting head.
- Keep #179 based on synchronized #177 and re-run its complete suite.
- Fix #183's TypeScript, rollback/cleanup and test-discovery issues; then synchronize it with current #179 and re-run the full suite.
- Only after #183 passes the full suite should it replace #181 as the integrated photo lifecycle/security test PR. Then #181 can be marked superseded/closed, not before.
- Keep #180 as the independent documentation PR. No PR merge is authorized by this audit.

## 5. Product architecture: what not to rebuild

The canonical repository already contains:
- Avito read-only integration scaffolding and stats ingestion;
- CRM JSON batch import contract and financial completeness watermarks;
- funnel/cohort/unit-economics and economic snapshots;
- budget and promotion decision logic;
- title/description experiments and learning gates;
- competitor research and search-query/content analysis;
- content versions, media intelligence and guarded execution.

The product gap is therefore not “build analytics from zero”. It is to complete the trusted property/content workflow, prove data contracts, expose a usable operator surface and later validate existing analytics against real permitted data.

Recommended delivery order:
1. Stabilize the stacked PR chain and migration/CI conventions.
2. Complete passport → PKP → verified facts → employee review → grounded draft → photo gallery → publication-ready package.
3. Complete Description Intelligence and Photo Intelligence on synthetic/manual facts, clearly separating hypotheses from measured results.
4. Inventory and expose existing analytics/experiment modules; do not duplicate Avito-native metrics.
5. Only after explicit authorization, evaluate a single official Avito API adapter and an approved CRM export/connector.
6. Run a shadow-data pilot, reconcile contacts to CRM events and deals to margin, and only then validate ROI or ranking recommendations.

## 6. Immediate action register

| Priority | Action | Acceptance gate |
|---|---|---|
| P0 | Fix #183 type errors and prove the simulated DB rollback/cleanup path | Photo HTTP test passes for the right reason |
| P0 | Quote the test glob or use Node-native test discovery in #183 | CI log shows the full root + nested suite, not one test |
| P0 | Synchronize #177 to current #176 without force-pushing | Compare no longer reports stale/diverged base; CI green on exact head |
| P0 | Revalidate #179 and #183 on latest integrated bases | Full tests, typecheck, repository sanity and restore drill pass |
| P1 | Decide #178 vs #179 as the single canonical reviewer-auth model | One documented security model; no duplicate identity/authorization paths |
| P1 | Add lockfile and deterministic install (npm ci) | Repeatable dependency resolution in CI |
| P1 | Document migration naming/ordering invariant | Migration sequence is deterministic and reviewed |
| P1 | Complete end-to-end Publication Studio acceptance test | Synthetic passport reaches reviewed, grounded publication package |
| P2 | Review existing analytics and operator UI against product requirements | Reuse existing code; list only evidenced gaps |
| P2 | Reassess external API adapter only after explicit integration approval | One official/allowed source; no Avito/CRM connection before approval |

## 7. Non-negotiable boundaries

- No Avito or CRM connection until separately authorized.
- No CAPTCHA solving, anti-bot evasion, proxy/fingerprint masking, hidden endpoints or scraping as the integration path.
- No listing publication, paid promotion or live mutation.
- No PR merge or manual workflow rerun as part of this audit.
- Do not claim production readiness, live business impact or a fully integrated stack from isolated green CI runs.
