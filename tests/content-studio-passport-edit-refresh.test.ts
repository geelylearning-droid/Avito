import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validatePropertyPassportVersion, type PropertyPassportVersion } from "../src/domain/property-passport.js";
import { readyLeadMagnetsFromPassportVersion } from "../src/application/property/passport-lead-magnet.js";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport variant cards mark the readiness and critic summary as refreshable", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("data-passport-edit-readiness"), "readiness text must have a stable update target");
  assert.ok(renderer.includes("data-passport-edit-issue-summary"), "critic summary must have a stable update target");
});

test("a newly reviewed passport edit remains unapproved until a manager decision on its new version", () => {
  const routeStart = source.indexOf('req.url === "/api/property-passport/review-edit"');
  const routeEnd = source.indexOf('req.url === "/api/synthetic-demo"', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("editedFromVersionId: original.id"), "the new draft must retain lineage to the edited version");
  assert.ok(route.includes("automatedChecksPassed:"), "automated checks must be reported separately");
  assert.ok(route.includes('managerDecision: "NOT_REVIEWED"'), "the new content version must start without manager approval");
  assert.ok(route.includes("publicationReady: false"), "a successful re-review must not authorize publication");
  assert.ok(route.includes('(result.newBuildAcceptance.hardBlockers?.length ?? 0) === 0'), "automated readiness must include the hard-blocker check");
  assert.ok(route.includes('prepared.intakeStatus !== "READY" && result.content.complianceStatus === "PASSED"'), "a non-ready passport intake must keep a passing edited copy in REVIEW");
  assert.ok(route.includes('result.content.complianceStatus = "REVIEW"'), "re-review must not weaken the initial generation intake gate");
  assert.ok(route.includes("saveDraft(prepared.input.property, [result.content])"), "the re-reviewed text must be persisted as its own content version");
  assert.ok(source.includes('"/api/versions/"+encodeURIComponent(versionId)+"/operator-review"'), "manager decisions must target the exact saved content version ID");
});

test("Avito export exposes separate fields, a full-copy action, and per-version publication status", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-copy-passport="title"'), "title must have an independent copy action");
  assert.ok(renderer.includes('data-copy-passport="description"'), "description must have an independent copy action");
  assert.ok(renderer.includes('data-copy-passport="all"'), "the complete listing must have a copy action");
  assert.ok(renderer.includes("data-version-export-status"), "the export must show the exact content version and its review state");
  const handlerStart = source.indexOf('const passportCopyResults=document.getElementById("passport-copy-results")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('kind==="all"'), "full-copy action must compose title, description and structured characteristics");
  assert.ok(handler.includes('card.querySelector("[data-version-export-status]")'), "a new edit version must refresh the visible export status");
  assert.ok(renderer.includes('допуск к ручной публикации: не одобрен · размещение на Avito: вручную.'), "the export status must distinguish manual-publication approval from actual Avito placement");
});

