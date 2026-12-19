# Project context — read this first

**Purpose:** This is the short operational briefing for continuing work on the Avito Content Studio project. Read this first at the start of a development cycle. It is intentionally concise and contains only current decisions, state and next priorities.

## Product objective

Build a reliable Content Studio for real-estate managers preparing fact-grounded Avito listings for new-build properties. The MVP outcome is one coherent manager journey from a ЖК passport to an edited, re-reviewed, manager-approved draft and clean Avito export. It does not publish to Avito.

## Canonical operator journey

1. Create or reopen one ЖК passport; add source material or facts.
2. Review facts, provenance, scope, freshness and applicability.
3. Select the exact apartment and construction stage.
4. Capture the buyer situation, goal, requirements, preferences and concerns in Buyer Brief/JTBD.
5. Generate through the existing copywriter, Copy Critic and New Build Acceptance. The system may retain alternatives; the manager sees one primary working draft by default and is not asked to run A/B tests or choose a conversion winner.
6. Edit only when needed; re-review creates a new immutable version with the same passport/lot/stage lineage.
7. Record the manager's decision against the exact version. Automated PASS is not human approval; approval does not transfer to a successor version.
8. Export title, description and structured characteristics for manual Avito placement. Export is not publication.

## Current implementation state

**Repository state: substantial implementation; complete browser/operator acceptance is not established.**

Implemented in the repository:
- Passport create/open, recent passport discovery, DOCX fact intake and source/provenance handling. The manager can add further buildings and apartments to an existing DRAFT passport; each addition creates a successor passport version.
- Fact review and applicability across complex/building/lot scopes. Managers can add allowlisted facts manually with an explicit provenance note; new observations remain CANDIDATE until separately reviewed.
- Developer-site collection with registered source, bounded same-origin crawl, explicit page-to-subject mapping and CANDIDATE facts; no automatic fact verification.
- Selected-lot readiness and Buyer Brief/JTBD evidence separation.
- Existing copywriter pipeline with Copy Critic and New Build Acceptance.
- Edit/re-review, immutable content versions, history, version-bound manager decisions and Avito-ready export.
- System-owned alternatives; one primary draft is the default manager experience.
- Focused CI and disposable PostgreSQL integration coverage for selected repository workflows.

Do not infer that all these capabilities have passed a real browser journey or live agency acceptance. CI proves only the checks actually executed.

## Non-negotiable product and safety rules

- No invented property facts. Unknown or unsupported information stays missing/NEEDS_DATA.
- Never transfer apartment-specific facts to the ЖК or another apartment.
- Every fact must retain provenance, scope, freshness and applicability.
- Stale passport/version state must not be approved or exported.
- Edits create successor versions; approval is exact-version only.
- Automated acceptance is separate from the manager's decision.
- No export of unsaved, stale or unreviewed content.
- The manager reviews facts and approves the exact draft; the system owns experiments and performance learning.
- No live OpenAI/API spend, paid hosting, Render, Avito/CRM account access, autonomous publication or owner-side technical setup without explicit authorization.

## Current priority

Complete and simplify the canonical manager journey. Prefer the largest remaining user-visible gap over isolated technical hardening or new subsystems. Do not expand CRM, ROMI, analytics, budget optimization, publishing automation or hosting before the Content Studio MVP is coherent.

Before selecting the next task:
1. Read the current [Roadmap](ROADMAP.md).
2. Check the latest main commit and CI state.
3. Inspect the relevant UI-to-export path and identify the actual unfinished operator transition.
4. Choose one scenario and complete it as one coherent delivery.

## Evidence still deferred

- Full browser-driven manager acceptance.
- Live persistent PostgreSQL deployment/restart acceptance outside disposable CI.
- Live OpenAI output quality and real listing acceptance.
- Authorized collection against representative real developer websites.
- Actual Avito placement, conversion lift and business impact.

These are not reasons to ask the owner to provision infrastructure or to stop repository-verifiable work. State them honestly and continue with available work.

## Documentation authority

When documents conflict, use this precedence:
1. Explicit owner decisions in the current project context.
2. [Mandatory Development Method](DEVELOPMENT_METHOD.md) for how work is done.
3. [Roadmap](ROADMAP.md) for current product scope, priority and completion gates.
4. [Architecture](ARCHITECTURE.md) for system boundaries and domain rules.
5. Domain standards/contracts linked from the roadmap and architecture.
6. Acceptance status and audit documents as evidence/history, not as the source of current priorities.
7. Archived roadmaps and legacy UI descriptions are historical only.

Do not read chronological history or all documentation by default. Open a specialist document only when the chosen task depends on it.
