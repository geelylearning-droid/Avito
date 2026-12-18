# Unified Copywriting Skill — Synthetic Acceptance Walkthrough

**Date:** 2026-12-18  
**Entrypoint:** `skills/avito-real-estate-copywriting/SKILL.md`  
**Method:** manual scenario walkthrough against the skill and acceptance matrix. These are synthetic decision tests, not runtime/application integration tests, not tests of real listings and not conversion evidence.

## Result

**15/15 scenario decisions are consistent with the intended policy** when the specified inputs are supplied. This confirms internal decision logic at the instruction level only. It does not certify a real LOT passport, Notion asset, channel permission, manager SLA, deployed application or publication readiness.

| ID | Input fixture (synthetic) | Expected decision | Walkthrough |
|---|---|---|---|
| UC-01 | NEW_BUILD LOT; all critical facts VERIFIED/current; asset READY, approved, rights/scope/channel/owner/SLA confirmed | Generate copy and one CTA; run new-build publication gate | PASS — no rule permits bypassing the specialist gate; output remains conditional on all mandatory fields. |
| UC-02 | NEW_BUILD LOT; no approved asset or confirmed SLA | NOT_READY; request missing asset/owner/SLA | PASS — do not promise a presentation or invent a delivery time. |
| UC-03 | RESALE LOT; sufficient verified facts; no lead magnet | Generate concise copy with ordinary relevant chat/viewing CTA | PASS — lead magnet is optional outside the stricter new-build profile. |
| UC-04 | RENTAL LOT; rent, deposit, fee, availability and move-in details verified | Generate rental copy and ordinary next step | PASS — no forced new-build mortgage/PDF asset. |
| UC-05 | CIAN/YANDEX_REALTY; generic service pitch or off-platform delivery proposed | Reject/rewrite; unresolved current policy = NEEDS_CURRENT_VERIFICATION | PASS — platform-specific gate blocks copying an Avito CTA without review. |
| UC-06 | AVITO; current official rule for proposed attachment/contact mechanism cannot be verified | Use only a conservative verified in-platform action or flag policy | PASS — skill does not claim unverified permission. |
| UC-07 | Critical price/availability/date/mortgage value is STALE, CANDIDATE or CONFLICTED | Exclude claim; block where critical | PASS — factual status and readiness outrank copy quality. |
| UC-08 | Multi-phase complex; fact applies to one building only; no applicability relation | Keep within BUILDING scope | PASS — no phase-wide propagation. |
| UC-09 | Asset exists but expired, rights pending, manager decision pending or channel not allowed | Asset unavailable for promise | PASS — asset registry fields are checked; select another action or ask manager. |
| UC-10 | Buyer asks for 5 options; only 2 matching current lots exist | Promise at most 2, or avoid count-specific promise | PASS — no invented inventory/hidden stock. |
| UC-11 | Buyer asks for view from target floor; video is from another floor/phase | Label actual footage scope; do not claim target-floor footage | PASS — media scope and target scope remain separate. |
| UC-12 | Mortgage comparison; assumptions/date/eligibility vary | Show assumptions and limits; no approval/rate guarantee | PASS — a calculation is not a promise of eligibility. |
| UC-13 | CTA promises a result; first reply starts by asking for phone | Rewrite first reply to deliver promised useful value first | PASS — fulfilment precedes qualification. |
| UC-14 | QUICK / FULL / DIAGNOSE invoked | Respect mode-specific output contract | PASS — QUICK stays concise; FULL exposes reasoning/evidence; DIAGNOSE evaluates before rewriting. |
| UC-15 | Editorial score is high but critical factual/platform gate fails | Publication remains blocked | PASS — score cannot override a hard blocker. |

## Cross-scenario observations

- One unified sequence is preserved: passport/preflight → buyer task and positioning → copy/narrative → lead magnet/CTA/fulfilment → property-type publication gate.
- CTA and lead-magnet files function as subordinate references; no parallel scoring/generation workflow is introduced.
- RESALE and RENTAL remain usable without a lead magnet. NEW_BUILD retains its distinct stricter publication gate.
- Platform selection is explicit. Current official rules must be rechecked at publication time; the skill does not freeze policy into permanent assumptions.
- The controlled Notion asset registry is the operational source for real deliverables in the interim. A missing or empty record is not interpreted as an available asset.

## Not covered / not passed

1. No manager-approved real LOT passport has been supplied and tested end-to-end.
2. The two current real Notion project passports are COMPLEX-level drafts, not publishable LOT passports.
3. The Notion asset registry currently has zero rows; no actual lead magnet is approved.
4. No owner has confirmed a real delivery SLA or first-response fulfilment.
5. The current official Avito rule for the exact proposed attachment/chat mechanism still requires verification.
6. No operator acceptance, real publication, integration test of the application workflow or conversion experiment has been performed.

## Next acceptance step

Use a real manager-supplied apartment LOT passport with current price/availability and source evidence; register one real deliverable in Notion, obtain manager/owner approval, verify its exact Avito delivery mechanism and test the first reply. Do not mark the skill production-accepted until this real operational loop succeeds.