test("passport publication status is consistent across export, history, and reopened editor", () => {
  const helperStart = source.indexOf("function passportPublicationStatus(version)");
  const helperEnd = source.indexOf("function passportRefreshExportReviewStatus", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.ok(helper.includes('version.operatorReview?.decision||"NOT_REVIEWED"'), "the shared status must use the persisted manager decision");
  assert.ok(helper.includes('automated&&decision==="APPROVED"&&sourceCurrent'), "publication eligibility must require automated readiness, manager approval, and a current passport source");
  assert.ok(helper.includes('version.passportSourceCurrent===true'), "missing passport lineage must not be treated as current");
  assert.ok(helper.includes('актуальность источника паспорта не подтверждена'), "unknown passport freshness must be explained without implying approval");
  assert.ok(helper.includes('допуск к ручной публикации: "+(approved?"одобрен":"не одобрен")'), "the shared status must distinguish approval from actual publication");
  assert.ok(helper.includes('размещение на Avito: вручную.'), "the shared status must not imply automatic Avito placement");
  const refreshStart = source.indexOf("function passportRefreshExportReviewStatus");
  const refreshEnd = source.indexOf("function renderVersions", refreshStart);
  assert.ok(source.slice(refreshStart, refreshEnd).includes('card.getAttribute("data-version-id")'), "export refresh must match the exact content version ID");
  assert.ok(source.slice(refreshStart, refreshEnd).includes("publication.text"), "export cards must use the shared publication status");
  const rendererStart = source.indexOf("function renderVersions(versions)");
  const rendererEnd = source.indexOf('cards.addEventListener("click"', rendererStart);
  const historyRenderer = source.slice(rendererStart, rendererEnd);
  assert.ok(historyRenderer.includes("passportPublicationStatus(v)"), "history cards must use the shared publication status");
  assert.ok(historyRenderer.includes("data-version-publication-status"), "history cards must visibly show manual-publication eligibility");
  assert.ok(historyRenderer.includes("publicationStatus.automated&&publicationStatus.sourceCurrent"), "history approval controls must use the same readiness and source freshness gates");
  const reopenStart = source.indexOf('const openButton=target.closest("button[data-open-passport-editor]")');
  const reopenEnd = source.indexOf("function diffParts", reopenStart);
  assert.ok(source.slice(reopenStart, reopenEnd).includes("passportPublicationStatus(version)"), "the reopened editor must use the shared publication status");
});

test("generated passport drafts provide a direct route to manager review for the exact saved version", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-open-manager-review'), "saved passport variants must expose the manager-review action");
  assert.ok(renderer.includes('(saved&&variant.id?'), "manager review must not be offered as a persisted action for unsaved drafts");
  const handlerStart = source.indexOf('const passportCopyResults=document.getElementById("passport-copy-results")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('"/api/objects/"+encodeURIComponent(propertyId)+"/versions"'), "the action must load the saved object's version history");
  assert.ok(handler.includes('item.getAttribute("data-version-id")===versionId'), "the manager review view must locate the exact generated version");
  assert.ok(handler.includes("renderVersions(data.versions||[])"), "the existing manager decision controls must be reused");
});

test("new and edited passport exports distinguish manual publication from manager approval", () => {
  assert.ok(source.includes('допуск к ручной публикации: не одобрен · размещение на Avito: вручную.'), "initial and edited drafts must not imply publication is an automated action");
  assert.ok(source.includes('Исходная версия сохранена в истории.'), "edited versions must preserve the lineage notice");
});

test("manager version history displays the full append-only decision sequence", () => {
  const rendererStart = source.indexOf("function renderVersions(versions)");
  const rendererEnd = source.indexOf('cards.addEventListener("click"', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("v.operatorReviewHistory"), "version cards must consume the complete persisted review history");
  assert.ok(renderer.includes("История решений менеджера ("), "the operator must be able to expand prior decisions");
  assert.ok(renderer.includes("item.rationale"), "each historical decision must retain its rationale");
  assert.ok(renderer.includes("item.recordedAt"), "each historical decision must retain its timestamp");
});

test("successful passport edit review refreshes all visible readiness signals", () => {
  const handlerStart = source.indexOf('const passportCopyResults=document.getElementById("passport-copy-results")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('card.querySelector("[data-passport-edit-readiness]")'), "refresh the readiness sentence");
  assert.ok(handler.includes('card.querySelector("[data-passport-edit-issue-summary]")'), "refresh the critic summary");
  assert.ok(handler.includes('card.querySelector("[data-new-build-acceptance]")'), "refresh the acceptance report");
  assert.ok(handler.includes('passportRenderNewBuildAcceptance(data.newBuildAcceptance,data.critique?.angleConformance)'), "render the new acceptance result");
  assert.ok(handler.includes('data.complianceStatus==="PASSED"&&data.newBuildAcceptance?.status==="READY"'), "require both independent checks for ready state");
});


test("passport copy actions revalidate exact-version approval and source freshness on the server", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes(`data-property-id="'+esc(context.selectedLotId||"")+'`),
    "manager review must be bound to the card's selected lot");
  const handlerStart = source.indexOf('const copyButton=target?.closest("button[data-copy-passport]")');
  const handlerEnd = source.indexOf('const button=target?.closest("button[data-passport-edit-review]")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('fetch("/api/objects/"+encodeURIComponent(propertyId)+"/versions",{cache:"no-store"})'),
    "copy must fetch fresh server-side version state immediately before export");
  assert.ok(handler.includes('item.id===versionId'), "fresh approval must match the exact content version ID");
  assert.ok(handler.includes('latestVersion.propertyId===propertyId'), "the selected object route must return the exact owning property");
  assert.ok(handler.includes('latestVersion.generator?.selectedLotId===card.getAttribute("data-selected-lot-id")'), "export must match the exact apartment lot, not only the passport");
  assert.ok(handler.includes('(latestVersion.generator?.constructionStage||"UNKNOWN")===(card.getAttribute("data-construction-stage")||"UNKNOWN")'), "export must match the construction stage used by the reviewed version");
  assert.ok(handler.includes('latestVersion.passportSourceCurrent===true'), "missing or stale passport lineage must fail closed");
  assert.ok(handler.includes('latestVersion.operatorReview?.decision==="APPROVED"'), "copy must require a persisted manager approval for this version");
  assert.ok(handler.includes('acceptance?.status==="READY"') && handler.includes('acceptance.hardBlockers.length===0'),
    "copy must require current New Build Acceptance without blockers");
  assert.ok(handler.includes('latestVersion.complianceStatus==="PASSED"'), "copy must require a passing editorial review");
  assert.ok(handler.includes('card?.setAttribute("data-export-approved","false")'),
    "a network or server error must revoke any previously cached copy permission");
  assert.ok(handler.includes('button.disabled=true'),
    "a failed live check must leave every copy action disabled");
  const managerHandlerStart = source.indexOf('const managerButton=target?.closest("button[data-open-manager-review]")');
  const managerHandlerEnd = source.indexOf('const copyButton=target?.closest("button[data-copy-passport]")', managerHandlerStart);
  assert.ok(source.slice(managerHandlerStart, managerHandlerEnd).includes('const propertyId=managerButton.getAttribute("data-property-id");'),
    "manager review must not fall back to whichever lot is currently selected in the workspace");
});

test("repeated passport re-reviews replace the previous result instead of stacking stale summaries", () => {
  const handlerStart = source.indexOf('const button=target?.closest("button[data-passport-edit-review]")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('issueDetails.setAttribute("data-passport-edit-review-result","true")'),
    "the current re-review result must have a stable identity");
  assert.ok(handler.includes('card.querySelector("[data-passport-edit-review-result]")?.remove()'),
    "a new review must replace the prior result so stale issues do not accumulate");
});

test("passport edits stay bound to the exact source passport snapshot and lot", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  for (const attribute of ["data-passport-id", "data-passport-version", "data-selected-lot-id", "data-construction-stage"]) {
    assert.ok(renderer.includes(attribute), "saved variant cards must retain " + attribute);
  }
  assert.ok(source.includes("constructionStage: raw.constructionStage"), "generation response must return the original construction stage");
  assert.ok(source.includes("passportRenderCopyVariant(variant,data.saved,{passportId:data.passportId,passportVersion:data.passportVersion,selectedLotId:data.selectedLotId,constructionStage:data.constructionStage,displayedCharacteristics:data.displayedCharacteristics||[]})"), "rendering must bind the card to the server-returned source context and its own structured characteristics");
  const handlerStart = source.indexOf('const button=target?.closest("button[data-passport-edit-review]")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('passportId:card.getAttribute("data-passport-id")'), "edit must use the source card passport, not the currently open workspace");
  assert.ok(handler.includes('passportVersion:Number(card.getAttribute("data-passport-version"))'), "edit must use the source card snapshot version");
  assert.ok(handler.includes('selectedLotId:card.getAttribute("data-selected-lot-id")'), "edit must use the source card lot, not the currently selected lot");
  assert.ok(handler.includes('constructionStage:card.getAttribute("data-construction-stage")'), "edit must use the source card construction stage");
  assert.ok(!handler.includes("passportWorkspaceState.passportId") && !handler.includes('getElementById("passport-copy-lot").value'), "changing workspace selection must not silently retarget an existing draft");
});


test("reopening a saved passport version restores its source context onto the edit card", () => {
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result" data-passport-source-current="\'');
  assert.ok(historyStart >= 0, "history editor card must be rendered");
  const historyCard = source.slice(historyStart, historyStart + 1800);
  for (const [attribute, metadata] of [
    ["data-passport-id", "meta.passportId"],
    ["data-passport-version", "meta.passportVersion"],
    ["data-selected-lot-id", "meta.selectedLotId"],
    ["data-construction-stage", "meta.constructionStage"]
  ] as const) {
    assert.ok(historyCard.includes(attribute), "history card must restore " + attribute);
    assert.ok(historyCard.includes(metadata), "history card must restore " + metadata);
  }
  assert.ok(historyCard.includes('meta.constructionStage||"UNKNOWN"'), "legacy versions without a stored construction stage must use UNKNOWN");
});


