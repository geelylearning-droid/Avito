# Open-source-first development policy

**Adopted:** 2026-12-17  
**Applies to:** every new module, major feature, integration, parser, feed generator, worker, analytics capability, and infrastructure component in Avito Content Studio.

## Decision

Before implementing a substantial capability, the team must perform and record an open-source and existing-solution reconnaissance. The default is **reuse or integrate a proven solution when it meets our requirements**, not automatically build a replacement.

This is a mandatory engineering gate, not an optional research task. The goal is to avoid spending weeks or months recreating capabilities that already exist in public repositories, especially in GitHub accounts and projects the owner has asked us to monitor.

## Required discovery procedure

Before implementation begins:

1. **Translate the task into capabilities.** List the exact functions, inputs/outputs, operational constraints, security boundaries, scale targets, and acceptance criteria. Search by capability, not only by the name of our product.
2. **Search GitHub broadly.** Search public repositories and code across multiple owners/accounts, forks, organizations, and relevant language ecosystems. Include exact terms, synonyms, implementation terms, and adjacent domains. Do not limit discovery to repositories already known to us or to the authenticated account's visible repositories.
3. **Check known and related projects.** Review the maintained watchlist and previously identified repositories, then expand it when new credible projects appear. Inspect upstream repositories, forks, dependencies and linked projects.
4. **Inspect implementation, not just README claims.** Check source code, actual entry points, data model, tests, CI, releases/tags, open issues, recent commits, dependency health, and documented limitations. A feature list is a lead, not proof.
5. **Verify licensing.** Confirm the actual LICENSE file and scope of covered code/dependencies. If licensing is absent, ambiguous, or incompatible, do not copy code. Architectural inspiration may still be recorded separately.
6. **Compare against our existing code.** Identify what is already implemented internally, what is genuinely missing, what could be replaced, and whether an adapter or dependency is safer than copying.
7. **Make an explicit reuse decision before coding.** Choose one:
   - **ADOPT** — use a maintained library/component as a dependency.
   - **INTEGRATE** — run or call an existing service/tool behind a narrow adapter.
   - **ADAPT** — port or modify code only after license and security review.
   - **PATTERN ONLY** — reuse architecture or ideas, not source code.
   - **BUILD** — implement ourselves because no suitable solution exists or the alternatives fail documented requirements.
   - **DEFER / REJECT** — not worth doing now, unsafe, unmaintained, incompatible, or outside product scope.
8. **Record why.** Save repository URL, owner, checked date, exact commit/tag, license evidence, relevant files, tested capabilities, gaps, risks, compatibility findings, and decision in a dated audit or ADR.

## Reuse quality gates

A project is not suitable merely because its README says it supports the feature. Before adoption or integration, evaluate:

- Functional fit against our acceptance criteria, including edge cases.
- Source quality, tests, CI and reproducible behavior.
- Maintenance activity, release history, issue response and dependency health.
- Security posture, credential handling, permissions, network behavior and data retention.
- License compatibility and notices/attribution requirements.
- Runtime, language, framework, database and deployment compatibility.
- Performance at our target scale, including bounded memory, chunking, idempotency, retries and recovery where relevant.
- Data provenance, correctness, schema/version drift and failure behavior.
- Whether it introduces platform-policy, account-access, anti-bot, privacy or legal risks.

Do not adopt a tool that relies on scraping, private endpoints, CAPTCHA/anti-bot bypass, or unauthorized account access. Do not treat API operation definitions as proof that a user's Avito account has access or that a live integration works.

## Build-versus-reuse rule

We must not build a parallel implementation until the audit explains why reuse is unsuitable. Reasons may include missing required functionality, unsafe behavior, incompatible license, weak maintenance, insufficient tests, unsuitable architecture, or inability to meet our product's security and scale requirements.

If a reusable project covers only part of a capability, prefer a small adapter or a narrow internal gap-filler over rewriting the whole component. Keep our proprietary product logic, canonical property/fact/provenance model, employee workflow, audit trail and business rules independent from any third-party tool.

