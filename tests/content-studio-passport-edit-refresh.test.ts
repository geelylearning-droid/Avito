import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { validatePropertyPassportVersion, type PropertyPassportVersion } from "../src/domain/property-passport.js";
import { ownerSelectedLeadMagnetsFromPassportVersion } from "../src/application/property/passport-lead-magnet.js";
import { isLeadMagnetBoundToPassportVersion, isOperationallyReadyLeadMagnet, type ReadyLeadMagnet } from "../src/application/content/description-intelligence.js";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport variant cards surface repair guidance when critic findings exist", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(!renderer.includes("data-passport-edit-readiness"), "the card must not expose a readiness state");
  assert.ok(renderer.includes("data-passport-edit-issue-summary"), "editorial notes retain a stable update target");
  assert.ok(renderer.includes("issues.length?"), "critic notes expand automatically when findings exist");
  assert.ok(renderer.includes("Редакторские замечания и способы исправления"), "the panel includes the repair path");
  assert.ok(renderer.includes('<details style="margin-top:10px"><summary>Логика подачи и аргументы</summary>'), "strategy reasoning remains available but collapsed by default");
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
  assert.ok(source.includes("Поля доступны для копирования в Avito"), "saved fields must be available without a publication approval step");
});








test("saving a passport edit creates a new version without running editorial checks", () => {
  const handlerStart = source.indexOf('const button=target?.closest("button[data-passport-edit-save]")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('fetch("/api/property-passport/review-edit"'), "the edit action must persist through the version endpoint");
  assert.ok(handler.includes("Новая версия сохранена. Исходная версия осталась в истории."), "the owner receives a clear save result");
  assert.ok(handler.includes("Автоматическая диагностика не запускалась"), "saving edits must not trigger self-review");
  assert.ok(!handler.includes("passportRenderNewBuildAcceptance"), "saving must not rerun or require New Build Acceptance");
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-edit")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-version")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("contentStore.updateVersion"), "the edit route must create an immutable successor directly");
  assert.ok(!route.includes("preparePassportNewBuildCopywriterInput"), "saving an edit must not require current passport readiness");
  assert.ok(!route.includes("createReviewedVariants"), "saving an edit must not rerun Copy Critic or New Build Acceptance");
});



test("saving a new edit version clears stale diagnostics from the previous version", () => {
  const handlerStart = source.indexOf('const button=target?.closest("button[data-passport-edit-save]")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes("reviewResult.replaceChildren()"),
    "old review details must not be presented as if they applied to the new version");
  assert.ok(handler.includes("Редакторская диагностика для этой версии не запускалась"),
    "the new version must clearly state that diagnostics were not rerun");
});


test("reopening a saved passport version restores its source context onto the edit card", () => {
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result"  data-export-saved-title="\'');
  assert.ok(historyStart >= 0, "history editor card must be rendered");
  const historyCard = source.slice(historyStart, historyStart + 1800);
  for (const [attribute, metadata] of [
    ["data-passport-id", "meta.passportId"],
    ["data-source-passport-version", "sourcePassportVersion"],
    ["data-passport-version", "currentVersion"],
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
    "the separate structured-characteristics export card must carry its own selected-lot context");
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result"  data-export-saved-title="\'');
  const historyCard = source.slice(historyStart, historyStart + 2200);
  assert.ok(historyCard.includes("meta.displayedCharacteristics||[]"), "reopened historical versions must restore their saved characteristics");
  const copyStart = source.indexOf('const value=kind==="title"');
  const copyEnd = source.indexOf('if(typeof value!=="string"', copyStart);
  const copyHandler = source.slice(copyStart, copyEnd);
  assert.ok(copyHandler.includes('card?.querySelectorAll("[data-structured-values] li")'), "copy-all must read characteristics from the same version card");
  assert.ok(!copyHandler.includes("passportCopyResults.querySelectorAll"), "copy-all must not pull characteristics from another version or workspace card");
});