test("full Avito export uses characteristics stored on the exact content version", () => {
  const draftRoute = source.slice(source.indexOf('req.url === "/api/property-passport/draft"'), source.indexOf('req.url === "/api/synthetic-demo"'));
  assert.ok(draftRoute.includes("displayedCharacteristics: result.input?.displayedCharacteristics ?? []"), "generated versions must persist their own structured characteristics");
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("context.displayedCharacteristics||[]"), "generated variant export must render characteristics from its own source context");
  const structuredCardStart = source.indexOf('const structuredCard=\'<article class="result" data-structured-characteristics');
  const structuredCardEnd = source.indexOf("const primaryVariant=", structuredCardStart);
  const structuredCard = source.slice(structuredCardStart, structuredCardEnd);
  assert.ok(structuredCard.includes("data-selected-lot-id=") && structuredCard.includes("esc(data.selectedLotId)"),
    "the separate structured-characteristics export card must carry its own selected lot for live approval checks");
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result" data-passport-source-current="\'');
  const historyCard = source.slice(historyStart, historyStart + 2200);
  assert.ok(historyCard.includes("meta.displayedCharacteristics||[]"), "reopened historical versions must restore their saved characteristics");
  const copyStart = source.indexOf('const value=kind==="title"');
  const copyEnd = source.indexOf('if(typeof value!=="string"', copyStart);
  const copyHandler = source.slice(copyStart, copyEnd);
  assert.ok(copyHandler.includes('card?.querySelectorAll("[data-structured-values] li")'), "copy-all must read characteristics from the same version card");
  assert.ok(!copyHandler.includes("passportCopyResults.querySelectorAll"), "copy-all must not pull characteristics from another version or workspace card");
});


test("reopened passport version restores a complete export and review summary", () => {
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result" data-passport-source-current="\'');
  const historyEnd = source.indexOf('document.getElementById("passport-copy-status")', historyStart);
  const historyCard = source.slice(historyStart, historyEnd);
  assert.ok(historyCard.includes("data-version-export-status"), "reopened versions must show their export status");
  assert.ok(historyCard.includes('data-copy-passport="all"'), "reopened versions must offer a complete copy action");
  assert.ok(historyCard.includes('data-copy-passport="structured"'), "reopened versions must offer a separate copy action for their own structured characteristics");
  assert.ok(historyCard.includes("meta.displayedCharacteristics||[]"), "reopened versions must export their own saved structured characteristics");
  const decisionContext = source.slice(historyStart - 1000, historyStart);
  assert.ok(decisionContext.includes("passportPublicationStatus(version)"), "the reopened status must derive from the shared exact-version publication rule");
  assert.ok(historyCard.includes("publicationStatus.text"), "the reopened export must display the shared manager and publication decision");
  assert.ok(source.includes('automated&&decision==="APPROVED"&&sourceCurrent'), "manual publication permission must require automated readiness, manager approval, and a current passport source");
  assert.ok(source.includes('размещение на Avito: вручную.'), "the shared status must keep actual placement distinct from permission");
  const handlerStart = source.indexOf('const exportStatus=card.querySelector("[data-version-export-status]")');
  const handler = source.slice(handlerStart, handlerStart + 650);
  assert.ok(handler.includes("допуск к ручной публикации: не одобрен"), "a newly edited version must reset manager approval without implying an automated publication block");
  assert.ok(handler.includes("размещение на Avito: вручную."), "the edited export status must keep manual placement explicit");
});


test("re-reviewed passport versions preserve the original version's structured Avito characteristics", () => {
  const routeStart = source.indexOf('req.url === "/api/property-passport/review-edit"');
  const routeEnd = source.indexOf('req.url === "/api/synthetic-demo"', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("displayedCharacteristics: original.generator?.displayedCharacteristics ?? []"), "an edited successor version must retain the exact source version's structured characteristics");
  assert.ok(route.includes("editedFromVersionId: original.id"), "the structured characteristics must remain attached to the version lineage");
});


test("Avito export refuses unsaved text edits until the exact version is re-reviewed", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-export-saved-title='), "generated cards must retain the saved title baseline");
  assert.ok(renderer.includes('data-export-saved-description='), "generated cards must retain the saved description baseline");
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result" data-passport-source-current="\'');
  assert.ok(historyStart >= 0, "reopened history cards must restore their saved text baseline");
  const copyStart = source.indexOf('const value=kind==="title"');
  const copyEnd = source.indexOf('if(typeof value!=="string"', copyStart);
  const copyHandler = source.slice(copyStart, copyEnd);
  assert.ok(copyHandler.includes('card?.getAttribute("data-export-saved-title")'), "copy must compare the current title with the saved version");
  assert.ok(copyHandler.includes('card?.getAttribute("data-export-saved-description")'), "copy must compare the current description with the saved version");
  assert.ok(copyHandler.includes("Текст изменён и ещё не сохранён с повторной проверкой"), "unsaved edits must be blocked from export");
  const reviewStart = source.indexOf('card.setAttribute("data-version-id",data.versionId)');
  const reviewHandler = source.slice(reviewStart, reviewStart + 500);
  assert.ok(reviewHandler.includes('card.setAttribute("data-export-saved-title",title)'), "successful re-review must advance the saved title baseline");
  assert.ok(reviewHandler.includes('card.setAttribute("data-export-saved-description",description)'), "successful re-review must advance the saved description baseline");
});