## Re-checkpoints during development

- Re-run a focused discovery check when scope changes materially or a new technical unknown appears.
- Before a feature expected to take more than 2–3 engineering days, confirm the initial audit still covers the actual implementation plan.
- If a substantial implementation starts to grow, search again for the newly discovered sub-capability before extending custom code.
- Revisit dependencies and upstream projects before release and periodically for security/maintenance changes.
- If a credible new repository is found mid-development, compare it against the current implementation and quantify migration/reuse cost before continuing.

## Required audit record

Each substantial feature audit should include:

| Field | Required evidence |
|---|---|
| Capability | What we need to accomplish |
| Search coverage | Queries, GitHub owners/accounts, ecosystems and date checked |
| Candidates | Repository URL, owner, commit/tag, relevant files |
| License | Actual license file and compatibility decision |
| Implementation | What code really does; what is absent |
| Quality | Tests, CI, releases, maintenance, known issues |
| Fit | Requirements met / unmet; integration cost |
| Risks | Security, data, platform, dependency and operational risks |
| Decision | ADOPT / INTEGRATE / ADAPT / PATTERN ONLY / BUILD / DEFER / REJECT |
| Rationale | Why this is lower-risk and lower-cost than alternatives |

A search that finds no suitable project must also be recorded; it is evidence supporting a BUILD decision, not a reason to skip the gate.

## Initial Avito/Content Studio watchlist

This is a starting list, not a closed list. Search must continue beyond it.

| Repository | Initial relevance | Initial disposition |
|---|---|---|
| https://github.com/elchin92/avito-mcp | Official Avito API MCP tooling: listings, stats, Autoload, ID mapping, chat and related operations | Evaluate as a possible API/Autoload adapter; not a replacement for Publication Studio or our batch preparation engine |
| https://github.com/ilyautov/avito-mcp-ru | Python MCP/API catalog including Autoload methods | Evaluate independently; README notes account permissions vary and live-account validation has not been completed |
| https://github.com/timoshinoleg-eng/avito-mcp | Fork/extension of Avito MCP with broad OpenAPI coverage | Track upstream relationship, API snapshot date, actual Autoload coverage and license before considering |
| https://github.com/Web-A1/avito | Rust mass-posting pipeline, Excel plan, photos and local XML generation | Evaluate reusable feed-builder and batch-processing patterns; README says its API integration is not working and workflow uses manual upload |
| https://github.com/souljaion/Avito-Autoload | Avito Autoload MVP with product database, XML feed endpoint and report interface | Candidate for deeper code/test/license audit; README claims XML generation and mock API tests, not verified compatibility with our real-estate schema |
| https://github.com/nick4man/victory | Real-estate agency, Avito feed mapper/XML builder, property and EGRN workflows | Pattern/reference only unless license and tests are established; do not copy unlicensed code |
| https://github.com/ispras/dedoc | Multi-format document extraction | Benchmark candidate only; do not adopt without corpus-based comparison |
| https://github.com/samsgates/doc-parse | Document parsing pipeline and worker/API architecture | Secondary parser candidate; assess operational weight and quality before adoption |
| https://github.com/ilyautov/marketplaces-mcp-ru | Shared multi-marketplace MCP core used by the Avito package | Inspect as an upstream dependency when evaluating avito-mcp-ru |

## Initial findings: Avito MCP is not the whole Content Studio

The initial reconnaissance on 2026-12-17 confirms that public Avito MCP projects can provide meaningful reusable API plumbing, including listing/statistics reads and Autoload operations. They do not, on the evidence inspected so far, replace our property-passport ingestion, verified-fact workflow, real-estate content generation, employee review, durable 9,000-row batch lifecycle, or our agency-specific business logic.