test("reopened passport version restores a complete export and saved-version status", () => {
  const historyStart = source.indexOf('results.innerHTML=\'<article class="result"  data-export-saved-title="\'');
  const historyEnd = source.indexOf('document.getElementById("passport-copy-status")', historyStart);
  const historyCard = source.slice(historyStart, historyEnd);
  assert.ok(historyCard.includes("data-version-export-status"), "reopened versions must show their export status");
  assert.ok(historyCard.includes('data-copy-passport="all"'), "reopened versions must offer a complete copy action");
  assert.ok(historyCard.includes('data-copy-passport="structured"'), "reopened versions must offer a separate copy action for their own structured characteristics");
  assert.ok(historyCard.includes("meta.displayedCharacteristics||[]"), "reopened versions must export their own saved structured characteristics");
  const decisionContext = source.slice(historyStart - 1000, historyStart);
  assert.ok(!decisionContext.includes("passportPublicationStatus(version)"), "reopened export must not consult publication or approval status");
  assert.ok(historyCard.includes("Сохранённая версия доступна для копирования"), "the reopened export must state direct availability without a permission check");
  assert.ok(!source.includes('automated&&decision==="APPROVED"&&sourceCurrent'), "manual publication is not controlled by an automated permission formula");
  assert.ok(source.includes("Публикация на Avito выполняется вручную; решение о ней остаётся за владельцем."), "the status must keep actual placement separate from draft export");
  const handlerStart = source.indexOf("function passportUpdateExportStatus");
  const handlerEnd = source.indexOf("function passportInvalidateExportCardsForPassport", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes("button.disabled=false"), "saved successor versions remain exportable without manager approval");
  assert.ok(!handler.includes("button.disabled=true"), "missing history metadata cannot disable export");
});


test("direct edit saving preserves source characteristics and clears stale acceptance", () => {
  const routeStart = source.indexOf('req.url === "/api/property-passport/review-edit"');
  const routeEnd = source.indexOf('req.url === "/api/synthetic-demo"', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("contentStore.updateVersion"), "the edit route must create an immutable successor");
  const storeSource = readFileSync(new URL("../src/infrastructure/db/postgres-content-studio-store.ts", import.meta.url), "utf8");
  const updateStart = storeSource.indexOf("async updateVersion");
  const updateEnd = storeSource.indexOf("\n  }", updateStart);
  const update = storeSource.slice(updateStart, updateEnd);
  assert.ok(update.includes("...((previous.generator ?? {}) as Record<string,unknown>)"), "source metadata and structured characteristics must carry forward");
  assert.ok(update.includes("editedFromVersionId: id"), "the successor must retain exact source-version lineage");
  assert.ok(update.includes("delete generator.newBuildAcceptance"), "a previous acceptance result must not be presented as if it covered edited text");
  assert.ok(update.includes("JSON.stringify(previous.claims ?? [])"), "source fact provenance must remain attached to the successor");
});


test("Avito export copies the current visible text without an approval or re-review gate", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('data-passport-edit-title'), "generated cards must expose the current title field");
  assert.ok(renderer.includes('data-passport-edit-description'), "generated cards must expose the current description field");
  const copyStart = source.indexOf('const value=kind==="title"');
  const copyEnd = source.indexOf('if(typeof value!=="string"', copyStart);
  const copyHandler = source.slice(copyStart, copyEnd);
  assert.ok(copyHandler.includes('card?.querySelector("[data-passport-edit-title]")?.value'), "copy must use the current visible title");
  assert.ok(copyHandler.includes('card?.querySelector("[data-passport-edit-description]")?.value'), "copy must use the current visible description");
  assert.ok(!copyHandler.includes("data-export-saved-title"), "export must not require a saved title baseline");
  assert.ok(!copyHandler.includes("data-export-saved-description"), "export must not require a saved description baseline");
  assert.ok(!copyHandler.includes("Текст изменён и ещё не сохранён"), "unsaved edits must not be blocked from manual export");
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
  assert.ok(upload.includes('encodeURIComponent(requestedPassportId)+\'/documents\''), "DOCX upload must target the captured passport");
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
  assert.ok(openHandler.includes("Паспорт открыт, но структуру документа восстановить не удалось"), "a corrupt document must not prevent the rest of the passport from opening");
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