test("passport-backed export blocks every copy action after its source passport becomes stale", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-passport-source-current="true"'), "newly generated cards must start with an explicitly current source");
  const refreshStart = source.indexOf("function passportRefreshExportReviewStatus");
  const refreshEnd = source.indexOf("function renderVersions", refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("const publication=passportPublicationStatus(version)"), "refresh must derive freshness from the shared exact-version publication status");
  assert.ok(refresh.includes("publication.sourceCurrent"), "refresh must carry source freshness into the export card");
  assert.ok(refresh.includes('card.setAttribute("data-passport-source-current",sourceStale?"false":"true")'), "refresh must bind freshness to the exact export card");
  assert.ok(refresh.includes("button.disabled=!exportAllowed"), "all copy controls must be disabled unless the exact version is approved and current");
  const invalidatorStart = source.indexOf("function passportInvalidateExportCardsForPassport");
  const invalidatorEnd = source.indexOf("function renderVersions", invalidatorStart);
  const invalidator = source.slice(invalidatorStart, invalidatorEnd);
  assert.ok(invalidator.includes('card.getAttribute("data-passport-id")!==passportId'), "passport refresh must only invalidate cards sourced from that exact passport");
  assert.ok(invalidator.includes('sourceVersion!==Number(latestVersion)'), "passport refresh must compare each card's exact source version with the latest version");
  const passportRefreshStart = source.indexOf("async function passportRefreshVersions()");
  const passportRefreshEnd = source.indexOf('document.getElementById("passport-open")', passportRefreshStart);
  assert.ok(source.slice(passportRefreshStart, passportRefreshEnd).includes("passportInvalidateExportCardsForPassport(requestedPassportId,(data.versions||[])[0]?.version)"), "saving or refreshing a passport must immediately invalidate older open export cards");
  const copyStart = source.indexOf('const copyButton=target?.closest("button[data-copy-passport]")');
  const copyEnd = source.indexOf('const button=target?.closest("button[data-passport-edit-review]")', copyStart);
  const copyHandler = source.slice(copyStart, copyEnd);
  assert.ok(copyHandler.includes('card?.getAttribute("data-passport-source-current")==="false"'), "the delegated copy handler must independently reject stale cards");
  assert.ok(copyHandler.includes("Копирование заголовка, описания и характеристик заблокировано"), "the operator must be told why every export format is blocked");
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result" data-passport-source-current="\'');
  assert.ok(historyStart>=0, "reopened history cards must restore the source freshness flag");
  const reviewStart = source.indexOf('card.setAttribute("data-version-id",data.versionId)');
  const reviewHandler = source.slice(reviewStart, reviewStart+700);
  assert.ok(reviewHandler.includes('card.setAttribute("data-passport-source-current","true")'), "a successful re-review against the current passport must restore export availability");
});


test("overlapping passport history refreshes cannot restore an older source freshness state", () => {
  assert.ok(source.includes("passportVersionsRefreshSequence=0"), "passport history refreshes must have a monotonic request sequence");
  const refreshStart = source.indexOf("async function passportRefreshVersions()");
  const refreshEnd = source.indexOf('document.getElementById("passport-open").addEventListener', refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("const requestSequence=++passportVersionsRefreshSequence"), "each refresh must receive a newer sequence");
  assert.ok(refresh.includes("const requestedPassportId=passportWorkspaceState.passportId"), "each refresh must bind to the passport that initiated it");
  assert.ok(refresh.includes("requestSequence!==passportVersionsRefreshSequence||passportWorkspaceState?.passportId!==requestedPassportId"), "late responses must be ignored after a newer request or passport switch");
  assert.ok(refresh.indexOf("requestSequence!==passportVersionsRefreshSequence") < refresh.indexOf("passportInvalidateExportCardsForPassport"), "stale responses must be rejected before they can change export eligibility");
  assert.ok(refresh.includes("if(requestSequence===passportVersionsRefreshSequence&&passportWorkspaceState?.passportId===requestedPassportId)"), "stale failures must not overwrite the current passport status");
});


test("overlapping passport fact-registry requests cannot overwrite the newly opened passport", () => {
  assert.ok(source.includes("passportFactRegistryRequestSequence=0"), "fact-registry requests must have an independent monotonic sequence");
  const refreshStart = source.indexOf("async function passportRefreshFactRegistry()");
  const refreshEnd = source.indexOf('document.getElementById("passport-facts-refresh")', refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("const requestSequence=++passportFactRegistryRequestSequence"), "each fact-registry request must receive a newer sequence");
  assert.ok(refresh.includes("const requestedPassportId=passportWorkspaceState.passportId"), "the request must capture the passport that initiated it");
  assert.ok(refresh.includes('encodeURIComponent(requestedPassportId)+"/facts?"'), "the facts endpoint must use the captured passport ID");
  assert.ok(refresh.includes("requestSequence!==passportFactRegistryRequestSequence||passportWorkspaceState?.passportId!==requestedPassportId"), "late responses must be ignored after a newer request or passport switch");
  assert.ok(refresh.indexOf("requestSequence!==passportFactRegistryRequestSequence") < refresh.indexOf("list.innerHTML="), "stale responses must be rejected before rendering facts");
  assert.ok(refresh.includes("const requestedPassportVersion=passportWorkspaceState.version"), "the response must retain the initiating passport version");
  assert.ok(refresh.includes("requestedPassportFacts.find(item=>item.id===f.factId)"), "snapshot evidence must be resolved from the initiating passport snapshot, not the current workspace");
  assert.ok(refresh.includes("if(requestSequence===passportFactRegistryRequestSequence&&passportWorkspaceState?.passportId===requestedPassportId)"), "stale failures must not clear or overwrite the current fact registry");
});


test("fact review and applicability writes cannot replace a different or advanced passport workspace", () => {
  const applicabilityStart = source.indexOf("async function passportSaveApplicability(payload)");
  const applicabilityEnd = source.indexOf("async function passportRefreshVersions()", applicabilityStart);
  const applicability = source.slice(applicabilityStart, applicabilityEnd);
  assert.ok(applicability.includes("const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version"), "applicability writes must capture the initiating passport and version");
  assert.ok(applicability.includes('encodeURIComponent(requestedPassportId)+"/applicability"'), "applicability writes must target the captured passport");
  assert.ok(applicability.includes("passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion"), "late applicability responses must not overwrite a switched or advanced workspace");
  assert.ok(applicability.includes("passportWorkspaceState?.version!==data.version.version)return;"), "post-refresh applicability status must remain bound to the version created by that request");
  assert.ok(applicability.includes("passportWorkspaceState?.version===expectedVersion)passportStatus.textContent=error.message"), "late applicability errors must not overwrite current workspace status");

  const reviewStart = source.indexOf('document.getElementById("passport-candidate-results").addEventListener("click"');
  const reviewEnd = source.indexOf("</script>", reviewStart);
  const review = source.slice(reviewStart, reviewEnd);
  assert.ok(review.includes("const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version"), "fact decisions must capture the initiating passport and version");
  assert.ok(review.includes('encodeURIComponent(requestedPassportId)+"/review"'), "fact decisions must target the captured passport");
  assert.ok(review.includes("passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion"), "late fact decisions must not overwrite a switched or advanced workspace");
  assert.ok(review.includes("passportWorkspaceState?.version!==data.version.version)return;"), "post-refresh fact-review UI updates must remain bound to the version created by that request");
  assert.ok(review.includes("passportWorkspaceState?.version===expectedVersion)passportStatus.textContent=error.message"), "late fact-decision errors must not overwrite current workspace status");
});