In particular:
- `elchin92/avito-mcp` documents broad official-API tooling, including Autoload feed upload/report and ID-mapping capabilities, and has an MIT license. It is an API/MCP integration layer, not a demonstrated real-estate XML feed authoring or passport-to-listing workflow.
- `ilyautov/avito-mcp-ru` documents Autoload methods and declares MIT, but its README says API permissions vary by account and a live run against real cabinets has not yet been performed.
- `Web-A1/avito` documents a working local Rust mass-posting/XML workflow, but says Avito API integration is not working and the output is manually uploaded. Its domain/field mapping must be checked before reuse for residential real estate.
- `souljaion/Avito-Autoload` documents XML feed generation, a public feed URL, account/product storage and report screens. This is a promising candidate for a deeper code-level comparison; README claims and mock tests are not proof of correct current real-estate XML acceptance.

These findings are discovery-level, not a completed security or compatibility audit. No third-party code or dependency is adopted by this record. No Avito/CRM account is connected and no live API operation is authorized.

## Product and delivery implications

- Before any new B2 mapping, B3 XML, feed hosting, Autoload adapter, parser, analytics connector, photo classifier or batch subsystem is built, run the relevant targeted reuse audit.
- For Bulk Publication, compare our current B1 import/batch lifecycle against the candidate implementations. Do not discard our tested work automatically; compare behavior, data model, tests, recovery, security, license and migration cost.
- Treat Autoload API tooling and XML/feed generation as separate capabilities. An MCP that triggers an upload does not necessarily build a valid real-estate XML feed.
- Keep the existing restrictions: no Avito/CRM connection, live upload, publication, listing mutation or credentials until separately authorized.
- This policy does not authorize merging PRs, changing `main`, adopting dependencies, copying code, or connecting external services. Those decisions remain subject to the existing approval gates.

## Completion rule

A substantial implementation task may start only after its reuse audit is recorded and its decision is explicit. If discovery is incomplete, mark the task **BLOCKED — REUSE AUDIT REQUIRED** rather than silently beginning a bespoke implementation.


## Expanded watchlist and reusable infrastructure candidates — 2026-12-17

The dedicated comparative decision record is [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md).

Additional candidates to revisit by capability:

| Repository | Capability | Current disposition |
|---|---|---|
| https://github.com/nick4man/victory | Residential real-estate Avito feed mapper and XML endpoint | PATTERN ONLY: no verified license; project testing notes report no feed controller specs; not a 9,000-row batch engine |
| https://github.com/timgit/pg-boss | PostgreSQL-backed Node job queue | EVALUATE VIA SPIKE: MIT, Node >=22.12, potential batch-level orchestration; not a replacement for our item ledger |
| https://github.com/graphile/worker | PostgreSQL-backed Node job queue | DEFER: MIT but current package engine >=22.18 exceeds our current >=22.13 floor |
| https://github.com/NaturalIntelligence/fast-xml-builder | Structured XML serialization | PREFERRED B3 CANDIDATE: MIT; serializer only, not Avito schema logic |
| https://github.com/manticorp/csv-mapper | CSV column mapping UI and auto-mapping | ADAPT CANDIDATE for UI only; MIT verified, safe-renderer proof required, backend mapping persistence/validation remains ours |
| https://github.com/NaturalIntelligence/fast-xml-validator | XML syntax and custom business-rule validation | EVALUATE: MIT; custom rules are not W3C XSD and do not prove Avito acceptance |
| https://github.com/NaturalIntelligence/fast-xml-parser | XML parsing/building and syntax checks | OPTIONAL: MIT; avoid redundant dependencies if builder/validator packages suffice |
| https://github.com/MissiaL/avito-api | Official Avito Business API OpenAPI snapshot and lookup skill | REFERENCE ONLY: original scripts/skill MIT; bundled official Avito docs/spec are identified as Avito-owned and are not MIT |

The watchlist is expanded, not closed. Continue searching other owners, organizations, forks and ecosystems before future substantial work.

## Code-level follow-up: Avito Autoload candidates — 2026-12-17

A focused source review was performed after the initial README scan. This is still a bounded inspection, not a complete security audit or live-account test.