test("passport approval is not exposed as an operator step; legacy endpoint remains version-safe", () => {
  const routeStart = source.indexOf("const passportApprovalMatch");
  const routeEnd = source.indexOf("const passportReviewMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("raw.confirmApproval !== true"), "the retained compatibility endpoint still requires explicit confirmation");
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"), "the retained endpoint rejects stale versions");
  assert.ok(route.includes("approvePropertyPassportVersion("), "the endpoint retains its domain validation contract");
  assert.ok(route.includes("store.saveVersion({ version: approved.version"), "the endpoint persists an immutable version");
  assert.ok(!source.includes('id="passport-approve-version"'), "the manager workspace must not expose a passport approval action");
  assert.ok(!source.includes('id="passport-approval-panel"'), "the workspace must not present an approval panel");
  assert.ok(!source.includes('document.getElementById("passport-approve-version").addEventListener'), "no approval confirmation workflow remains in the operator UI");
});


test("passport lead-magnet handoff uses the exact bound artifact when explicitly selected", () => {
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
          primary: true,
          sla: { duration: "30 минут", confirmedBy: "manager-1", confirmedAt: now, processRef: "SOP-AVITO-CHAT-01" },
        },
      }],
    },
  };
  const directAsset: ReadyLeadMagnet = {
    kind: "PRESENTATION", title: "Презентация ЖК", ready: true, approved: true, deliverable: true,
    deliverableSummary: "Презентация проекта с планировками и условиями покупки.",
    deliverySla: "В течение 30 минут",
    operationalEvidence: {
      passportMediaId: "media-1", passportArtifactId: "artifact-1",
      passportVersionId: version.id, passportVersion: version.version,
      assetLocator: "https://cdn.example/presentation.pdf", sha256: "a".repeat(64),
    },
  };
  assert.equal(isOperationallyReadyLeadMagnet(directAsset, now), true, "the owner-attached artifact has operational evidence");
  assert.equal(isLeadMagnetBoundToPassportVersion(directAsset, version), true, "the selected artifact is bound to this immutable passport version");
  const assets = ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", now);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.operationalEvidence?.passportVersionId, version.id);
  assert.equal(assets[0]?.operationalEvidence?.passportArtifactId, "artifact-1");
  assert.equal(assets[0]?.deliverableSummary, "Презентация проекта с планировками и условиями покупки.");
  assert.equal(assets[0]?.deliverySla, "В течение 30 минут");
  assert.equal(ownerSelectedLeadMagnetsFromPassportVersion({ ...version, status: "DRAFT" }, "lot-1", now).length, 1, "DRAFT passports do not require separate approval");
  assert.deepEqual(ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-unknown", now), [], "assets cannot leak across selected lots");
  const expired = { ...version, snapshot: { ...version.snapshot, media: version.snapshot.media.map(item => item.leadMagnet ? { ...item, leadMagnet: { ...item.leadMagnet, validUntil: "2020-01-01T00:00:00.000Z" } } : item) } };
  assert.equal(ownerSelectedLeadMagnetsFromPassportVersion(expired, "lot-1", now).length, 1, "expiry metadata is optional and does not gate the listing");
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
  assert.notEqual(validation.status, "BLOCKED", "lead-magnet approval metadata is advisory");
  assert.ok(!validation.issues.some(issue => issue.code === "snapshot_lead_magnet_operational_attestation_invalid"));
});