test("DOCX upload and mapping stay bound to the initiating passport, version and artifact", () => {
  const uploadStart = source.indexOf('passportUploadButton.addEventListener("click"');
  const mapStart = source.indexOf('passportMapButton.addEventListener("click"');
  const upload = source.slice(uploadStart, mapStart);
  assert.ok(upload.includes("const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version"), "DOCX upload must capture passport ID and version before reading the file");
  assert.ok(upload.includes('encodeURIComponent(requestedPassportId)+\'/docx\''), "DOCX upload must target the captured passport");
  assert.ok(upload.includes("contentBase64,expectedVersion"), "DOCX upload must send the captured expected version");
  assert.ok(upload.includes("passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion"), "late upload responses must not replace a switched or advanced passport");
  assert.ok(upload.includes("passportWorkspaceState?.version!==data.version.version)return;"), "post-extraction UI updates must remain bound to the created version");
  assert.ok(upload.includes("encodeURIComponent(requestedPassportId)+\'/artifacts/\'+encodeURIComponent(data.artifactId)"), "download link must retain the uploaded artifact's passport and ID");

  const mapping = source.slice(mapStart, source.indexOf('document.getElementById("passport-refresh-versions")', mapStart));
  assert.ok(mapping.includes("const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version,requestedArtifactId=passportArtifactId"), "mapping must capture passport, version and artifact before awaiting");
  assert.ok(mapping.includes("encodeURIComponent(requestedPassportId)+\'/artifacts/\'+encodeURIComponent(requestedArtifactId)"), "mapping must target the captured artifact");
  assert.ok(mapping.includes("body:JSON.stringify({mappings,expectedVersion})"), "mapping must send the expected passport version");
  assert.ok(mapping.includes("passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion||passportArtifactId!==requestedArtifactId"), "late mapping responses must not overwrite a different workspace or artifact");
});


test("DOCX mapping requires an explicit passport subject for every scope choice", () => {
  const helperStart = source.indexOf("function passportSubjectsForScope");
  const helperEnd = source.indexOf("function passportRenderMappingRows", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.ok(helper.includes("(p.buildings||[]).map"), "mapping choices must enumerate every building");
  assert.ok(helper.includes("(p.lots||[]).map"), "mapping choices must enumerate every lot");
  assert.ok(helper.includes("p.complex.id"), "complex mapping must use the exact complex ID");

  const rendererStart = source.indexOf("function passportRenderMappingRows");
  const rendererEnd = source.indexOf("function passportRenderCopyLotOptions", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('choice.value+"|"+subject.id'), "each field choice must include an explicit subject ID");
  assert.ok(renderer.includes("choice.label+\" — \"+subject.label"), "each choice must display its target subject");
  assert.ok(!renderer.includes("passportSubjectForScope"), "the renderer must not fall back to the first subject");

  const mapStart = source.indexOf('passportMapButton.addEventListener("click"');
  const mapEnd = source.indexOf('document.getElementById("passport-refresh-versions")', mapStart);
  const handler = source.slice(mapStart, mapEnd);
  assert.ok(handler.includes("const [scope,fieldKey,subjectId]=select.value.split(\"|\")"), "the submitted mapping must use the selected subject ID");
  assert.ok(!handler.includes("passportSubjectForScope"), "the submission must never silently select the first lot or building");
});


test("reopening a passport restores stored DOCX extraction and allows selecting any artifact", () => {
  const rendererStart = source.indexOf("function passportRenderDocxArtifactOptions");
  const rendererEnd = source.indexOf("function passportRenderMappingRows", rendererStart);
  const helpers = source.slice(rendererStart, rendererEnd);
  assert.ok(helpers.includes("passportWorkspaceState?.passport?.artifacts||[]"), "document choices must come from the opened passport snapshot");
  assert.ok(helpers.includes("passportArtifactId=selected"), "the active document ID must follow the selected artifact");
  assert.ok(helpers.includes("/extract"), "saved document extraction must be fetched again when reopening");

  const openStart = source.indexOf('document.getElementById("passport-open").addEventListener');
  const openEnd = source.indexOf("passportCreateButton.addEventListener", openStart);
  const openHandler = source.slice(openStart, openEnd);
  assert.ok(openHandler.includes("passportRenderDocxArtifactOptions()"), "opening a passport must populate its saved DOCX list");
  assert.ok(openHandler.includes("await passportLoadStoredDocxExtraction(passportArtifactId)"), "opening a passport must restore the selected document's fragments");
  assert.ok(openHandler.includes("Паспорт открыт, но структуру DOCX восстановить не удалось"), "a corrupt document must not prevent the rest of the passport from opening");
  assert.ok(openHandler.includes('passportMappingRows.innerHTML="";passportMapButton.disabled=true'), "opening a passport must clear fragments from the previous workspace");

  const createStart = source.indexOf('passportCreateButton.addEventListener("click"');
  const createEnd = source.indexOf("passportUploadButton.addEventListener", createStart);
  const createHandler = source.slice(createStart, createEnd);
  assert.ok(createHandler.includes('passportMappingRows.innerHTML="";passportMapButton.disabled=true'), "creating a passport must clear previous document fragments");

  const selectStart = source.indexOf('document.getElementById("passport-docx-artifact").addEventListener');
  const selectEnd = source.indexOf("function passportRenderMappingRows", selectStart);
  const selectHandler = source.slice(selectStart, selectEnd);
  assert.ok(selectHandler.includes("passportLoadStoredDocxExtraction(artifactId)"), "switching documents must restore that document's fragments");
});


test("primary new-build navigation points to passport history and keeps generic history secondary", () => {
  const workflowStart = source.indexOf('id="newbuild-workflow-intro"');
  const passportWorkspace = source.indexOf('id="passport-workspace"');
  const primaryHistoryLink = source.indexOf('href="#passport-version-history"');
  const genericHistoryLink = source.indexOf('href="#content-version-history"');
  const advancedTools = source.indexOf('id="advanced-tools"');
  const genericHistory = source.indexOf('id="content-version-history"');
  assert.ok(workflowStart >= 0 && passportWorkspace > workflowStart, "the passport workspace must remain the primary first workflow");
  assert.ok(primaryHistoryLink > workflowStart && primaryHistoryLink < passportWorkspace, "the fifth primary step must navigate to passport-bound history");
  assert.equal(genericHistoryLink, -1, "the primary journey must not route managers to generic draft history");
  assert.ok(advancedTools > passportWorkspace && genericHistory > advancedTools, "generic listing history must remain available only in secondary tools");
  assert.ok(source.includes("Для объявления из паспорта ЖК используйте историю версий внутри рабочего пространства паспорта"), "the alternative history must explain where passport-backed decisions live");
});


test("passport approval requires explicit manager confirmation and appends a validated immutable version", () => {
  const routeStart = source.indexOf("const passportApprovalMatch");
  const routeEnd = source.indexOf("const passportReviewMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("raw.confirmApproval !== true"), "the approval endpoint must require an explicit confirmation flag");
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"), "approval must reject a stale workspace version");
  assert.ok(route.includes("approvePropertyPassportVersion("), "approval must use the domain/application validation contract");
  assert.ok(route.includes("status: approved.version.status"), "the API must return the new immutable version status");
  assert.ok(route.includes('code === "23505"'), "concurrent passport updates must fail as a conflict rather than overwrite history");
  assert.ok(route.includes("store.saveVersion({ version: approved.version"), "approval must persist a new passport version through the existing store");
  assert.ok(source.includes('id="passport-approve-version"'), "the manager action must be available in the passport workspace");
  assert.ok(source.includes('window.confirm("Утвердить текущую версию паспорта ЖК?'), "the UI must request explicit manager confirmation");
  assert.ok(source.includes("confirmApproval:true"), "the UI must send the explicit approval confirmation");
  assert.ok(source.includes("Предыдущие версии сохранены без изменений"), "the manager must be told that approval preserves prior versions");
});


test("passport lead-magnet handoff requires an approved snapshot and exact bound artifact", () => {
  const now = "2026-12-19T12:00:00.000Z";
  const version: PropertyPassportVersion = {
    id: "passport-v2-approved", passportId: "passport-1", version: 2, status: "APPROVED",
    createdAt: now, createdBy: "manager-1", approvedBy: "manager-1", approvedAt: now,
    snapshot: {
      schemaVersion: "1.1", passportId: "passport-1", createdAt: now,
      complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
      buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
      lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "1-101" }],
      sources: [{ id: "source-1", kind: "PROJECT_DOCUMENT", authority: "OFFICIAL_PROJECT_DOCUMENT", evidenceClass: "A", title: "Buyer presentation source", url: "https://developer.example/presentation", accessStatus: "ALLOWED", registeredAt: now }],
      artifacts: [{ id: "artifact-1", sourceId: "source-1", url: "https://cdn.example/presentation.pdf", mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: now }],
      evidence: [], facts: [], applicability: [],
      media: [{
        id: "media-1", subjectScope: "LOT", subjectId: "lot-1", kind: "PRESENTATION",
        sourceId: "source-1", artifactId: "artifact-1", rightsStatus: "CONFIRMED",
        rightsConfirmedBy: "manager-1", rightsConfirmedAt: now, displayLabel: "Презентация ЖК",
        leadMagnet: {
          ownerId: "sales-team", approvalStatus: "APPROVED", approvedBy: "manager-1", approvedAt: now, validUntil: "2099-12-31T23:59:59.000Z",
          deliveryChannels: ["AVITO_CHAT"], deliverableSummary: "Презентация проекта с планировками и условиями покупки.",
          sla: { duration: "30 минут", confirmedBy: "manager-1", confirmedAt: now, processRef: "SOP-AVITO-CHAT-01" },
        },
      }],
    },
  };
  const assets = readyLeadMagnetsFromPassportVersion(version, "lot-1", now);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.operationalEvidence?.passportVersionId, version.id);
  assert.equal(assets[0]?.operationalEvidence?.passportArtifactId, "artifact-1");
  assert.equal(assets[0]?.operationalEvidence?.deliveryChannels.includes("AVITO_CHAT"), true);
  assert.deepEqual(readyLeadMagnetsFromPassportVersion({ ...version, status: "DRAFT" }, "lot-1", now), []);
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(version, "lot-unknown", now), [], "assets cannot leak across selected lots");
  const expired = { ...version, snapshot: { ...version.snapshot, media: version.snapshot.media.map(item => item.leadMagnet ? { ...item, leadMagnet: { ...item.leadMagnet, validUntil: "2020-01-01T00:00:00.000Z" } } : item) } };
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(expired, "lot-1", now), []);
  const invalidAttestation = {
    ...version,
    snapshot: {
      ...version.snapshot,
      media: version.snapshot.media.map(item => item.leadMagnet
        ? { ...item, leadMagnet: { ...item.leadMagnet, approvalStatus: "PENDING" as const } }
        : item),
    },
  };
  const validation = validatePropertyPassportVersion(invalidAttestation, now);
  assert.equal(validation.status, "BLOCKED");
  assert.ok(validation.issues.some(issue => issue.code === "snapshot_lead_magnet_operational_attestation_invalid"));
});