### `elchin92/avito-mcp`

- Inspected `src/domains/autoload.ts` at the GitHub search result revision `047b21e6b787c88313255b86e44279f6eb5d1de0`, plus `LICENSE` and `package.json`.
- MIT license is present in the repository; package metadata declares MIT.
- The inspected source defines category tree and category-field discovery, profile read/update, feed upload trigger, reports and feed/Avito ID mapping.
- Crucial distinction: `autoload_upload` calls `POST /autoload/v1/upload`; the source describes it as launching an upload of the feed URL already configured in the Avito profile. It does not generate or transmit our XML document. The same source explicitly describes the operation as consequential: it can publish/update/activate listings and is limited to one launch per hour.
- The inspected source includes legacy v1 profile/report methods and v2 profile methods. Current v4 status/item reconciliation support was not confirmed in the inspected Autoload source; do not assume it is present.
- Decision: **POTENTIAL INTEGRATE LATER** as an API-contract/reference or narrowly scoped adapter only after separate authorization and current official contract/account-scope verification. Never invoke upload or profile-write operations during current development. It does not replace our import, batch lifecycle, passport review, content generation, or XML builder.

### `souljaion/Avito-Autoload`

- Inspected `app/services/feed_generator.py`, `tests/test_feed_generator.py`, and `app/services/avito_client.py`.
- A `LICENSE` file was not found at the repository root in the checked revision; therefore source-code reuse is **not permitted unless a valid license is added/verified**. Do not copy or adapt its code.
- The feed generator is materially specific to apparel/footwear: it requires fields such as `GoodsType`, `ApparelType`, `Apparel`, `GoodsSubType`, `Brand`, `Size`, and apparel material, with hard-coded apparel mappings. It is not a residential-real-estate feed implementation.
- The generator loads all selected products into memory with `scalars().all()` before writing the XML. This does not demonstrate the bounded-memory/chunked processing required by our 9,000-item batch target.
- Unit tests cover readiness checks and XML element construction; the README describes mocked OAuth/retry/upload tests. These are useful implementation clues, not proof of current Avito real-estate schema acceptance or live account behavior.
- The client contains live profile update logic and retry behavior. Any future integration would require a separate security/idempotency/retry audit; blindly retrying consequential operations is unacceptable.
- Decision: **PATTERN ONLY / REJECT FOR DIRECT CODE REUSE** under current evidence. Its separation of product data, feed generation, feed hosting and report UI is a useful architectural reference. Do not adopt its XML tags, category mapping, client or deployment.

### Impact on our current Bulk Publication work

The deeper comparison is complete and recorded in [BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md](BULK_PUBLICATION_REUSE_AUDIT_2026-12-17.md).

- Preserve B1a–B1f: the implemented CSV/XLSX/ZIP intake, persistent owner-scoped batch state, lease-protected recovery, one-shot intake worker and PostgreSQL 9,000-row crash/recovery acceptance are not replaced by a discovered candidate. Employee acceptance remains open.
- `Web-A1/avito` has been inspected at source level: its Rust plan/Excel/photo/XML pipeline targets construction materials, not residential real estate; no verified license was found. Pattern-only, not a drop-in replacement.
- `nick4man/victory` contains a residential-real-estate Avito mapper/XML endpoint, but no verified license was found and repository testing notes report no feed-controller specs. Pattern-only, not a safe code-reuse candidate.
- `pg-boss` is the strongest generic PostgreSQL/Node worker-orchestration candidate, but source-level comparison shows no current B1 need: our batch/item ledger already provides durable queue state, DB-clock leases and crash recovery. Defer the dependency; revisit only if measured B2/B3 needs require scheduling, DLQ, priorities or worker-fleet management beyond the existing ledger.
- `fast-xml-builder` is the preferred licensed B3 serializer candidate, but implementation is blocked until the official current Avito real-estate category contract is verified.
- MCP/API candidates are future adapters only; no connection, upload or live listing operation is authorized.

No third-party source code or runtime dependency has been adopted.


