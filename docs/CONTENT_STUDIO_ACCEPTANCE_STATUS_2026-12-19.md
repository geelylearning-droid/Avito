# Content Studio — acceptance evidence log

> **Historical/evidence document, not the live project brief or task queue.** It contains chronological implementation notes and CI references. Do not read it end-to-end at the start of each cycle. Current product state and priorities are in [Project context](PROJECT_CONTEXT.md) and [Roadmap](ROADMAP.md). Some early entries may describe intermediate UI states later superseded; use current code and authoritative product decisions when they conflict.

Updated: 2026-12-24

This document separates implemented functionality from a completed manager acceptance run. It does not claim that Content Studio is production-ready.

## Current lead-magnet rule — 2026-12-22

For every NEW_BUILD lot, the owner selects one primary lead magnet in the current passport version. The final selling copy must contain exactly one clear Avito-chat CTA naming that exact deliverable and explaining only its configured buyer value. A detailed ЖК presentation is the preferred option, but the generator must not default to it or substitute it for another owner-selected asset. The selected asset must match the current passport version. If no asset is selected or the asset does not match, do not fabricate an offer or use a generic chat invitation; the draft remains editable/exportable but acceptance is NOT_READY. Do not invent contents, availability, delivery timing or fulfilment promises. Mortgage calculations, approval, developer catalogues and viewing require their real data and fulfilment process.

This current rule supersedes earlier notes below that permit a generic property-specific CTA when no owner-selected deliverable exists. Historical alternatives remain only as a decision log, not current runtime policy.

## Implemented

- Passport-backed NEW_BUILD intake is the canonical workflow; the generic manual form remains an alternative path.
- Passport-backed generation uses a selected lot and eligible facts from the exact passport version.
- Generated title and description can be edited in place.
- `POST /api/property-passport/review-edit` verifies the source version and exact passport/lot context, then saves an immutable successor directly. It does not rerun Copy Critic or New Build Acceptance and does not require the passport to pass current readiness checks. Source claims, provenance and structured characteristics carry forward; stale diagnostics are cleared for the edited text.
- Saved passport-backed versions can be reopened when their passport version is still current and the selected lot remains available.
- Version history distinguishes editorial compliance, New Build Acceptance, and human operator decision.
- Optional owner decisions are recorded against exact versions; they do not gate generation, saving or export.
- Manager decisions use an inline history-card form. The reviewer label is an entered label, not identity verification.
- Structured characteristics, title, and description have separate copy actions.

## Current edit/save contract — 2026-12-20

- Switching to another passport or creating a new one now clears the prior generated listing cards/status and resets construction stage to unselected. The owner must explicitly choose a stage in the new object context; saved history remains available separately. Focused UI regression covers both open and create handlers.

- The current `review-edit` route performs a direct immutable version save. The UI explicitly reports that automatic diagnostics were not run for the edited version; it removes prior-version diagnostic output so stale results are not presented as applying to the successor.
- Focused regressions in `tests/content-studio-passport-readiness.test.ts` and `tests/content-studio-passport-edit-refresh.test.ts` protect the direct-save contract, preserved source lineage/characteristics and removal of stale acceptance metadata. Earlier chronological notes below describing mandatory re-review or manager approval are superseded by this current contract.

## Passport-backed edit re-review — 2026-12-24