test("lead-magnet attachment endpoint binds explicit rights, owner, validity and Avito-chat SLA to a new draft version", () => {
  const routeStart = source.indexOf("const passportLeadMagnetMatch");
  const routeEnd = source.indexOf("const passportApprovalMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("raw.confirmRights !== true && raw.confirmApproval !== true") || route.includes("raw.confirmRights !== true || raw.confirmApproval !== true"));
  assert.ok(route.includes('rightsStatus: "CONFIRMED"'));
  assert.ok(route.includes("rightsConfirmedBy: accessUsername"));
  assert.ok(route.includes('deliveryChannels: ["AVITO_CHAT"]'));
  assert.ok(route.includes("slaProcessRef"));
  assert.ok(route.includes('status: "DRAFT" as const'));
  assert.ok(source.includes('id="passport-lead-magnet-save"'));
  assert.ok(source.includes('confirmRights:true,confirmApproval:true'));
  const copywriter = readFileSync(new URL("../src/application/content/passport-newbuild-copywriter.ts", import.meta.url), "utf8");
  assert.ok(copywriter.includes("readyLeadMagnetsFromPassportVersion"), "approved passport assets must enter the existing copywriter pipeline");
  const aiCopywriter = readFileSync(new URL("../src/application/content/ai-copywriter.ts", import.meta.url), "utf8");
  assert.ok(aiCopywriter.includes("leadMagnetAttestations"), "the generated content version must retain the exact operational asset evidence for re-review");
});

test("secondary passport operations stay collapsed until the manager needs them", () => {
  const workspace = source.slice(source.indexOf('id="passport-workspace"'), source.indexOf('id="passport-fact-registry"'));
  assert.match(workspace, /<details[^>]*>[\s\S]*Открыть паспорт по ID — ручной способ[\s\S]*<\/details>/, "manual ID lookup must not compete with the recent-passport primary path");
  assert.match(workspace, /<details[^>]*id="passport-lead-magnet-panel"[\s\S]*Основное предложение покупателю[\s\S]*<\/details>/, "primary-offer setup stays collapsed by default and does not crowd the main passport workflow");
  assert.ok(workspace.includes("passport-recent-list"), "recent passports remain the primary reopen path");
  const createFields = source.slice(source.indexOf('id="passport-create-fields"'), source.indexOf('id="passport-upload-fields"'));
  assert.match(createFields, /<details[^>]*>[\s\S]*Дополнительные сведения — необязательно[\s\S]*passport-source-title[\s\S]*passport-building-name[\s\S]*passport-lot-reference[\s\S]*<\/details>/, "optional source/building/lot metadata must stay available without crowding the primary passport creation action");
  assert.ok(createFields.includes('id="passport-complex-name"') && createFields.includes('id="passport-city"'), "complex name and city remain the only primary creation inputs");
});

test("manager UI does not expose experiment setup, metric entry or variant ranking", () => {
  for (const control of ["title-experiment-panel", "description-experiment-panel", "title-experiment-candidates", "description-experiment-snapshots", "description-metric-artifact-file", "passportRenderVariantComparison", "data-variant-comparison"]) {
    assert.ok(!source.includes(control), "manager-facing UI must not expose " + control);
  }
  assert.ok(source.includes("/api/title-experiments/plan"), "existing title experiment backend is retained for future system orchestration");
  assert.ok(source.includes("/api/description-experiments/plan"), "existing description experiment backend is retained for future system orchestration");
  assert.ok(source.includes("const renderVariant=variant=>passportRenderCopyVariant"), "the current grounded generation and review path remains intact");
});


test("passport generation presents one working draft first and keeps alternatives optional", () => {
  const renderStart = source.indexOf("const renderVariant=variant=>passportRenderCopyVariant");
  const renderEnd = source.indexOf("wireCriticFeedback(results)", renderStart);
  const renderer = source.slice(renderStart, renderEnd);
  assert.ok(renderStart >= 0, "generation results must use the single primary-draft renderer");
  assert.ok(renderer.includes("variants.slice(0,1)"), "the first system-ordered draft is the default review surface");
  assert.ok(renderer.includes("variants.slice(1)"), "additional editorial alternatives remain available");
  assert.ok(renderer.includes("Дополнительные редакционные варианты — необязательно"), "alternatives are explicitly optional, not a manager A/B task");
  assert.ok(renderer.includes("не нужно сравнивать"), "the manager is not instructed to compare variants");
});

test("developer page mapping is optional, scope-bound and does not repeat the seed facts", () => {
  const workspace = source.slice(source.indexOf('id="passport-workspace"'), source.indexOf('id="passport-fact-registry"'));
  assert.match(workspace, /<details[^>]*id="passport-developer-collection-panel"[^>]*hidden[\s\S]*Собрать сведения с сайта застройщика/);
  assert.ok(source.includes("function passportRenderDeveloperPageMappings"), "unassigned pages must be presented for explicit mapping");
  assert.ok(source.includes("data-developer-page-assignment"), "each discovered page must have its own mapping control");
  assert.ok(source.includes("pageAssignments,includeSeedPage:false,onlyAssignedPages:true,skipSeedPage:true"), "mapping-only collection must not reassign the seed page or duplicate its facts");
  assert.ok(source.includes("latestPassportVersion.version + 1 !== Number(raw.versionNumber)"), "page mapping must reject stale passport versions");
  assert.ok(source.includes("Выбранный корпус или лот не принадлежит этому ЖК."), "server must reject subject IDs outside the current complex");
  assert.ok(source.includes("new URL(normalizedUrl).origin !== new URL(source.url).origin"), "page mappings must stay on the registered developer website origin");
});


test("Avito copy/export stays locked until the exact saved version is approved by the manager", () => {
  const refreshStart = source.indexOf("function passportRefreshExportReviewStatus");
  const refreshEnd = source.indexOf("function passportInvalidateExportCardsForPassport", refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("publication.approved"), "export availability must derive from the persisted exact-version decision");
  assert.ok(refresh.includes('setAttribute("data-export-approved",exportAllowed?"true":"false")'));
  assert.ok(refresh.includes("button.disabled=!exportAllowed"), "all copy controls must follow approval state");

  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-export-approved="false"'), "newly generated drafts must start unapproved");
  assert.ok(renderer.includes('data-copy-passport="title" disabled'));
  assert.ok(renderer.includes('data-copy-passport="description" disabled'));
  assert.ok(renderer.includes('data-copy-passport="all" disabled'));

  const generationStart = source.indexOf("async function passportGenerateFromSelectedLot");
  const generationEnd = source.indexOf("function passportFormatValue", generationStart);
  const generation = source.slice(generationStart, generationEnd);
  assert.ok(generation.includes("primaryVersionId"), "structured characteristics must be bound to the exact primary content version");
  assert.ok(generation.includes('data-version-id="') && generation.includes('data-copy-passport="structured" disabled'));

  const clickStart = source.indexOf('const copyButton=target?.closest("button[data-copy-passport]")');
  const clickEnd = source.indexOf('const button=target?.closest("button[data-passport-edit-review]")', clickStart);
  const clickHandler = source.slice(clickStart, clickEnd);
  assert.ok(clickHandler.includes('getAttribute("data-export-approved")!=="true"'), "clipboard handler must fail closed even if a disabled control is triggered");

  const editStart = source.indexOf('const response=await fetch("/api/property-passport/review-edit"');
  const editEnd = source.indexOf('}catch(error){status.textContent=error instanceof Error?error.message:"Ошибка повторной проверки";}', editStart);
  const editHandler = source.slice(editStart, editEnd);
  assert.ok(editHandler.includes('setAttribute("data-export-approved","false")'));
  assert.ok(editHandler.includes('copy.disabled=true'), "a successor version must require a new manager decision");

  const reviewStart = source.indexOf('const submitReview=target.closest("button[data-submit-operator-review]")');
  const reviewEnd = source.indexOf('const openButton=target.closest("button[data-open-passport-editor]")', reviewStart);
  const reviewHandler = source.slice(reviewStart, reviewEnd);
  assert.ok(reviewHandler.includes("renderVersions(historyData.versions||[])"), "saving the exact-version decision must refresh the export gate");
});


test("generic history copy revalidates the saved passport version and rejects unsaved text edits", () => {
  const actionsStart = source.indexOf("function wireCardActions()");
  const actionsEnd = source.indexOf("async function openPassportForHistory", actionsStart);
  const actions = source.slice(actionsStart, actionsEnd);
  assert.ok(actions.includes('fetch("/api/objects/"+encodeURIComponent(propertyId)+"/versions",{cache:"no-store"})'),
    "history copy must fetch current server state immediately before copying");
  assert.ok(actions.includes('current.passportSourceCurrent===true'), "history copy must require confirmed current passport lineage");
  assert.ok(actions.includes('current.operatorReview?.decision==="APPROVED"'), "history copy must require approval for the exact saved version");
  assert.ok(actions.includes('current.title===title&&current.description===description'),
    "unsaved text edits must not be copied under an approval for the old content");
  assert.ok(actions.includes('acceptance?.status==="READY"') && actions.includes('acceptance.hardBlockers.length===0'),
    "history copy must require current acceptance without blockers");
  assert.ok(source.includes('data-property-id="\'+esc(v.propertyId)+\'"'), "history cards must carry their exact owning property ID");
});

test("passport-bound generic history copy cannot bypass the exact-version Avito export gate", () => {
  const renderStart = source.indexOf("function renderVersions(versions)");
  const renderEnd = source.indexOf('cards.addEventListener("click"', renderStart);
  const renderer = source.slice(renderStart, renderEnd);
  assert.ok(renderer.includes("data-passport-bound="), "history cards must identify passport-backed versions");
  assert.ok(renderer.includes('passportBound?"true":"false"'), "the passport-bound marker must reflect the version's persisted origin");
  assert.ok(renderer.includes("data-export-approved="), "history cards must carry exact-version publication eligibility");
  assert.ok(renderer.includes('publicationStatus.approved?"true":"false"'), "the export marker must reflect the shared exact-version publication status");
  assert.ok(renderer.includes('passportBound&&!publicationStatus.approved?"disabled'), "copy must be visibly disabled for unapproved passport versions");

  const actionsStart = source.indexOf("function wireCardActions()");
  const actionsEnd = source.indexOf("async function openPassportForHistory", actionsStart);
  const actions = source.slice(actionsStart, actionsEnd);
  assert.ok(actions.includes('if(card.dataset.passportBound==="true"){'), "the generic clipboard handler must independently fail closed for passport-backed versions");
  assert.ok(actions.includes('acceptance?.status==="READY"') && actions.includes('current.operatorReview?.decision==="APPROVED"'), "the handler must revalidate automated acceptance and the exact-version manager decision before copying");
  assert.ok(actions.includes("одобрите менеджером именно эту сохранённую версию"), "the operator must receive an explicit next step to unlock export");
});


test("selecting a saved passport opens it directly without a second manual action", () => {
  assert.ok(source.includes('<label for="passport-recent-list">Открыть сохранённый паспорт</label>'), "the primary control must clearly communicate that selecting a saved passport opens it");
  const handlerStart = source.indexOf('document.getElementById("passport-recent-list").addEventListener("change"');
  const handlerEnd = source.indexOf('document.getElementById("passport-open").addEventListener("click"', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('if(!passportId)return'), "the empty placeholder selection must not trigger an open request");
  assert.ok(handler.includes('document.getElementById("passport-open-id").value=passportId'), "the selected passport ID must remain synchronized with the manual fallback");
  assert.ok(handler.includes('document.getElementById("passport-open").click()'), "choosing a saved passport must invoke the existing guarded open flow immediately");
  assert.ok(handler.indexOf('value=passportId') < handler.indexOf('passport-open").click()'), "the selected ID must be set before the open action starts");
  assert.ok(source.includes('passportRefreshSavedList();'), "the saved passport list must continue to load automatically on workspace startup");
});


test("new-build generation requires an explicit construction-stage choice", () => {
  const stageMarkup = source.match(/<select id="passport-copy-stage">([\s\S]*?)<\/select>/)?.[1] || "";
  assert.ok(stageMarkup.includes('<option value="" selected>Выберите стадию</option>'), "the construction stage must start unselected");
  assert.ok(!stageMarkup.includes('value="UNDER_CONSTRUCTION" selected'), "the UI must not silently assume that a building is under construction");
  assert.ok(stageMarkup.includes('<option value="UNKNOWN">Не подтверждена</option>'), "the operator must be able to explicitly mark an unknown stage");
  const readinessStart = source.indexOf("async function passportRefreshCopyReadiness()");
  const readinessEnd = source.indexOf("function passportRenderNewBuildAcceptance", readinessStart);
  const readiness = source.slice(readinessStart, readinessEnd);
  assert.ok(readiness.includes('if(!constructionStage)'), "readiness must stop before calling the API when the stage is not selected");
  assert.ok(readiness.includes('укажите «Не подтверждена»'), "the operator must receive a clear instruction for unknown stage");
  const generateStart = source.indexOf("async function passportGenerateFromSelectedLot()");
  const generateEnd = source.indexOf('document.getElementById("passport-copy-generate").addEventListener', generateStart);
  const generate = source.slice(generateStart, generateEnd);
  assert.ok(generate.includes('if(!requestedConstructionStage)'), "generation must independently reject an empty construction stage");
});


test("DOCX mapping suggests known two-cell table fields without guessing multi-subject scope", () => {
  const suggestionStart = source.indexOf("function passportSuggestDocxFact");
  const rendererStart = source.indexOf("function passportRenderMappingRows", suggestionStart);
  const rendererEnd = source.indexOf("function passportRenderSubjectOptions", rendererStart);
  const suggestion = source.slice(suggestionStart, rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(suggestion.includes('fieldKey:"property.area"'), "area labels should map to the existing lot-area field");
  assert.ok(suggestion.includes('fieldKey:"property.rooms"'), "room labels should map to the existing room-count field");
  assert.ok(suggestion.includes('fieldKey:"property.price"'), "price labels should map to the existing lot-price field");
  assert.ok(suggestion.includes("replace(/\\s+/g"), "label normalization must collapse ordinary whitespace");
  assert.ok(renderer.includes('cells.length===2&&index===1'), "only a value cell in a simple label/value row receives a field suggestion");
  assert.ok(renderer.includes('matchingSubjects.length===1'), "a suggested selection may be prefilled only when the target scope has one subject");
  assert.ok(renderer.includes('система не угадывает объект'), "ambiguous lot/building targets must remain an explicit operator choice");
  assert.ok(renderer.includes('Проверьте выбранное сопоставление перед сохранением'), "prefilled suggestions must remain visibly reviewable");
});
