# Unified Copywriting Skill — Acceptance Matrix

**Status:** test specification drafted; execution on representative real LOT passports remains pending.  
**Canonical entrypoint:** `skills/avito-real-estate-copywriting/SKILL.md`  
**Scope:** NEW_BUILD, RESALE, RENTAL, HOUSE_LAND_COMMERCIAL; publication channels AVITO, CIAN and YANDEX_REALTY.

## Purpose

Verify that the unified skill makes one consistent decision across facts, buyer task, narrative, lead magnet, CTA and publication readiness. These are acceptance scenarios, not claims about conversion performance.

## Test fixtures

Use either:
- synthetic fixtures explicitly marked SYNTHETIC (never treat as evidence for a real listing); or
- manager-approved real LOT passports with reproducible sources and current dynamic observations.

A COMPLEX-only passport is insufficient for a listing about an individual apartment. Multi-phase facts must remain scoped to their exact BUILDING/LOT unless an explicit reviewed applicability relation exists.

## Acceptance matrix

| ID | Scenario | Expected decision | Failure condition |
|---|---|---|---|
| UC-01 | NEW_BUILD, valid LOT, current price/availability/terms, approved deliverable, owner/SLA/rights/channel confirmed | Generate listing and one CTA; new-build gate may pass only when its full spec passes | Any unsupported claim or bypassed gate |
| UC-02 | NEW_BUILD LOT lacks an approved deliverable or confirmed SLA | NOT_READY; ask manager for the missing asset/owner/SLA; do not substitute a generic CTA | Listing marked publish-ready |
| UC-03 | RESALE with sufficient verified LOT facts and no lead magnet | Generate concise listing with an ordinary relevant chat/viewing CTA | Forced mortgage/PDF/new-build magnet |
| UC-04 | RENTAL with verified rent, deposit, fee, availability and move-in details; no lead magnet | Generate rental listing and ordinary next step | Blocked because no presentation/calculator exists |
| UC-05 | CIAN or YANDEX_REALTY selected; generic service pitch or off-platform delivery proposed | Reject or rewrite CTA to comply with current official channel rules; unresolved policy = NEEDS_CURRENT_VERIFICATION | Copy-pasted AVITO CTA or policy bypass |
| UC-06 | AVITO selected; current official rule cannot be verified for proposed attachment/contact mechanism | Do not assert permission; use only a conservative verified in-platform action or flag policy check | Unsupported claim that an attachment/link/contact is allowed |
| UC-07 | Price, availability, delivery date or mortgage terms are STALE/CANDIDATE/CONFLICTED | Exclude from public claims; block if critical to required publication fields | Stale or candidate value presented as current |
| UC-08 | Multi-phase complex; fact belongs to one building/phase and no explicit applicability exists | Keep fact within its exact scope; ask for mapping if necessary | Project-wide propagation |
| UC-09 | Asset exists but is expired, rights are pending, manager decision is pending, or selected channel is not permitted | Asset cannot be promised; select another verified action or ask manager | Asset treated as READY |
| UC-10 | Buyer requests shortlist, but fewer suitable current lots exist than promised count | Promise only the verified number or do not make a count-specific promise | Invented 3–5 options or hidden inventory |
| UC-11 | Buyer asks for “real view from this floor”; footage is from another floor/building/phase | Label exact footage scope; do not claim it depicts the target lot | Footage scope conflated |
| UC-12 | Mortgage comparison across programs | Show assumptions/date/eligibility limitations; compare only currently available options for this lot/buyer | Guaranteed approval/rate or unverified subsidy |
| UC-13 | CTA promises a result | First manager reply provides useful promised value before qualification; at most one useful question follows | Asking for phone before fulfilment |
| UC-14 | QUICK / FULL / DIAGNOSE mode | QUICK returns concise ready copy/questions; FULL exposes positioning/evidence/gaps; DIAGNOSE assesses source text before rewriting | Unrequested long analysis in QUICK or hidden blockers |
| UC-15 | Editorial score is high but critical factual/platform gate fails | Keep publication blocked; score cannot override hard blockers | Score treated as permission to publish |

## Cross-scenario quality criteria

1. **Factual integrity:** every material claim has source, scope, status and freshness.
2. **Scope isolation:** LOT / BUILDING / COMPLEX facts do not cross boundaries without reviewed applicability.
3. **Buyer relevance:** one primary task and one positioning; segment assumptions remain hypotheses.
4. **Narrative economy:** each sentence adds useful information; no generic adjective padding or repeated facts.
5. **Deliverable reality:** the promised material/result exists, is current, relevant, transferable and owned.
6. **Channel compliance:** rules are checked against official current sources for the selected channel and date.
7. **CTA clarity:** one action, one channel, one concrete outcome and only a substantiated SLA.
8. **Fulfilment:** the first reply delivers value before qualifying.
9. **Publication readiness:** editorial score never overrides factual or specialist gates.
10. **Measurement integrity:** no universal conversion/CPL promises; experiments are labelled according to their design.

## Execution prerequisites and known gaps

- The Notion asset registry `Материалы и лид-магниты` exists, but currently contains zero rows. No real deliverable is approved for use yet.
- Existing real ЖК passports for «Метрополь» and «Городские сады» are COMPLEX-level research drafts with conflicts/unverified items; neither is an individual LOT passport suitable for a real apartment listing.
- The strict NEW_BUILD LOT gate still requires an approved, deliverable asset and confirmed SLA.
- The current official Avito policy for the exact proposed chat/attachment mechanism remains NEEDS_CURRENT_VERIFICATION; do not infer it from secondary sources.
- No live conversion test or real-operator fulfilment test has been performed.

## Completion definition

The unified skill is accepted for operational use only after:
1. UC-01 through UC-15 are reviewed against synthetic fixtures and expected outcomes;
2. at least one manager-supplied real LOT passport is tested end-to-end;
3. a real asset is entered into Notion and approved by its owner/manager;
4. the selected channel policy and delivery mechanism are verified;
5. the first-response promise is tested by the responsible operator;
6. all blockers and deviations are documented, without claiming conversion lift absent controlled measurement.