test("lead-magnet attachment endpoint binds the owner-selected material without a separate approval or SLA workflow", () => {
  const routeStart = source.indexOf("const passportLeadMagnetMatch");
  const routeEnd = source.indexOf("const passportApprovalMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(!route.includes("raw.confirmRights") && !route.includes("raw.confirmApproval"));
  assert.ok(route.includes('rightsStatus: "CONFIRMED"'));
  assert.ok(route.includes("rightsConfirmedBy: accessUsername"));
  assert.ok(route.includes('deliveryChannels: ["AVITO_CHAT"]'));
  assert.ok(route.includes('raw.kind as PassportMediaAsset["kind"]'), "the API persists the owner-selected media kind");
  assert.ok(!route.includes("slaProcessRef"));
  assert.ok(!route.includes("raw.ownerId") && !route.includes("raw.validUntil") && !route.includes("raw.slaDuration"));
  assert.ok(route.includes('status: "DRAFT" as const'));
  assert.ok(source.includes('id="passport-lead-magnet-save"'));
  assert.ok(!source.includes('confirmRights:true,confirmApproval:true'));
  const copywriter = readFileSync(new URL("../src/application/content/passport-newbuild-copywriter.ts", import.meta.url), "utf8");
  assert.ok(copywriter.includes("ownerSelectedLeadMagnetsFromPassportVersion"), "owner-attached lead-magnet assets must enter the existing copywriter pipeline");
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

test("developer intake presents unsafe page scope as read-only exceptions, not manual mapping work", () => {
  const workspace = source.slice(source.indexOf('id="passport-workspace"'), source.indexOf('id="passport-fact-registry"'));
  assert.match(workspace, /<details[^>]*id="passport-developer-collection-panel"[^>]*hidden[\s\S]*Собрать сведения с сайта застройщика/);
  const rendererStart = source.indexOf("function passportRenderDeveloperPageMappings(pages){");
  const rendererEnd = source.indexOf('document.getElementById("passport-developer-collect").addEventListener', rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(rendererStart >= 0 && rendererEnd > rendererStart, "intake must retain a dedicated exception renderer");
  assert.ok(renderer.includes("Исключения автоматического сбора"), "unsafe pages must be identified as exceptions");
  assert.ok(renderer.includes("исключены из паспорта"), "facts without proven scope must remain outside the passport");
  assert.ok(renderer.includes("Ручное сопоставление не требуется"), "the operator must not be asked to classify every discovered page");
  assert.ok(!renderer.includes("data-developer-page-assignment"), "the primary intake UI must not render page-by-page assignment controls");
  assert.ok(!renderer.includes("pageAssignments"), "the primary intake UI must not submit manual page assignments");
  assert.ok(source.includes("latestPassportVersion.version + 1 !== Number(raw.versionNumber)"), "legacy collection endpoint must still reject stale passport versions");
  assert.ok(source.includes("Выбранный корпус или лот не принадлежит этому ЖК."), "server must reject subject IDs outside the current complex");
  assert.ok(source.includes("new URL(normalizedUrl).origin !== new URL(source.url).origin"), "legacy page mappings must stay on the registered developer website origin");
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


test("new-build generation requires an explicit construction-stage choice without a preflight panel", () => {
  const stageMarkup = source.match(/<select id="passport-copy-stage">([\s\S]*?)<\/select>/)?.[1] || "";
  assert.ok(stageMarkup.includes('<option value="" selected>Выберите стадию</option>'), "the construction stage must start unselected");
  assert.ok(!stageMarkup.includes('value="UNDER_CONSTRUCTION" selected'), "the UI must not silently assume that a building is under construction");
  assert.ok(stageMarkup.includes('<option value="UNKNOWN">Не подтверждена</option>'), "the operator must be able to explicitly mark an unknown stage");
  const generateStart = source.indexOf("async function passportGenerateFromSelectedLot()");
  const generateEnd = source.indexOf('document.getElementById("passport-copy-generate").addEventListener', generateStart);
  const generate = source.slice(generateStart, generateEnd);
  assert.ok(generate.includes('if(!requestedConstructionStage)'), "generation must independently reject an empty construction stage");
});


test("DOCX mapping renderer delegates semantic suggestions and keeps exact object selection", () => {
  const rendererStart = source.indexOf("function passportRenderMappingRows");
  const rendererEnd = source.indexOf("function passportRenderSubjectOptions", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(/import \{ buildDocxPassportMappingItems, buildDocxPassportSuggestedMappings(?:, buildDocxPassportComplexAutoMappings)? \}/.test(source), "the server must delegate DOCX row interpretation and explicit bulk mapping to the isolated module");
  assert.ok(renderer.includes("buildDocxPassportMappingItems(blocks||[])"), "the renderer must consume normalized mapping items from the tested module");
  assert.ok(source.includes('buildDocxPassportSuggestedMappings(passportDocumentBlocks,{scope,subjectId})'), "bulk suggestions must use only the explicitly selected scope and subject");
  assert.ok(renderer.includes("matchingSubjects.length===1"), "a suggested selection may be prefilled only when the target scope has one subject");
  assert.ok(renderer.includes("система не угадывает объект"), "ambiguous lot/building targets must remain an explicit operator choice");
  assert.ok(renderer.includes("Проверьте выбранное сопоставление перед сохранением"), "prefilled suggestions must remain visibly reviewable");
});

test("owner-controlled passport export is independent of acceptance, manager decisions and passport freshness", () => {
  const helperStart = source.indexOf("function passportExportStatusText(version)");
  const helperEnd = source.indexOf("function passportInvalidateExportCardsForPassport", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.ok(!helper.includes("operatorReview"), "publication status must not depend on manager decisions");
  assert.ok(!helper.includes("passportSourceCurrent"), "publication status must not depend on passport freshness");
  assert.ok(helper.includes("доступны для копирования"), "saved fields remain exportable");
  const renderStart = source.indexOf("function passportRenderCopyVariant");
  const renderEnd = source.indexOf("async function passportGenerateFromSelectedLot", renderStart);
  const renderer = source.slice(renderStart, renderEnd);
  assert.ok(!renderer.includes("data-open-manager-review"), "manager approval is not an operator action");
  assert.ok(!renderer.includes("допуск к ручной публикации"), "export has no publication permission state");
  assert.ok(renderer.includes('data-copy-passport="all"'), "the primary draft can be copied");
  assert.ok(!source.includes('const managerButton=target?.closest("button[data-open-manager-review]")'), "no manager review handler remains in the operator UI");
});

  const openStart = source.indexOf('const openButton=target.closest("button[data-open-passport-editor]")');
  const openEnd = source.indexOf("function diffParts", openStart);
  const openHandler = source.slice(openStart, openEnd);
test("historical listing editor keeps its source apartment even when it is absent from the latest passport", () => {
  const handlerStart = source.indexOf('const openButton=target.closest("button[data-open-passport-editor]")');
  const handlerEnd = source.indexOf('function diffParts', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('historicalLotOption.value=meta.selectedLotId'), "the original apartment must remain selectable from saved listing lineage");
  assert.ok(handler.includes('historicalLotOption.textContent="Исходная квартира из сохранённой версии"'), "the fallback option must be clearly identified");
  assert.ok(!handler.includes("lotExists"), "removing a lot from the latest passport must not block editing its historical listing");
  assert.ok(!handler.includes("отсутствует в текущей версии паспорта"), "the editor must not reject a valid historical source");
});

test("older passport-backed drafts can be saved without a current-snapshot or readiness gate", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-edit")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-version")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("Number(metadata.passportVersion) !== Number(raw.sourcePassportVersion)"), "the source snapshot must remain bound to its original version");
  assert.ok(route.includes("contentStore.updateVersion"), "the historical version must be saved as an immutable successor");
  assert.ok(!route.includes("getLatestVersion"), "a newer passport snapshot must not block editing the historical draft");
  assert.ok(!route.includes("preparePassportNewBuildCopywriterInput"), "editing must not depend on current passport readiness");
  assert.ok(route.includes("metadata.constructionStage !== raw.constructionStage"), "the exact source construction stage must not be relabelled");
  const editHandlerStart = source.indexOf('const button=target?.closest("button[data-passport-edit-save]")');
  const editHandlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', editHandlerStart);
  const editHandler = source.slice(editHandlerStart, editHandlerEnd);
  assert.ok(editHandler.includes("copy.disabled=false"), "a saved successor remains immediately exportable");
});

test("version history displays the persisted automated review and complete acceptance diagnostics", () => {
  const renderStart=source.indexOf("function renderVersions(versions)");
  const renderEnd=source.indexOf('cards.addEventListener("click",async(event)=>{',renderStart);
  const renderer=source.slice(renderStart,renderEnd);
  assert.ok(renderer.includes("generator.automatedReview"));
  assert.ok(renderer.includes("generator.newBuildAcceptance"));
  assert.ok(renderer.includes("reviewIssues.map"));
  assert.ok(renderer.includes("review.reviewedAt"));
  assert.ok(renderer.includes("issue.suggestedAction"));
  assert.ok(renderer.includes("acceptance?.hardBlockers"));
  assert.ok(renderer.includes("acceptance?.managerQuestions"));
  assert.ok(renderer.includes("New Build Acceptance"));
});