## Research freeze and reuse-audit closure rule — 2026-12-17

The open-source-first policy is not permission to research indefinitely. It is a bounded decision gate.

1. Before implementation, search and compare the capability once at the scope required by its acceptance contract. Record candidate evidence and the disposition.
2. Once a reuse decision is recorded, treat it as **CLOSED FOR THE CURRENT SCOPE**. Implementation proceeds using that decision.
3. Do not repeat broad discovery or reopen a rejected/deferred candidate unless there is a specific trigger: scope/requirements change, a newly discovered sub-capability, a material security/maintenance/license change, failed acceptance evidence, or a credible new candidate with material evidence.
4. A repeat audit must begin with a delta statement: what changed, what prior audit did not cover, and what decision could change as a result. If no meaningful delta exists, do not repeat the search.
5. New candidates are compared against the working implementation, including switching/migration cost. Their existence alone does not justify replacement.
6. When the audit finds no suitable candidate, **BUILD** is an affirmative decision for the defined scope, not a temporary invitation to keep searching.
7. Stop when the required evidence is sufficient to choose. Do not pursue an abstract perfect solution or delay implementation for low-impact optional research.

This closure rule complements, and does not weaken, license, security, platform-policy or quality checks. It is governed by [ADR: Strategy lock and development change control](adr/2026-12-17-strategy-lock-and-change-control.md).


## Mandatory superiority and replacement rule — no sunk-cost bias (2026-12-17)

Open-source-first is not merely a search-before-build checklist. It is an ongoing obligation to choose the strongest viable implementation, including replacing our own work when evidence supports it.

- For every credible candidate that overlaps an existing or planned capability, compare it against our implementation at the same capability boundary. This applies before coding and when a candidate appears mid-build.
- Use the actual acceptance contract and compare functional coverage, architecture, tests/CI, production maturity, security, license, platform compliance, maintenance, scale/recovery, integration fit and total forward cost.
- **If the candidate is demonstrably better and passes all hard gates, the default is ADOPT / INTEGRATE / MIGRATE.** Do not keep our weaker implementation because of sunk engineering effort.
- Past time and money are sunk costs. Count only future migration, integration, operational, training, regression and security costs.
- Do not force a whole-system replacement when the candidate covers only one boundary. Adopt the better component and retain only the agency-specific capabilities it does not provide.
- Where direct replacement is risky, define a staged migration: adapter boundary, contract/parity tests, data migration, shadow or fixture validation where appropriate, rollback and cutover criteria.
- While a credible, potentially superior candidate is being evaluated, do not expand the overlapping in-house component beyond safety fixes and work needed to complete the comparison.
- A candidate is not “better” merely because its README is polished, it has more stars, or it exposes more endpoints. Verify source, tests, release history, license, dependencies, security and actual behavior.
- If the candidate fails a hard gate or loses the comparison, record the evidence and continue our implementation. Close the decision for that scope; do not repeat the search without new evidence.

### Required comparison record

| Area | Evidence required |
|---|---|
| Scope | Exact capability boundary and acceptance criteria |
| Functional fit | Required behaviors covered, missing, or requiring adaptation |
| Architecture | Modularity, boundaries, extensibility, coupling |
| Readiness | Real tests, CI, releases, deployment/use evidence |
| Trust | License, security, privacy, platform-policy compliance |
| Operations | Scale, reliability, recovery, observability, maintenance |
| Integration | Compatibility with canonical model and existing workflow |
| Economics | Forward migration/integration cost versus continuing/building |
| Decision | ADOPT / INTEGRATE / ADAPT / PATTERN ONLY / BUILD / DEFER / REJECT |
| Exit | Migration and parity criteria, rollback, owner approval gates |

This rule is consistent with the strategy-lock ADR: research remains bounded, but a material evidence-backed superiority finding is an explicit reason to reopen and change a prior decision. See [ADR: Strategy lock and development change control](adr/2026-12-17-strategy-lock-and-change-control.md).