- Extended the existing disposable-PostgreSQL migration-chain HTTP test through approved passport → generated listing → immutable manual edit → explicit `POST /api/property-passport/review-version`.
- The re-review reconstructs the selected presentation from the exact approved passport version and verifies the exact owner-selected title and configured buyer value in the final CTA. It persists the review result on the edited version without changing the saved title or description.
- Commit `f1c410657570564aac6584e08ee458626cc26505` introduced the route scenario; follow-up fixture correction `bc0222ceb41074f897c751bd6eea49e6f8e21bdf` uses the exact owner-provided offer title rather than an inflected paraphrase.
- CI run [51578916834](https://github.com/geelylearning-droid/Avito/actions/runs/51578916834) passed repository sanity, TypeScript, offline MCP sidecar health and **1,672 tests (1 skipped, 0 failed)**.
- This is synthetic HTTP/PostgreSQL integration evidence. It does not establish browser usability, live file fulfilment, buyer receipt or Avito publication.

## Latest repository verification — 2026-12-20

- Code commit `b2585473b4f1b24b696b5bb62ff7481c39031338` passed CI run [50644038074](https://github.com/geelylearning-droid/Avito/actions/runs/50644038074): repository sanity, TypeScript, **1,274 tests passed, 1 skipped, 0 failed**. Security scan [50644038065](https://github.com/geelylearning-droid/Avito/actions/runs/50644038065) also passed.
- The disposable-PostgreSQL integration now stops the Content Studio process after a presentation-backed listing has been generated and edited, starts a fresh process against the same database, and reads the saved successor through the real history HTTP route. It verifies the title, description, exact passport/lot/stage lineage, presentation attestation and structured Avito characteristics after restart.
- This is synthetic application-process restart evidence against a disposable PostgreSQL database. It does not establish production database operations, browser interaction, Android WebView clipboard behavior, live model quality, real offer fulfilment or commercial acceptance.

## Synthetic presentation CTA contract — 2026-12-20

- The deterministic demo no longer supplies fake `ReadyLeadMagnet` readiness, scenario-specific presentation contents or a 15-minute delivery SLA. It carries only the owner-managed presentation CTA label.
- All nine scenario variants now offer one final Avito-chat action to request the detailed ЖК presentation. The fixture test rejects invented presentation contents and timing.
- Synthetic New Build Acceptance remains `NEEDS_DATA`; the change does not manufacture production readiness, create an asset registry or alter the real passport lead-magnet path.
- CI run [50661430553](https://github.com/geelylearning-droid/Avito/actions/runs/50661430553) passed repository sanity, TypeScript and the full test suite; Security scan [50661430549](https://github.com/geelylearning-droid/Avito/actions/runs/50661430549) passed. This is deterministic repository evidence, not live-model, browser or commercial acceptance.

## Canonical NEW_BUILD CTA prompt — 2026-12-20

- Consolidated the OpenAI copywriter's presentation rules into one canonical policy scoped only to NEW_BUILD selling listings. The public listing must contain exactly one final Avito-chat CTA for the detailed ЖК presentation.
- Removed the contradictory instruction that a bare CTA is not a lead magnet and removed the overly broad scope that could apply the presentation CTA to every selling listing. Specialist skills and reference methods now point back to the canonical policy rather than restating it.
- The policy separates a mandatory copywriting CTA from evidence that a presentation file is attached, ready, approved, available or delivered. Missing asset metadata does not gate drafting, generation, editing, saving or export. Secondary mortgage/viewing offers still require real process and availability.
- Mocked-request regressions verify the policy appears once, is NEW_BUILD-only, does not depend on `leadMagnetAssets`, and is not overridden by missing asset metadata. No live OpenAI request was made.
- CI [50662280323](https://github.com/geelylearning-droid/Avito/actions/runs/50662280323) passed TypeScript and 1,294 tests (1 skipped); Security scan [50662280352](https://github.com/geelylearning-droid/Avito/actions/runs/50662280352) passed. Prompt text decreased by 2,230 characters (~5.1%) compared with the pre-cleanup version.

## Code-level verification

- PR #338 was merged as `261bea91fbac418631ca0a376f81b0e7a816afd5`; its CI reported 1091 passed, 0 failed, 1 skipped.
- PR #339 was merged as `1e3c84ecba50f22c0c442d57fe443db5c791ae91`; [CI run 50489798452](https://github.com/geelylearning-droid/Avito/actions/runs/50489798452) completed successfully.
- The HTTP smoke test starts Content Studio without `DATABASE_URL` and without `OPENAI_API_KEY`, then exercises the synthetic demo and its edit/re-review endpoint. This proves that the deterministic demo HTTP surface responds; it does not exercise passport persistence or PostgreSQL history. The current passport edit-save contract is covered separately by focused route/UI regressions and is a direct immutable save, not a re-review.
- An older PostgreSQL migration-chain fixture exercised a pre-simplification edit/re-review and optional manager-decision path with an intentionally incomplete lead magnet. Treat its NEEDS_DATA/REVIEW outcomes and approval assertions as historical coverage of that earlier contract, not as the current owner workflow. The current edit-save contract is the direct immutable save described above; its focused regressions verify that edits do not rerun diagnostics or require readiness. PostgreSQL-backed persistence/restart and browser clipboard behavior remain runtime-unverified.
- The synthetic demo deliberately labels its facts and lead magnet as test-only. Its variants can still pass editorial compliance while the separate New Build Acceptance diagnostic reports `NEEDS_DATA`; that result is not an export restriction and does not establish real-world listing quality or publication readiness.

## Not yet accepted end-to-end

A PostgreSQL-backed browser acceptance run has not been completed. This is explicitly deferred because the owner has no local computer/workstation and does not want paid or expiring hosting. No owner-side setup or deployment is required. The `npm run content:doctor` command is only an optional developer utility for a future environment; it is not an action for the owner. The following remain runtime-unverified and must not block repository-first development:

1. Apply migration `0059_content_operator_reviews.sql` to the actual Content Studio database.
2. Create/open a passport and review facts with their provenance and applicability.
3. Generate from a selected lot, edit the content, and save an immutable successor without a mandatory diagnostic rerun.
4. Reopen the saved revision and verify passport/version/lot lineage and preserved structured characteristics.
5. Restart the server and confirm saved version history persists.
6. Copy the structured characteristics, title, and description and verify the resulting Avito-ready fields.

## Constraints and next milestone

- Synthetic data can validate mechanics; it cannot establish real listing quality, conversion lift, or business impact.
- No live OpenAI request or API spend without separate owner approval.
- No Avito/CRM live integration or publication.
- Render and other paid/trial hosting are out of scope unless the owner explicitly changes this decision.
- Do not ask the owner to provision PostgreSQL, run commands, configure secrets, or perform technical acceptance.
- Continue with repository-verifiable product work: close UX gaps, improve the deterministic fixture into a complete useful demo result where safe, strengthen fact-to-claim traceability, and make the output genuinely usable.
- Runtime persistence and browser acceptance remain future evidence gates, not current blockers.


## Interface simplification — 2026-12-19

- Kept the passport-backed NEW_BUILD workflow at the top as the primary route.
- Grouped the title/description experiment panels, financial center, competitor research and promotion-cost tools under one collapsed “Дополнительные инструменты” disclosure. Their existing DOM IDs and underlying handlers remain in place; this is progressive disclosure, not feature removal.
- Grouped the generic manual intake and critic-feedback summary under a separate collapsed fallback disclosure. The fallback remains available for resale, rental and cases where the passport flow does not apply.
- Kept the passport history and synthetic demo outside those collapsed secondary areas.
- This is a source-level UI organization change. It has not been browser-accepted; no claim is made about mobile rendering or runtime behavior until a browser environment becomes available.
- GitHub Actions run 50491270578 was triggered for the first progressive-disclosure commit; repository-sanity passed. Typecheck/tests were still running at the last observation. The subsequent manual-fallback wrapper commit did not have a separately confirmed run at the time of this note.


## Pre-generation readiness panel — implementation

- Added a read-only endpoint backed by the same passport-to-copywriter preparation function used by generation.
- The UI displays selected lot/version, trusted fact count, intake state, hard blockers and review warnings before the manager starts generation.
- Blocking preflight results disable the generation button; review-only warnings remain actionable and do not become automatic blockers.
- This preflight does not call OpenAI. The actual generation route repeats the same checks server-side.
- A focused repository regression protects route authentication, exact-lot scope, no-model behavior and UI refresh triggers. Browser and PostgreSQL runtime acceptance remain deferred.


## Passport edit/re-review screen consistency — 2026-12-19

- After an edited passport-backed draft is saved as a new version and re-reviewed, the visible card now refreshes its readiness sentence, critic summary, and New Build Acceptance report from the new response.
- The readiness sentence requires both editorial compliance PASS and New Build Acceptance READY with zero hard blockers; a prior version's stale summary is no longer left visible.
- Added a focused source-level regression for the refresh targets and combined ready condition.
- This is repository-level implementation only. No browser/PostgreSQL runtime acceptance or live model request was performed.


## Passport draft publication-state contract — 2026-12-19

- Passport generation no longer derives publicationReady from a single variant's editorial PASSED status.
- The API reports automatedChecksPassed separately; this requires at least one variant with editorial compliance PASSED, New Build Acceptance READY, and zero hard blockers.
- A newly generated draft reports managerDecision: NOT_REVIEWED and publicationReady: false. An automated check cannot substitute for the append-only manager decision.
- The manager-facing status explicitly says that publication remains unavailable until approval.
- Added a focused regression to protect the API contract and visible status wording.
- Repository-level implementation only; runtime PostgreSQL and browser acceptance remain deferred.


## Per-version manager approval for passport edits — 2026-12-19

- A re-reviewed passport edit is saved as a new content version and retains `editedFromVersionId` lineage to the source version.
- The new version reports automated checks separately, starts with `managerDecision: NOT_REVIEWED`, and always returns `publicationReady: false`.
- The existing manager-review endpoint records decisions against the exact content version ID. Approval of an earlier version therefore does not transfer to its edited successor.
- The edit screen explicitly tells the operator that automated checks are not manager approval and do not authorize publication.
- Added a focused regression covering version lineage, separate automated state, the unreviewed default, and exact-version decision routing.
- Repository-level source checks only. Browser/PostgreSQL runtime acceptance remains deferred.


## Avito-ready listing export — 2026-12-19

- Passport-generated variants now expose separate copy actions for title and description, plus one full-listing action that composes title, description, and the confirmed structured characteristics for Avito.
- Each variant displays its exact content version ID, automated-check state, manager decision state, and an explicit publication-prohibited state.
- After re-review creates a new content version, the visible export status is refreshed to that new version ID and resets manager decision to NOT_REVIEWED.
- Added source-level regression coverage for separate copy actions, full-listing composition, version-specific status, and publication prohibition.
- Browser clipboard behavior and PostgreSQL-backed end-to-end execution remain deferred; no local runtime was available in this workflow.


## Passport-to-manager-review handoff — 2026-12-19

- Saved passport-generated variants now expose a direct action to open the existing manager-review history for the selected apartment.
- The handoff reloads persisted versions, locates the exact generated version by its content version ID, and reuses the existing manager-decision controls; it does not create a parallel approval workflow.
- Unsaved variants do not expose the persisted manager-review action.
- Added a focused source-level regression for the saved-only action, history loading, exact-version selection, and reuse of the existing review UI.
- End-to-end browser/database acceptance remains deferred.


## Version-bound manager approval and passport export refresh — 2026-12-19

- Manual text edits create a new immutable content version with `REVIEW` status and `editedFromVersionId`; the prior version and its append-only manager review remain unchanged.
- The new version does not inherit the previous `newBuildAcceptance` result and cannot be manager-approved until its own automated checks pass.
- Passport export status now refreshes from the persisted manager review for the exact content version when version history is loaded or reloaded.
- The export indicates manager-approved publication only when that same version has `APPROVED`, `PASSED`, `READY`, and zero hard blockers; all other states remain publication-prohibited.
- Regression coverage added for version lineage, removal of stale acceptance, preservation of the old review record, and live export-status refresh.
- Browser/database end-to-end acceptance remains deferred; CI is the available automated verification.


## Approval is not Avito placement — 2026-12-19

- Corrected the passport export status so manager approval is described as approval for manual publication, not as evidence that the listing has already been published.
- The status now separately displays automated checks, the manager's decision, approval for manual publication, and the fact that placement on Avito is manual.
- Manual-publication approval requires the same exact version to have PASSED, READY, zero hard blockers, and an APPROVED manager decision. REJECTED, NEEDS_CHANGES, missing reviews, and failed checks remain unapproved.
- Added regression assertions to prevent the interface from claiming that Avito placement occurred automatically.


## Server-side manager approval guard — 2026-12-19

- Manager approval is validated in the persistence layer, not only disabled in the browser: the exact content version must have `PASSED` and `newBuildAcceptance.status=READY` with an empty hard-blocker list.
- Added persistence-level regression coverage for refusing approval when editorial checks are not PASSED and for recording approval only when both automated gates pass.


## Full manager decision timeline — 2026-12-19

- Version history now includes every append-only manager decision for the exact content version, ordered from oldest to newest, with decision, reviewer label, timestamp and rationale.
- The latest decision remains the authoritative state for the export/manual-publication gate; earlier decisions are retained for audit and do not grant approval to a successor version.
- Added regression coverage for store mapping and expandable UI history. GitHub Actions run `50505877939` passed repository sanity, TypeScript and the full suite (1,123 passed, 0 failed). Browser/PostgreSQL target-runtime acceptance remains deferred.


## Export-state wording consistency — 2026-12-19

- Initial passport drafts, generation summary and edited revisions now use the same four-part distinction: automated checks, manager decision, approval for manual publication, and manual Avito placement.
- This removes the remaining older wording that could be read as if the system itself publishes or blocks an automated publication action.
- Added regression coverage for initial and edited export states; no publication integration or API call was introduced.


## Source-bound passport edit context — 2026-12-19

- Passport-generated variant cards now retain the exact passport ID, immutable passport version, selected lot ID and construction stage returned by the server.
- Saving an edit and rerunning review now sends those card-bound values. It no longer reads the currently selected workspace passport, lot or stage, so switching workspaces cannot silently retarget an existing draft.
- The server still independently verifies that the original content version belongs to the supplied passport snapshot, lot and angle, and refuses stale passport versions.
- Added a focused regression test for source-context rendering and edit request binding.
- A prior CI run for the preceding wording change failed one stale assertion that still expected the old generic publication wording. The assertion has been aligned with the four-part manual-publication/Avito-placement contract; the new source-binding changes have not yet received a completed CI run.


## Reopening historical versions in the passport editor — 2026-12-19

- Fixed the history-to-editor handoff: the reopened card now restores the original passport ID, passport version, selected lot ID and construction stage from the saved version metadata.
- The existing edit/re-review handler therefore receives the same source context as it does for a card created directly after generation.
- Added regression coverage for all four fields and the legacy UNKNOWN construction-stage fallback.
- CI for the preceding export-copy assertion was known to fail on an outdated expected phrase; that assertion was corrected. New source-context changes and this follow-up have not yet been verified by a completed CI run.


## Reopened historical version — complete Avito export surface — 2026-12-19

- Reopening a saved version now restores the same complete export essentials as a newly generated variant: title, description, the version's own structured characteristics, and copy-all.
- The reopened card displays the exact content version, automated-check state, that version's manager decision, manual-publication approval, and manual Avito placement as separate facts.
- The approval state is reconstructed from the saved version's own manager decision and acceptance data; no decision is inherited by a newly edited successor version.
- After re-review, the status resets to NOT_REVIEWED and uses the consistent wording “approval for manual publication: not approved · Avito placement: manual”.
- Added a focused source-level regression. Browser clipboard behavior and PostgreSQL-backed end-to-end acceptance remain deferred.


## Structured characteristics survive edit/re-review — 2026-12-19

- Fixed a version-lineage gap: a newly re-reviewed version now carries forward the structured Avito characteristics from the exact original content version's generator metadata.
- Reopening an edited successor therefore restores its own saved characteristics, and copy-all continues to read them from that same version card.
- Added a focused regression assertion for the review-edit persistence contract. This is repository-level verification; PostgreSQL/browser runtime acceptance remains deferred.


## Reopened-version export baseline and copy actions — 2026-12-19

- CI run `50508318895` passed both `repository-sanity` and `typecheck-and-tests` after correcting the history-card test selectors.
- Export now refuses to copy edited-but-unsaved title/description/full-list text. The comparison baseline is tied to the exact saved version and advances only after successful re-review; generated and history-restored cards both restore that baseline.
- Full export reads structured characteristics from the same version card. Reopened history cards now also expose a separate characteristics-only copy action, using the same card-local source.
- Browser clipboard behavior, PostgreSQL runtime persistence and operator acceptance remain deferred; CI success is repository-level evidence only.


## Historical export actions — CI verification — 2026-12-19

- GitHub Actions run `50508611023` passed both `repository-sanity` and `typecheck-and-tests` after adding the structured-characteristics copy action to reopened history cards.
- The action is inside the exact history-version card and uses the existing card-scoped copy handler. The full-list action remains card-scoped as well.
- This confirms repository-level typecheck and regression coverage; browser clipboard and PostgreSQL runtime acceptance remain deferred.


## Source-context history restoration — verification reconciliation — 2026-12-19

- The earlier note saying that source-bound edits and history restoration had not yet received CI verification is superseded.
- GitHub Actions run `50508318895` passed repository sanity, TypeScript and the full test suite after the history-card selector correction. It includes regression coverage for restoring the exact passport ID/version, selected lot and construction stage (with the legacy `UNKNOWN` fallback).
- The follow-up history export action was separately verified by successful run `50508611023`; the documentation reconciliation itself passed run `50509806253`.
- Browser, clipboard and configured PostgreSQL runtime acceptance remain deferred.


## Passport freshness at manager approval — 2026-12-19

- A saved copy version now carries an approval-time freshness check against `property_passport_versions`.
- Manager approval is refused if the latest passport version is newer than the one used to generate the copy, or if the stored passport ID/version metadata is incomplete.
- This closes the gap where a previously passing listing could be approved after the source passport had changed.
- Focused store tests passed in CI run `50510539231` (run 4683). The additional real-PostgreSQL migration-chain test in commit `3e1b0361286cde668020b4b7990cfad6d82ca001` passed CI run `50510599675` (run 4684).
- Browser/operator acceptance remains deferred.


## Transactional passport freshness and post-approval invalidation — 2026-12-19

- CI run 50510854054 (run 4690) passed the shared advisory-lock implementation, TypeScript, unit tests and repository sanity.
- Both passport version creation and manager approval use the same transaction-scoped advisory lock keyed by passport ID. Approval now compares freshness and appends the manager decision in one transaction.
- A further read-model/UI guard is implemented: version history compares the exact source passport version with the current latest version. If the passport advances after approval, the historical approval remains auditable but manual-publication eligibility is withdrawn.
- Unit and PostgreSQL migration-chain regressions cover the current/stale history state. CI run 50511001523 (run 4694) passed repository sanity, TypeScript, unit tests and PostgreSQL migration-chain integration.
- No browser acceptance or external Avito publication is claimed.


## Unified publication status across operator views — 2026-12-19

- One shared client-side status function now drives the passport export card, saved-version history and reopened historical editor.
- Manual-publication eligibility requires PASSED + New Build Acceptance READY with zero hard blockers + manager APPROVED + current source passport.
- History explicitly renders the eligibility state; the approval button uses the same readiness and source freshness gates.
- CI run 50511621555 (run 4702) passed TypeScript, the full test suite and repository sanity.
- Browser/operator acceptance and actual Avito placement remain deferred/manual.


## Stale passport export protection — 2026-12-19

- Passport-backed cards now retain explicit source freshness. Refreshing a passport immediately compares its latest version with every open card for that passport; if the source has advanced, or lineage is incomplete, title, description, structured-characteristics and copy-all actions are disabled. History refresh also applies the persisted source-freshness read model.
- The delegated copy handler checks freshness independently of button state. History cards restore their version-specific freshness; successful re-review creates a current successor and restores copy availability there.
- Feature commits 389ca17bbf6615168326a8ef0528f891258e59ee, ae7f04b3d2c7e5dd1da249fcc19e397759c2fcca and a8c95e234e15b73702ed2b29f7e30f7a1f21c843; regression commits 71772bc232637b6746afaeac1b8d0dd8c1a52812, aad516134babf70aeb791208aaf2675ec9a296cb and aa2c52b3630c43fb5ed3a722359b92056240f210.
- CI run 50512220357 (run 4713) passed TypeScript, the full test suite and repository sanity; follow-up docs run 50512269446 (run 4714) also passed. Browser/clipboard acceptance remains deferred.

## Passport history refresh race protection — 2026-12-19

- Passport version-history requests now capture the initiating passport ID and use a monotonic request sequence. Responses and errors from an earlier request or previously opened passport cannot overwrite the current workspace or invalidate export cards for the wrong passport.
- The first CI attempts exposed one stale source-level assertion that still expected the pre-guard workspace-state expression. The assertion was corrected to require the captured `requestedPassportId`; the implementation itself was not weakened.
- Feature commit `529da5b1201bc2060680dcf192f45c8fffae587b`; focused regression `f7d11999262fbbecb2702d21fa93c8fa1ed1f3bd`; stale assertion correction `f5b01a5c72db93443671a4d5af45c5086f16b0a5`.
- CI run `50512790954` (run 4723) passed TypeScript, the full test suite and repository sanity. Browser-level concurrent-switch acceptance remains deferred.


## Passport workspace switch readiness reset — 2026-12-19

- Opening an existing passport through the primary workspace control and creating a new passport now both rebuild the apartment selector and refresh the shared fail-closed readiness panel.
- This prevents a previously selected apartment or a READY result from the prior passport from remaining visible or enabling generation after the workspace changes.
- Feature commit `8d2a781cde21ded3c9b75a78ce622683848013e6`; focused regression `0c2a694d775491b707a5a2da80a51ffc9d0b2e22`.
- CI run `50512999530` (run 4726) passed the implementation/typecheck and repository sanity; run `50513046735` (run 4728) passed the focused regression, full test suite and repository sanity. Browser-level workspace-switch acceptance remains deferred.


## Passport fact-registry refresh race protection — 2026-12-19

- Fact-registry requests bind to the passport ID, version and fact snapshot that initiated them. A monotonic sequence and current-passport check prevent delayed responses or errors from an earlier passport from overwriting the visible registry for the newly opened passport.
- Snapshot review rationale is resolved against the initiating snapshot rather than mutable workspace state.
- Regression coverage added for stale response rejection, captured passport context and stale error handling. CI run `50513188845` (run 4730) passed TypeScript, the full test suite and repository sanity. Browser-level concurrent-switch acceptance remains deferred.


## Passport fact decision and applicability write isolation — 2026-12-19

- Manager fact-review and applicability create/revoke operations now capture the initiating passport ID and expected version. A response is applied only while that same passport/version remains active; stale errors do not overwrite the new workspace status.
- Server expected-version checks remain authoritative. Focused source-level regression coverage added. CI run `50513563036` (run 4738) passed TypeScript, the full test suite and repository sanity. Browser-level switch-during-write acceptance remains deferred.


## DOCX upload and mapping snapshot isolation — 2026-12-19

- DOCX upload and mapping now bind to the passport ID, version and artifact selected when the operator initiated the action. Server routes reject stale expected versions with HTTP 409; UI ignores late responses after a workspace switch.
- Upload download links use the returned artifact identity and captured passport ID.
- Feature commit `4164641a5a83091d8a88d3db7bf5ed2a3188abcb`; UI regression `1d997af5f6d5531f6744edb6e749e55088aa75d8`; API regression `ae45b419305c8c13f46227763d40e8f6e574e106`.
- CI run `50513813964` (run 4741) passed `repository-sanity` and `typecheck-and-tests`. Browser-level switch-during-upload/mapping acceptance remains deferred.


## DOCX mapping subject integrity — 2026-12-19

- Mapping UI now requires a concrete target subject for each field: exact complex, building or lot ID. It no longer assigns every building/lot fact to the first object by default.
- Candidate adapter deduplicates by canonical fact key, document locator, scope and subject to avoid duplicate semantic facts from equivalent field aliases.
- Focused source and adapter regressions added. CI run `50514183703` (run 4747) passed TypeScript, all tests and repository sanity.


## Generic draft approval contract — 2026-12-19

- The generic `POST /api/draft` route now returns `copyChecksPassed` as an automated editorial signal, `managerDecision: NOT_REVIEWED`, and `publicationReady: false`. Automated PASS cannot approve a draft for publication.
- Regression coverage asserts that this route never derives publication readiness from an automated PASS.
- Initial CI runs #4745 and #4746 exposed a TypeScript error in a DOCX mapping test assertion from the preceding source snapshot; the malformed assertion is absent from the current main file. Fresh CI verification is pending.


## Stored DOCX re-open workflow — 2026-12-19

- Reopening a passport now restores the extracted text/table fragments from the stored DOCX original. A document selector supports multiple uploads; mapping and download actions follow the selected artifact ID.
- Opening or creating another passport clears the previous document's fragments and selected artifact before loading new content.
- The extraction endpoint verifies latest passport membership and stored artifact metadata/hash before parsing.
- Focused UI and route regressions added. CI verification pending; live PostgreSQL/browser acceptance remains deferred.


## Generic draft result-card status — 2026-12-19

- Immediately after generic generation, each result card displays its automated text-check status separately from manager approval and publication permission: manager decision not made; publication not permitted.
- Persisted manager-review controls remain in saved-version history and remain tied to exact content version IDs.
- Original feature commit `4c362c620e3a93ed59b40bcca65f2770bb8c93f3`; later restoration commit `8f9fe161c7d1e6cdd6b6f83c345799b351f50b41`. Current combined verification is pending in CI #4764.


## Generic edit-save lineage — 2026-12-19

- Generic generated cards retain the originating property ID. Save operations refresh that exact property's history instead of trusting the current history selector.
- The client requires a distinct successor version ID from the API and reports it; the original version remains in history, and manager review remains attached to its exact version ID.
- A raw text edit creates a REVIEW successor and drops prior New Build Acceptance. The previous automated acceptance and manager decision are not inherited.
- Feature commit `8220ae9a2daf516c759b883e9e14a755fd766e5d`; regression commit `dc72d62c77195bd48d35723b40e418f87044c01e`. CI #4760 found stale assertions and a status-copy regression; fixes are in `8f9fe161c7d1e6cdd6b6f83c345799b351f50b41` and `0977134fe2f7475b7cb4dab8fe1227a6cd4ef51a`. Current CI #4764 pending.


## Version-scoped manager decision regression — 2026-12-19

- PostgreSQL migration-chain integration now verifies that approval on an original version does not appear on an edited successor, the raw edited successor remains unapprovable while status is REVIEW, and the original approval remains intact after the rejected successor approval attempt.
- Test commit `6e95b18e38d6a76a46653f59d06b16e07d3b720e`; CI #4768 pending. P1.70 status assertion fix is in `73c86c99e2fb09b263806bbd4033d676017d9efd`; CI #4767 pending.


## Edited-copy passport intake gate — 2026-12-19

- Re-review now preserves the initial-generation rule: when the selected passport's intake status is not READY, an otherwise PASSED edited copy is downgraded to REVIEW and cannot be manager-approved.
- This closes a path where editing could weaken the original passport readiness requirements. Focused regression added in `tests/content-studio-passport-edit-refresh.test.ts`.
- Implementation `630e58c14d5b78db383492baec3419edc79011f4`; test `ae6450ac89ff53c9d387a70dc2c04940decc9fa8`; CI verification pending.


## Generation request context isolation — 2026-12-19

- Generation results are accepted only while the initiating passport ID/version, lot, construction stage and request sequence remain current.
- Pending generation is invalidated immediately when the operator changes lot/stage or initiates opening/creating another passport, before the workspace request resolves.
- Stale responses, errors and cleanup handlers cannot overwrite the current workspace state. Focused source regressions cover both response matching and switch-intent invalidation.
- Implementation commits: `0548d4dacffa16455b2a0662f0477d6dfa36e21d`, `67faa1c8bc2a24969b7e1c6a63dcd0551d8ba1bb`; test commits: `963b69e7ade0fd4a87e89516f3f9446f06d2d595`, `70e4a7ae209b3b412a8821d00f06994645db7e72`. CI verification pending.


## Passport workflow navigation and fact applicability order — 2026-12-19

- Fact applicability is now positioned after fact review and before generation, in a collapsed optional section. Existing handlers, fact IDs, and server-side applicability validation are unchanged.
- Primary workflow navigation now includes review/export and saved history/manager decision destinations.
- CI #4788 passed the ordering/navigation-independent part of the change (TypeScript, full suite, repository sanity). CI #4791 covers the final history navigation addition and is pending. Browser-level usability remains deferred.


## Manager-facing passport fact registry — 2026-12-19

- Fact statuses and object scopes are now displayed in Russian operator language instead of internal enum values.
- Default cards prioritize the fact, its status, scope, normalized value and source. Detailed extraction/provenance metadata remains available in an expandable section; no evidence or policy fields were removed.
- Presentation-only change; the underlying fact validation and copywriter eligibility rules are unchanged.
- Implementation `2cafff0eef183853ac984aeda9db6aa6569be0a0`; regression `d06083e6fbe20f1691073935490b87ae99c0d7ce`; filter-label refinement `628ddc908f282a1fe919ca04e692212f0114dcf9`; filter regression `e132d457b6f776ea4473e4000dd8f1f8967ebab7`. GitHub Actions run `50517114340` (run #4795) passed repository sanity, TypeScript and the full test suite.


## Deterministic passport-backed PostgreSQL lifecycle — 2026-12-19

- Commit `3a8efd2df8dbc3c02be4956447da2a4d24f059dc` extends the existing disposable-PostgreSQL migration test to invoke the existing passport copywriter pipeline with a deterministic model, persist all three angles, edit and actually re-review a successor, record a version-specific manager decision, and read back history/export fields.
- CI run #4832 (`50523906906`) passed repository sanity, TypeScript and the full test suite. Security scan #22 (`50523906895`) also passed.
- This is verified against a disposable PostgreSQL database in CI, not a deployed database or browser session.
- The fixture deliberately does **not** create a fake operational lead magnet. Acceptance correctly returns `NEEDS_DATA` / `ready_lead_magnet_missing`; the edited version remains `BLOCKED`; the manager records `NEEDS_CHANGES`; publication readiness remains false.
- **Historical gap — closed in P1.75 below:** the passport-backed copywriter now derives operational ReadyLeadMagnet evidence from a rights-confirmed, manager-approved media/artifact in the exact approved snapshot. The workflow remains manual-delivery only; this does not prove a buyer received the asset or authorize Avito publication.

## Explicit manager approval of passport versions — implementation added

- Added `approvePropertyPassportVersion`: only a current `DRAFT` snapshot can be approved; manager identity and timestamp are required; the complete passport must validate as `VALID` with no review/block issues.
- Added authenticated `POST /api/property-passport/:id/approve`, requiring the exact expected version and an explicit confirmation flag. The route appends a new immutable `APPROVED` version using the existing PostgreSQL passport store; stale/concurrent writes return conflict; previous snapshots are not modified.
- Added a primary-workspace manager action with an explicit confirmation prompt. Passport approval is explicitly separate from copy approval and actual Avito placement.
- Coverage: pure fail-closed approval tests, server route/UI contract test, and PostgreSQL migration-chain persistence/read-back assertion. CI run #4851 (`50524983957`) passed repository sanity, TypeScript and the full test suite; security scan #41 (`50524983945`) passed. The PostgreSQL test uses a disposable CI database; browser/operator acceptance and a deployed runtime are not claimed.
- Next: attach a pre-existing, rights-cleared deliverable artifact to a passport media record with confirmed owner, approval, validity, Avito-chat channel and delivery SLA, then derive and pass a version-bound `ReadyLeadMagnet` into the existing pipeline.

## Passport-bound lead-magnet handoff — implemented (2026-12-19)

- Added the passport workspace action and authenticated POST /api/property-passport/:id/lead-magnet route. The operator selects an existing passport artifact and an exact ЖК/building/lot subject, then records title, responsible owner, validity, deliverable description, Avito-chat delivery channel and a concrete SLA/process reference.
- The route requires explicit rights and delivery-readiness confirmations, checks the exact expected DRAFT version, verifies the artifact/source/subject relationship, rejects duplicate attachments and expired assets, and appends a new immutable DRAFT snapshot. Rights and operational approval are attributed to the authenticated manager.
- Passport approval is a separate gate: editorial single-lot drafts may inspect a DRAFT version, but batch generation and XML export require the exact APPROVED passport version.
- ownerSelectedLeadMagnetsFromPassportVersion resolves exactly one explicit owner selection for the selected lot, respecting LOT over BUILDING over COMPLEX scope. It passes the selected title and buyer-value summary to the copywriter even when the file is not operationally ready; no fallback offer is substituted.
- Operational readiness remains separate. Only an asset with ready/approved/deliverable metadata, a passport-linked artifact reference, a syntactically valid SHA-256 value and exact passport-version/media binding can satisfy the lead-magnet readiness check. This is a metadata/reference check: the current readiness function does not fetch the file to prove that it can be retrieved, nor does it prove that a buyer received it. The batch XML feed additionally requires compliance PASSED, editorial acceptance READY, an approved non-superseded passport, and valid Avito category fields. No client-supplied operational evidence is accepted.
- Generated content versions retain any available exact asset attestation in generator metadata. Re-review reconstructs evidence from the exact passport snapshot; stale or unapproved passport versions remain blocked from XML export.
- Regression coverage: exact owner selection and scope precedence, preserving the selected CTA input when its artifact is missing or invalid, strict readiness blocking, and approved-passport/XML gates.
- Scope boundary: this is a manager-attested operational promise for manual delivery in Avito chat. It does not send files automatically, verify buyer receipt, or publish listings. Browser acceptance and real operator delivery remain deferred.

## Manager-facing comparison of generated variants — implemented in source (2026-12-19)

- Reused the existing passport variant comparison; no new score or separate review workflow.
- Each candidate now shows a human-readable angle, the Buyer Brief task it addresses, its primary argument and narrative logic, plus existing editorial strengths, weak areas and blockers.
- The technical ordering is explicitly described as readiness/editorial ordering only, not a recommended content winner or a conversion forecast.
- The manager remains responsible for reading all texts, choosing the primary variant and separately recording the exact-version manager decision.
- Regression test protects these statements and the manager-facing angle labels.
- Commit 9bb2745 contains the comparison renderer update; commit f0eb2a3 adds its regression.
- CI for f0eb2a3 is the authoritative verification run: https://github.com/geelylearning-droid/Avito/actions/runs/50531028486
- Browser/operator acceptance remains deferred. This implementation is source-level verified only; it does not prove that the rendered screen is intuitive or that any copy converts better.


## System-owned variant presentation — 2026-12-19

The synthetic operator walkthrough now follows the same low-cognitive-load rule as the passport-backed workflow: one primary draft is shown by default, while additional editorial variants remain available in a collapsed optional section. Editing and re-review still target the selected scenario and angle. The API continues to generate all three variants for system-side evaluation; the UI does not ask the manager to compare or select a conversion winner. This is presentation only, not a measured performance result. Synthetic lead-magnet evidence remains test-only and cannot satisfy production readiness.


## Passport inventory extension — repository implementation

The passport workspace now exposes an operator action to add another apartment to an existing building or add a new building (optionally with its first apartment). The API validates the exact expected passport version, accepts mutations only on the current DRAFT version, reuses the existing domain application function, and persists the structural change as an immutable successor version. The UI refreshes the selected-lot list, applicability controls, readiness and history from the returned snapshot.

Focused regression coverage verifies the UI affordance, version-bound API contract, immutable successor persistence and workspace refresh. This is code-level evidence only; a real browser/PostgreSQL manager acceptance remains deferred.


## Manual passport fact entry — repository implementation

The passport fact registry now has an operator form for adding an allowlisted fact to an exact complex/building/lot subject. The application layer validates the key/scope pairing, subject membership, value, manager provenance and registered OPERATOR_CONFIRMATION source. It appends a MANUAL_CONFIRMATION evidence record and a CANDIDATE observation, then the API persists an immutable successor DRAFT version with expected-version protection. The UI refreshes fact review, registry and version history. Manual entry never self-confirms a fact or bypasses existing source-authority/recheck policy.

Focused tests cover domain validation/immutability and the UI/API version-bound contract. Browser and persistent PostgreSQL acceptance remain deferred.


## Manual fact entry follow-up — reopened workspace and scope mapping

A follow-up correction aligns the manual-entry allowlist with the exact `scope|factKey` values already used by the UI. This enables valid building-level and lot-level entries without weakening scope checks. Both passport reopen paths now initialize the form's subject choices, and adding a building/apartment refreshes those choices. Fact-entry completion also refreshes selected-lot readiness. Regression coverage protects each transition.


## CI correction — manual fact route parsing

The first CI run for manual fact entry caught a malformed regular-expression literal in the new POST route (the URL slashes were double-escaped in TypeScript source). The route now uses the same valid pathname pattern as the neighboring passport endpoints, with a focused regression assertion. The earlier failed run was caused by this syntax error; its two server-start integration failures were downstream effects of the same parse failure.


## Manual fact review continuity — repository implementation

The manager fact-decision flow now rebuilds the review queue from the returned immutable passport snapshot and refreshes the selected apartment's readiness after every decision. This prevents the workspace from retaining a stale generation gate after a candidate is confirmed, rejected or corrected. A completed recheck remains distinct from approval and is not offered repeatedly for the same current observation.

Corrections to volatile offer facts (price, availability, mortgage, installment and related terms) now create a new CANDIDATE observation rather than prematurely marking it OPERATOR_CONFIRMED. The manager must perform a separate evidence-linked currentness recheck and then explicitly approve it. The volatile-fact policy is shared between validation and review decisions. Focused regression tests cover the correction → recheck → approval lifecycle and the UI readiness refresh.

This is repository-level evidence only. Browser-driven manager acceptance and a persistent live PostgreSQL workflow remain deferred.


## Primary-draft action clarity — 2026-12-19

- Updated the passport-backed generation action to say “Создать основной черновик” rather than “Сгенерировать варианты объявления”. The adjacent explanation makes clear that the system retains additional editorial variants for internal evaluation; the manager is not expected to compare them or select a winner.
- The existing behavior is unchanged: generation still produces the system-side variants, presents one primary working draft, and keeps alternatives collapsed under an optional section.
- Added a focused UI contract regression. This is repository-level evidence; browser/operator usability remains deferred.


## Exact-version Avito export gate — implementation added (2026-12-20)

- Copy controls for title, description and structured characteristics now remain disabled for newly generated drafts and for every version without an explicit manager approval.
- The clipboard handler independently checks the exact card's approval state and fails closed; disabled UI controls are not the only protection.
- Approval state is refreshed from persisted content-version history after the manager records a decision. A NEEDS_CHANGES or REJECTED decision leaves export closed.
- Editing and re-review creates a successor version, resets its approval state and keeps all copy controls disabled until that successor is separately approved.
- Passport changes invalidate export for versions tied to the previous passport snapshot. Structured-characteristic copying is bound to the exact primary content version rather than being an unversioned side card.
- Added focused regression coverage for initial lock, exact-version approval refresh, stale passport state, clipboard guard and successor-version invalidation.
- This is repository-level UI/contract evidence. CI and browser/operator acceptance must be reported separately; Avito placement remains manual.


## Generic history copy bypass closed — 2026-12-20

A final route audit found that the secondary generic version-history workspace had its own “Копировать текст” action. Passport-backed versions now carry explicit passport-bound and exact-version export eligibility metadata in history; the copy button is disabled unless that version is approved, and its clipboard handler independently rejects unapproved or stale passport versions. Generic non-passport drafts retain their existing copy behavior. A focused regression test covers the visible and handler-level guard. CI/browser acceptance is tracked separately.


## Construction-stage selection guard — 2026-12-20

The passport-backed generator no longer defaults a new draft to UNDER_CONSTRUCTION. The operator must explicitly select PLANNED, UNDER_CONSTRUCTION, COMMISSIONED or UNKNOWN. Readiness and generation both fail closed while the selection is empty; UNKNOWN remains an explicit valid choice. This prevents a silent UI default from becoming a factual assertion in listing copy. Focused regression coverage added. Browser/operator acceptance remains deferred.


## DOCX mapping friction reduction — 2026-12-20

The DOCX review UI now recognizes a conservative set of common labels in simple two-cell table rows (area, rooms, price, developer, complex name, building name). It displays a field suggestion for the value cell and preselects it only when the corresponding scope has exactly one subject. Ambiguous building/lot targets remain unselected and require explicit selection. Suggestions never approve facts: all mappings still create CANDIDATE observations with source evidence and remain subject to the existing review workflow. Focused regression coverage added. Browser/operator acceptance remains deferred.


## Owner-context lineage on generated versions — 2026-12-20

The generated content version records source/artifact IDs, source title, SHA-256, capture time, excerpt character count and truncation status for every owner-supplied DOCX context material used in that generation. Raw document text is deliberately not copied into content history. The copywriter prompt-version label is advanced to identify this lineage contract. Focused regression coverage verifies the persisted references and absence of raw source text; this does not establish live model quality or browser acceptance.


## Buyer hypothesis is separate from buyer-reported need — 2026-12-20

The copywriter strategy map now supports an explicitly provisional `buyerHypothesis` separate from `buyerNeed`. A hypothesis must cite exact owner-context source IDs and/or allowed fact keys and carry LOW/MEDIUM confidence; invalid or untraceable references are rejected by the model adapter. The confirmed `buyerNeed` remains constrained to exact Buyer Brief entries, so inferred needs cannot masquerade as buyer statements or public claims. When no defensible hypothesis exists, the model may return null and remain factual. Focused OpenAI-adapter coverage added. Live model quality remains unverified.


## Exact-version generic history export revalidation — 2026-12-20

A route audit found that the generic version-history copy action trusted the card's previously rendered approval state. A passport could advance after history was loaded, or an operator could alter the title/description in the editable fields without saving, while the stale card still appeared approved. Passport-backed history copy now fetches the exact object's persisted versions immediately before copying and requires the exact version, current passport lineage, PASSED compliance, READY acceptance without blockers, APPROVED manager decision, and an exact match between the saved title/description and the visible fields. Generic non-passport drafts retain their prior behavior. A focused regression test covers the server refresh and unsaved-edit rejection. This is repository-level evidence; CI and browser/operator acceptance remain unverified for this change.


## Primary journey guidance — 2026-12-20

The opening screen now states the minimum start path (create/open passport and upload available materials) and explicitly identifies developer-site collection, manual fact entry and Buyer Brief as optional enrichment. The navigation label for the final step now correctly describes content-version history rather than passport history. This reduces the chance that the owner interprets optional tooling as mandatory work. Covered by the focused primary-workflow UI contract test; browser/operator usability remains unverified.


## Lead-magnet acceptance correction — 2026-12-20 (superseded by the owner's explicit offer decision below)

The earlier optional-asset rule is no longer current. NEW_BUILD requires one concrete buyer offer before it can reach READY; a generic Avito-chat CTA is not a substitute. The offer must be operationally ready, approved, deliverable, bound to the exact approved passport version where applicable, and named with its real value and confirmed SLA.


## Owner-defined primary lead-magnet hierarchy — 2026-12-20

The owner has defined three core buyer offers in priority order: (1) detailed presentation of the advertised ЖК or an evidence-based catalogue of Voronezh developers; (2) comparison/calculation of the best currently available mortgage offer and help with an application only when operationally available; (3) a real viewing booking only when access, a responsible person and an actual slot are confirmed. The system selects one offer and does not show a menu or assign A/B tests to the manager. A generic Avito-chat invitation is not a substitute: NEW_BUILD acceptance now requires one ready, approved, deliverable and exact-passport-bound offer, with its precise value and SLA named in the final CTA. If no qualifying offer is ready, status is NOT_READY. The copywriter prompt and editorial skill now express the hierarchy and mortgage non-guarantee rule. The current passport registry can attest concrete presentation/calculation artifacts; the citywide developer catalogue and viewing service are not yet connected as operational service offers, so they cannot yet be selected as ready by the generator. Browser acceptance and live offer-delivery performance are not verified.


## MVP implementation boundary for the three owner-defined offers — 2026-12-20

The passport media workflow now selects one primary presentation automatically, preferring exact LOT scope over BUILDING and COMPLEX scope. Only a rights-cleared, approved, current presentation with a verified owner, Avito Chat delivery channel and confirmed SLA can be selected. Video and generic media are not primary lead magnets. The current UI no longer describes setup as optional and exposes only the supported presentation offer. Mortgage comparison, developer catalogue and viewing booking remain explicit product offers but are not represented as ready until their live source/process exists: current bank-program data and calculation inputs for mortgage; source-backed methodology and update date for catalogue; confirmed access, responsible person and actual slot for viewing. No fake availability is permitted. Browser acceptance and live delivery are not verified.


Verification note for the primary-offer package: commits `05c46af` and `0283f55` are on `main`. GitHub Actions returned no workflow runs for the latest push commit, so CI status is unverified; browser/operator acceptance and live fulfilment are also unverified. Focused regression tests were added but are not claimed as executed.


## Positive buyer-offer lifecycle — repository verification boundary — 2026-12-20

- The disposable-PostgreSQL integration fixture now attaches a clearly synthetic presentation to a DRAFT passport, generates through the real HTTP route with the deterministic test model, and verifies that the generated content and exact passport-backed presentation attestation persist.
- The same generated version then passes through the real direct edit-save HTTP route. The test verifies an immutable successor, preserved source history, exact passport/lot/stage lineage, unchanged presentation attestation and the same version-scoped structured characteristics used for Avito export. Editing does not inherit stale automated diagnostics or require an approval step.
- CI run [50643416538](https://github.com/geelylearning-droid/Avito/actions/runs/50643416538) passed repository sanity, TypeScript and **1,274 tests passed, 1 skipped, 0 failed**; security scan [50643416534](https://github.com/geelylearning-droid/Avito/actions/runs/50643416534) passed.
- This is a deterministic synthetic PostgreSQL/HTTP integration test, not live fulfilment: the property and presentation are invented, no OpenAI request is made, and no material is actually delivered. It does not establish browser usability, clipboard behavior, real offer availability or commercial acceptance.
- New Build Acceptance and Copy Critic remain advisory. They are not publication permissions or export gates, and no manager approval action is part of the owner workflow.


## Owner direction: publication checks are advisory only — 2026-12-20

The previous lead-magnet and publication-readiness gate direction is superseded. The system must not decide whether a listing may be exported or published. Missing presentation, missing operational offer, intake readiness, acceptance score and manager approval must not block generation, editing, saving or export. These reports remain optional editorial guidance. The owner decides whether to place the listing on Avito; placement remains manual.

The implementation package removes the New Build Acceptance-to-BLOCKED coupling, removes the corresponding ranking penalty, removes the re-review intake downgrade, removes publication checks from export and reports export availability independently from the automated score. Technical protections against data exposure and data loss remain invisible product infrastructure, not publication controls.

## Operator workflow simplification — 2026-12-20

The history and editor screens no longer ask the manager to approve, reject or return a version before copying/exporting. Copy Critic, New Build Acceptance and passport freshness remain informational diagnostics; they do not disable export. The UI shows saved versions and editorial notes without a publication permission state. Historical manager decisions remain in stored records for compatibility but are not part of the active operator journey. The owner independently decides whether to place the listing on Avito.

## Deterministic listing export lifecycle — 2026-12-20

- Removed the remaining publication-status dependency from the historical passport editor. Reopened saved versions expose direct copy actions for title, description, structured apartment characteristics and the complete listing; diagnostic and approval metadata do not disable those actions.
- Copy handlers read the current visible editor values and structured values from the same version card. They do not perform a persistence lookup or publication preflight.
- The PostgreSQL-backed HTTP integration fixture now asserts that passport generation returns non-empty structured Avito characteristics and persists the exact same values with the generated content version.
- Regression coverage also verifies that historical reopening does not consult publication status to enable or disable export.
- CI run [50608146044](https://github.com/geelylearning-droid/Avito/actions/runs/50608146044) completed successfully; security scan [50608146136](https://github.com/geelylearning-droid/Avito/actions/runs/50608146136) completed successfully.
- This is repository-level HTTP, persistence and source-level UI evidence. It does not prove actual browser clipboard behavior, real Avito field placement, live model quality or operator acceptance; those remain explicitly unverified.

## Owner workflow simplification — 2026-12-20

- Removed passport-wide manager approval from the visible operator journey. The legacy panel remains hidden for compatibility; generation, edit/save and export continue without it.
- Renamed the main result step from "review and export" to "edit and export". Optional buyer-offer attachment now explicitly states that it does not affect the ability to create, save or export a listing.
- No fact-provenance behavior or source-backed claim handling was weakened; the change removes a redundant manager-facing approval step, not data grounding.
- Regression coverage: primary workflow ordering and visibility assertions, plus existing passport generation and export suites.
- CI run [50608791006](https://github.com/geelylearning-droid/Avito/actions/runs/50608791006) completed successfully (typecheck, 1,217 tests, repository sanity); security scan [50608791011](https://github.com/geelylearning-droid/Avito/actions/runs/50608791011) completed successfully.

## Owner-selected presentation attachment without approval workflow — 2026-12-20

- The optional passport offer panel now asks only for an existing presentation artifact, its subject, a title and a concise description of what the buyer receives. No separate rights/approval confirmation, responsible-owner field, expiry date, SLA or process reference is required.
- Attaching the asset creates a new immutable DRAFT passport version. The presentation can be used by the copywriter from that exact version; passport-wide approval is not required.
- The attach action is treated as the owner's declaration that the selected presentation may be offered. The system preserves exact artifact/source/version linkage and the buyer-benefit summary; it does not invent a delivery timeframe.
- An absent presentation remains optional. Generation, editing, saving and Avito-field export continue without it; the copywriter may use a truthful ordinary CTA or omit the CTA. A promise of an unavailable asset is an advisory finding, not a workflow blocker.
- Passport media rights and lead-magnet metadata are advisory; malformed or unavailable optional media is not allowed to block the core listing workflow.
- CI run [50612685494](https://github.com/geelylearning-droid/Avito/actions/runs/50612685494) completed successfully; security scan [50612685590](https://github.com/geelylearning-droid/Avito/actions/runs/50612685590) completed successfully.
- DOCX import now suggests a broader set of existing passport fields from unambiguous two-cell label/value rows. Generic area, price and room labels use exact matching to avoid misleading partial-label matches.
- The full CI suite reports 1,220 passed, 1 skipped and 0 failed.
- The disposable-PostgreSQL HTTP integration test covers the complete optional-offer path: attach a presentation to a DRAFT passport, generate from that same DRAFT version without approval, and verify that generated content history retains the exact presentation artifact, buyer-benefit summary and passport version.
- This remains repository-level evidence. Actual browser/operator acceptance, live model quality and real offer fulfilment remain unverified.

- CI run [50613444247](https://github.com/geelylearning-droid/Avito/actions/runs/50613444247) completed successfully; security scan [50613444271](https://github.com/geelylearning-droid/Avito/actions/runs/50613444271) completed successfully.
- Full suite: 1,221 passed, 1 skipped, 0 failed. TypeScript and repository sanity passed.
- Export UI now presents saved content as directly copyable, independent of compliance verdicts or passport freshness. Title, description, full listing and structured characteristics are separate copy actions; optional editorial notes are collapsed by default.

- CI run [50613863435](https://github.com/geelylearning-droid/Avito/actions/runs/50613863435) completed successfully; security scan [50613863318](https://github.com/geelylearning-droid/Avito/actions/runs/50613863318) completed successfully.
- Full suite: 1,224 passed, 1 skipped, 0 failed. TypeScript and repository sanity passed.
- Simple DOCX label/value rows now treat the label cell as context only and expose a mapping control only for the value cell, preventing the field name from being accidentally saved as a property fact.

- CI run [50615204578](https://github.com/geelylearning-droid/Avito/actions/runs/50615204578) (#5298) and security scan [50615204474](https://github.com/geelylearning-droid/Avito/actions/runs/50615204474) (#488) passed on code commit `c6fb8537c819b31b51b150249ee037ef09ce1fd8`.
- Full suite: 1,229 passed, 1 skipped, 0 failed. TypeScript and repository sanity passed.
- DOCX bulk suggestions now require an explicitly selected exact passport subject and apply only recognized suggestions matching its scope. The mapping workspace refreshes after a new building or apartment is added.


## Applicability workspace UX — 2026-12-20

- The applicability picker now excludes targets already covered by a current relation for the selected fact and target scope; expired/not-yet-effective relations do not suppress a target. Available, linked and selected counts are displayed, and bulk selection applies only to the remaining hierarchy-eligible targets.
- Before creating a relation, the operator can inspect the selected fact's exact source title, authority, evidence class, locator and excerpt. Fact choices identify the human-readable source subject (complex, building or lot), and complex-to-lot targets are grouped by their exact building.
- These are selection and evidence-presentation aids only: they do not infer applicability, create relations automatically or bypass the existing explicit rationale and immutable versioned save.
- Code commit [81327239](https://github.com/geelylearning-droid/Avito/commit/81327239c29ca5853a6f3e37f5fbbf16ef21d0e2) passed CI run [50616834918](https://github.com/geelylearning-droid/Avito/actions/runs/50616834918) (#5316): 1,234 passed, 1 skipped, 0 failed. Security scan [50616834952](https://github.com/geelylearning-droid/Avito/actions/runs/50616834952) passed.
- The subsequent documentation reconciliation at [e0b2c626](https://github.com/geelylearning-droid/Avito/commit/e0b2c62608d0685836b734cc3e6edeee09779890) passed CI run [50616995346](https://github.com/geelylearning-droid/Avito/actions/runs/50616995346) (#5319): 1,234 passed, 1 skipped, 0 failed; Security scan #509 passed.

## DOCX mapping interaction clarity — 2026-12-20

- Corrected the passport workspace instructions and post-upload status: exact field suggestions are already selected when there is exactly one subject at the required scope; only ambiguous/unrecognized rows need manual mapping.
- The UI still requires review of proposed mappings and preserves all imported values as CANDIDATE. It never guesses among multiple buildings/lots or automatically confirms facts.
- Added a focused source-level regression for the user-facing instructions and unique-subject rule. Browser/operator acceptance remains deferred.


## DOCX target selection interaction — 2026-12-20

- Selecting an exact complex/building/lot in the DOCX mapping workspace now applies the matching recognized suggestions immediately; the redundant second “fill mappings” click is removed.
- Suggestions remain constrained to the explicitly selected subject and matching scope. No multi-building/lot target is guessed, and all imported values remain CANDIDATE for review.
- Added source-level regression coverage for automatic application on target selection. Browser/operator acceptance remains deferred.


## Batch DOCX source intake — 2026-12-20

- The passport workspace accepts up to 10 DOCX files per batch, each limited to 5 MB, and uploads sequentially against the latest passport version to avoid stale-version conflicts.
- The latest upload is opened for mapping; earlier originals remain available through the existing document selector.
- Partial failure reports the number of successfully saved files; prior uploads remain persisted. Added regression assertions for multi-select, sequential processing, version progression and partial-progress reporting.
- Browser/operator acceptance remains deferred; repository CI is the current verification layer.
