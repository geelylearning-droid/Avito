import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport generation never reports publication approval from automated checks alone", () => {
  const routeStart = source.indexOf('req.url === "/api/property-passport/draft"');
  const routeEnd = source.indexOf('req.url === "/api/property-passport/review-edit"', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("automatedChecksPassed:"), "automated review status must be reported separately");
  assert.ok(route.includes('managerDecision: "NOT_REVIEWED"'), "a generated draft has no manager decision yet");
  assert.ok(route.includes("exportAvailable: true"), "export availability must remain independent of publication readiness");
  assert.ok(route.includes("publicationReady: !!brokerPersona"), "publication readiness must require the configured agent profile");
  assert.ok(route.includes("variant.content.complianceStatus === \"PASSED\""), "editorial quality remains separately reported");
  assert.ok(source.includes("Система выбрала основной вариант по полноте аргументации и редакторскому качеству"), "the operator sees the system-selected primary draft rather than an approval workflow");
  assert.ok(!source.includes("решение менеджера: не принято"), "the operator UI must not ask for a manager decision");
});

test("copying a saved listing exports the visible text without a review or persistence preflight", () => {
  const copyHandlerStart = source.indexOf('cards.querySelectorAll("[data-copy]")');
  const copyHandlerEnd = source.indexOf('cards.querySelectorAll("[data-save]")', copyHandlerStart);
  const handler = source.slice(copyHandlerStart, copyHandlerEnd);
  assert.ok(handler.includes('navigator.clipboard.writeText(title+"\\\\n\\\\n"+description)'), "copy must use the text currently visible in the editor");
  assert.ok(!handler.includes("fetch("), "copying must not trigger an extra server round trip");
  assert.ok(!handler.includes("savedVersionMatches"), "unsaved visible edits can be copied without first saving a new version");
  assert.ok(!handler.includes("newBuildAcceptance"), "editorial diagnostics must not participate in export");
});

test("reopening a historical passport version never disables export based on publication status", () => {
  const handlerStart = source.indexOf('const openButton=target.closest("button[data-open-passport-editor]")');
  const handlerEnd = source.indexOf("function diffParts", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('data-copy-passport="structured"'), "historical editor must expose structured characteristics");
  assert.ok(handler.includes('data-copy-passport="title"'), "historical editor must expose title copy");
  assert.ok(handler.includes('data-copy-passport="description"'), "historical editor must expose description copy");
  assert.ok(handler.includes('data-copy-passport="all"'), "historical editor must expose full listing copy");
  assert.ok(!handler.includes("publicationStatus.approved"), "publication status must not disable historical export");
  assert.ok(!handler.includes('data-export-approved'), "historical export must not carry a permission flag");
  assert.ok(handler.includes("Сохранённая версия доступна для копирования"), "historical version status must describe direct availability");
});

test("current and reopened listing cards can export the visible draft as editable DOCX", () => {
  assert.equal((source.match(/data-export-docx>/g) ?? []).length, 2, "both generated and reopened version cards expose DOCX export");
  assert.ok(source.includes('fetch("/api/property-passport/export-docx"'), "the export action calls the DOCX endpoint");
  assert.ok(source.includes('link.download="avito-listing.docx"'), "the browser downloads a DOCX file");
  assert.ok(source.includes('querySelector("[data-passport-edit-title]")?.value'), "DOCX uses the currently visible title, including unsaved edits");
  assert.ok(source.includes('querySelector("[data-passport-edit-description]")?.value'), "DOCX uses the currently visible description, including unsaved edits");
  assert.ok(source.includes('querySelectorAll("[data-structured-values] li")'), "DOCX uses characteristics from the same version card");
  assert.ok(source.includes("Несохранённые правки также включены"), "the UI explains that file export does not implicitly save a new content version");
});

test("passport copy actions copy visible fields without checking saved history or review status", () => {
  const handlerStart = source.indexOf('const copyButton=target?.closest("button[data-copy-passport]")');
  const handlerEnd = source.indexOf('const button=target?.closest("button[data-passport-edit-save]")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(source.includes("async function passportWriteClipboardText(value)"), "copy must provide a compatibility helper");
  assert.ok(source.includes('document.execCommand("copy")'), "copy must fall back when the Clipboard API is unavailable or denied");
  assert.ok(handler.includes("passportWriteClipboardText(value.trim())"), "copy must use the visible field values through the compatibility helper");
  assert.ok(handler.includes('kind==="structured"'), "structured apartment characteristics must remain directly copyable");
  assert.ok(handler.includes('kind==="all"'), "the complete listing must remain directly copyable");
  assert.ok(!handler.includes("fetch("), "copy must not perform a server round trip");
  assert.ok(!handler.includes("data-export-approved"), "copy must not depend on export approval state");
  assert.ok(!handler.includes("newBuildAcceptance"), "editorial diagnostics must not restrict copy actions");
});

test("passport copywriter preparation has one unambiguous module import", () => {
  const importLine = 'import { generateNewBuildVariantsFromLatestPassport, preparePassportNewBuildCopywriterInput } from "../src/application/content/passport-newbuild-copywriter.js";';
  assert.equal(source.split(importLine).length - 1, 1, "the shared preflight helper must be imported exactly once");
  assert.ok(!source.includes('import { preparePassportNewBuildCopywriterInput }'), "do not add a duplicate named import");
});

test("saving an edited variant does not rerun or require automated acceptance", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-edit")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-version")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("contentStore.updateVersion"), "edited text must be saved as an immutable successor");
  assert.ok(!route.includes("createReviewedVariants"), "saving an edit must not run Copy Critic or New Build Acceptance");
  assert.ok(!route.includes("preparePassportNewBuildCopywriterInput"), "saving an edit must not depend on passport readiness");
  assert.ok(source.includes("Автоматическая диагностика не запускалась"), "the UI must describe the save honestly");
  assert.ok(source.includes("Исходная версия осталась в истории."), "the edit flow must explain that the previous version remains preserved");
  assert.ok(!source.includes("Результат повторной проверки · "), "the edit flow must not present a fresh review result it did not run");
  assert.ok(!source.includes("Требуется отдельное решение менеджера."), "there is no manager approval step in the operator workflow");
});

test("opening or creating a passport refreshes the selected lot without retaining prior selections", () => {
  const openStart = source.indexOf('document.getElementById("passport-open").addEventListener("click"');
  const openEnd = source.indexOf("passportCreateButton.addEventListener", openStart);
  const openHandler = source.slice(openStart, openEnd);
  assert.ok(openHandler.indexOf("passportRenderCopyLotOptions(true)") > openHandler.indexOf("passportRenderApplicability()"), "opening an existing passport must reset the prior lot selection");

  const createStart = source.indexOf("passportCreateButton.addEventListener");
  const createEnd = source.indexOf("passportUploadButton.addEventListener", createStart);
  const createHandler = source.slice(createStart, createEnd);
  assert.ok(createHandler.includes("passportRenderCopyLotOptions(true)"), "creating a passport must reset the previous passport's lot selection");
  assert.ok(createHandler.indexOf("passportRenderCopyLotOptions(true)") < createHandler.indexOf("passportRefreshVersions()"), "new passport lot options must refresh immediately after workspace replacement");
});


test("passport generation requires an explicit lot choice and never defaults to the first apartment", () => {
  const rendererStart = source.indexOf("function passportRenderCopyLotOptions(");
  const rendererEnd = source.indexOf("function passportRenderNewBuildAcceptance", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('<option value="">Выберите квартиру</option>'), "the lot selector must start with an explicit placeholder");
  assert.ok(renderer.includes("if(!resetSelection&&lots.some(lot=>lot.id===previous))select.value=previous"), "only an existing workspace may retain its valid selection");
  assert.ok(renderer.includes('else select.value=""'), "a new or switched passport must not inherit or default a lot");
  assert.ok(renderer.includes("passportUpdateGenerateAvailability()"), "lot rendering recalculates generation availability from all required selections");
  assert.ok(source.includes('function passportUpdateGenerateAvailability(){'), "one shared helper owns the generation availability rule");
  assert.ok(source.includes('disabled=!passportWorkspaceState||!lot||!stage'), "generation remains disabled until passport, exact lot and construction stage are selected");
  const changeStart = source.indexOf('document.getElementById("passport-copy-lot").addEventListener("change"');
  const changeEnd = source.indexOf('document.getElementById("passport-copy-stage").addEventListener("change"', changeStart);
  const change = source.slice(changeStart, changeEnd);
  assert.ok(change.includes("passportInvalidateGeneratedDraftForSelectionChange"), "choosing or clearing a lot uses the shared invalidation handler");
  assert.ok(source.includes("passportRenderCopyLotOptions(true)"), "opening or creating a passport explicitly resets the prior lot choice");
  assert.ok(source.includes('if(data.lotId){document.getElementById("passport-copy-lot").value=data.lotId;passportUpdateGenerateAvailability();}'), "a newly added lot is selected without bypassing the required construction-stage choice");
});

test("passport workflow presents facts and applicability before generation and exposes result navigation", () => {
  const factRegistry = source.indexOf('id="passport-fact-registry"');
  const applicability = source.indexOf('id="passport-applicability-tools"');
  const generation = source.indexOf('id="passport-copy-generation"');
  const results = source.indexOf('id="passport-copy-results"');
  assert.ok(factRegistry >= 0 && applicability > factRegistry, "fact review must precede optional applicability settings");
  assert.ok(applicability > factRegistry && generation > applicability, "applicability must be available before copy generation");
  assert.ok(source.includes('href="#passport-copy-results">4. Редактура и экспорт</a>'), "the primary workflow navigation must lead to the generated result and export area");
  assert.ok(source.includes('href="#passport-version-history">5. История версий и экспорт</a>'), "the primary workflow navigation must describe content-version history accurately");
  assert.ok(source.includes("Сбор с сайта застройщика, ручное добавление фактов и профиль покупателя — дополнительные инструменты"), "optional enrichment must not look like mandatory steps in the primary journey");
  assert.ok(source.includes('id="passport-version-history"'), "passport version history must have a stable navigation target");
  assert.ok(results > generation, "the review/export destination must be inside the generation result flow");
});

test("passport generation starts directly from the selected lot and stage without a readiness preflight", () => {
  assert.ok(!source.includes('id="passport-copy-readiness"'), "the operator journey must not include a separate readiness panel");
  assert.ok(!source.includes("passportRefreshCopyReadiness"), "lot and stage changes must not trigger redundant preflight requests");
  assert.ok(!source.includes("/readiness"), "the operator journey must not call a readiness endpoint");
  const invalidationStart = source.indexOf("function passportInvalidateGeneratedDraftForSelectionChange");
  const invalidationEnd = source.indexOf("function passportRenderCopyLotOptions", invalidationStart);
  const invalidation = source.slice(invalidationStart, invalidationEnd);
  assert.ok(invalidation.includes("passportGenerationRequestSequence++"), "changing either selection invalidates an in-flight generation");
  assert.ok(invalidation.includes("passportUpdateGenerateAvailability()"), "selection changes refresh generation availability");
  assert.ok(source.includes('document.getElementById("passport-copy-lot").addEventListener("change",passportInvalidateGeneratedDraftForSelectionChange)'), "lot changes use the shared invalidation handler");
  assert.ok(source.includes('document.getElementById("passport-copy-stage").addEventListener("change",passportInvalidateGeneratedDraftForSelectionChange)'), "stage changes use the shared invalidation handler");
  const generationStart = source.indexOf("async function passportGenerateFromSelectedLot");
  const generationEnd = source.indexOf("function passportFormatValue", generationStart);
  const generation = source.slice(generationStart, generationEnd);
  assert.ok(generation.includes("if(!selectedLotId)"), "generation still requires an explicitly selected apartment");
  assert.ok(generation.includes("if(!requestedConstructionStage)"), "generation still requires an explicit stage or UNKNOWN");
  assert.ok(generation.includes("finally{if(requestSequence===passportGenerationRequestSequence)passportUpdateGenerateAvailability();}"), "completion or failure restores availability using the same lot-and-stage rule");
});

test("passport generation presents one primary draft as the manager task, not variant selection", () => {
  assert.ok(source.includes('id="passport-copy-generate" type="button" disabled>Создать основной черновик</button>'), "the primary action must describe the manager's actual task");
  assert.ok(source.includes("Сравнивать их или выбирать победителя не нужно."), "the manager must not be assigned variant comparison or winner selection");
  assert.ok(source.includes("const primaryVariant=variants.slice(0,1)"), "the first generated draft remains the single primary working draft");
  assert.ok(source.includes("Система выбрала основной вариант по полноте аргументации и редакторскому качеству"), "the UI must explain the system-selected primary draft without presenting a permission check");
  assert.ok(source.includes("<h3>Основной черновик</h3>"), "the main result must be presented as the primary draft, not a draft awaiting approval");
  assert.ok(source.includes("Замечания по исходным данным ("), "non-blocking intake notes must not displace the primary result");
  assert.ok(source.includes("const issueDetails=issueCards?"), "non-blocking notes must be placed in a collapsed details section");
  assert.ok(source.includes("Это не прогноз конверсии"), "editorial quality ranking must not be presented as proven conversion performance");
  assert.ok(source.includes("Дополнительные редакционные варианты — необязательно"), "additional variants remain available only on demand");
  assert.ok(source.includes('status.textContent="Основной черновик создан · паспорт v"'), "the completion message must report the primary result, not make the manager process variant counts");
  assert.ok(source.includes('status.textContent="Готовим основной черновик…"'), "generation progress must describe the work rather than a preflight check");
});

test("generic generated cards leave publication decisions to the owner", () => {
  assert.ok(!source.includes("Решение менеджера:</strong> не принято"), "generated cards do not request manager approval");
});


test("generic draft edits reload history for the originating property and preserve successor version identity", () => {
  const renderStart = source.indexOf('cards.innerHTML=bbHtml');
  const renderEnd = source.indexOf("wireCriticFeedback(cards)", renderStart);
  const renderer = source.slice(renderStart, renderEnd);
  assert.ok(renderer.includes('data-property-id="\'+esc(result.propertyId||"")'), "each generic result card must retain its originating property ID");
  const handlerStart = source.indexOf("function wireCardActions()");
  const handlerEnd = source.indexOf("async function openPassportForHistory", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes("propertyId=card?.dataset.propertyId"), "saving must use the property bound to the edited card, not the current history selector");
  assert.ok(handler.includes("savedObjects.value=propertyId"), "the history selector must follow the originating property after save");
  assert.ok(handler.includes('encodeURIComponent(propertyId)+"/versions"'), "the refreshed history must be loaded for the originating property");
  assert.ok(handler.includes("if(!data.versionId||data.versionId===versionId)"), "the editor must require a distinct successor version ID");
  assert.ok(handler.includes("Правки сохранены отдельной версией."), "the saved successor version must be identified to the operator");
});

test("passport generation responses are bound to the initiating passport, lot and stage", () => {
  const declaration = source.slice(source.indexOf("let passportWorkspaceState"), source.indexOf("const passportFactChoices"));
  assert.ok(declaration.includes("passportGenerationRequestSequence=0"), "generation requests need a monotonic identity");
  const generationStart = source.indexOf("async function passportGenerateFromSelectedLot");
  const generationEnd = source.indexOf("function passportFormatValue", generationStart);
  const generation = source.slice(generationStart, generationEnd);
  assert.ok(generation.includes("const requestedPassportId=passportWorkspaceState.passportId"), "capture the initiating passport");
  assert.ok(generation.includes("const requestedPassportVersion=passportWorkspaceState.version"), "capture the initiating passport version");
  assert.ok(generation.includes("const requestSequence=++passportGenerationRequestSequence"), "each generation request needs a unique sequence");
  assert.ok(generation.includes("passportWorkspaceState?.passportId!==requestedPassportId"), "ignore results after switching passports");
  assert.ok(generation.includes("passportWorkspaceState?.version!==requestedPassportVersion"), "ignore results after the source version changes");
  assert.ok(generation.includes('document.getElementById("passport-copy-lot").value!==selectedLotId'), "ignore results after selecting another lot");
  assert.ok(generation.includes('document.getElementById("passport-copy-stage").value!==requestedConstructionStage'), "ignore results after changing construction stage");
  assert.ok(generation.includes("requestSequence===passportGenerationRequestSequence"), "stale failures and finally handlers must not overwrite a newer request");
});

test("passport generation is invalidated as soon as a workspace switch is requested", () => {
  const historyStart = source.indexOf("async function openPassportForHistory");
  const history = source.slice(historyStart, source.indexOf("\n}", historyStart) + 2);
  assert.ok(history.indexOf("passportGenerationRequestSequence++") < history.indexOf('fetch("/api/property-passport/'), "history navigation must invalidate pending generation before its request");
  assert.ok(history.includes("passportRenderCopyLotOptions(true)"), "opening a passport from history must clear the previous lot choice");
  const openStart = source.indexOf('document.getElementById("passport-open").addEventListener');
  const open = source.slice(openStart, source.indexOf('passportCreateButton.addEventListener', openStart));
  assert.ok(open.indexOf("passportGenerationRequestSequence++") < open.indexOf('fetch("/api/property-passport/'), "opening a passport must invalidate pending generation before fetching it");
  const createStart = source.indexOf('passportCreateButton.addEventListener');
  const create = source.slice(createStart, source.indexOf('passportUploadButton.addEventListener', createStart));
  assert.ok(create.indexOf("passportGenerationRequestSequence++") < create.indexOf('fetch("/api/property-passport"'), "creating a passport must invalidate pending generation before posting it");
});

test("passport fact registry uses manager-facing labels and collapses technical provenance", () => {
  const helperStart = source.indexOf("function passportFactStatusLabel");
  const helperEnd = source.indexOf("async function passportRefreshFactRegistry", helperStart);
  const helpers = source.slice(helperStart, helperEnd);
  assert.ok(helpers.includes('OPERATOR_CONFIRMED:"Подтверждён менеджером"'), "manager-confirmed facts need a readable Russian label");
  assert.ok(helpers.includes('CONFLICTED:"Есть противоречие"'), "conflicting facts must be obvious to the operator");
  assert.ok(helpers.includes('CANDIDATE:"Требует проверки"'), "candidate facts must not look confirmed");
  assert.ok(helpers.includes('COMPLEX:"ЖК"') && helpers.includes('BUILDING:"Корпус"') && helpers.includes('LOT:"Квартира"'), "fact scopes must be translated into operator language");
  const registryStart = source.indexOf("async function passportRefreshFactRegistry");
  const registryEnd = source.indexOf('document.getElementById("passport-facts-refresh")', registryStart);
  const renderer = source.slice(registryStart, registryEnd);
  assert.ok(renderer.includes('<details class="hint"'), "technical provenance should be available on demand rather than crowding every fact card");
  assert.ok(renderer.includes("Подробности источника и проверки"), "the collapsed provenance section must be clearly labelled");
  assert.ok(source.includes('<option value="OPERATOR_CONFIRMED">Подтверждён менеджером</option>'), "fact filters must use the same operator-facing status labels");
  assert.ok(source.includes('<option value="CONFLICTED">Есть противоречие</option>'), "fact filters must explain conflicting records in Russian");
  assert.ok(!renderer.includes("· authority:"), "raw authority metadata must not dominate the default manager view");
});

test("audience and buyer profile are optional enrichment, not a required step in the primary generation flow", () => {
  const generationStart = source.indexOf('id="passport-copy-generation"');
  const generationEnd = source.indexOf('id="passport-copy-results"', generationStart);
  const generation = source.slice(generationStart, generationEnd);
  const audience = generation.indexOf('id="passport-copy-audience"');
  const buyerBrief = generation.indexOf('id="passport-copy-buyer-brief"');
  assert.ok(buyerBrief >= 0 && audience > buyerBrief, "audience context must live inside the collapsed optional buyer context section");
  assert.ok(generation.includes("Система автоматически использует паспорт и загруженные исследования."), "the UI must explain that context is assembled automatically");
  assert.ok(generation.includes("профиль покупателя не обязателен"), "the manager must not be assigned buyer research as a required task");
  assert.ok(!generation.includes("Например: семья с одним ребёнком"), "the UI must not prompt unsupported demographic stereotypes");
});
test("owner-selected lead magnet attachment supports multiple material types without extra approval or SLA", () => {
  const panelStart = source.indexOf('id="passport-lead-magnet-panel"');
  const panelEnd = source.indexOf("</details>", panelStart);
  const panel = source.slice(panelStart, panelEnd);
  assert.ok(panel.includes('id="passport-lead-magnet-summary"'), "the owner supplies the concrete buyer benefit");
  assert.ok(panel.includes('id="passport-lead-magnet-kind"'), "the owner chooses the actual deliverable type");
  assert.ok(panel.includes('<option value="VIDEO">Видео</option>') && panel.includes('<option value="DOCUMENT">Документ / расчёт</option>'), "the owner can select a non-presentation offer");
  assert.ok(!panel.includes("passport-lead-magnet-owner"), "no separate delivery owner field is required");
  assert.ok(!panel.includes("passport-lead-magnet-valid-until"), "no validity date is required");
  assert.ok(!panel.includes("passport-lead-magnet-sla"), "no delivery SLA is required");
  assert.ok(!panel.includes("passport-lead-magnet-process"), "no internal process reference is required");
  const handlerStart = source.indexOf('document.getElementById("passport-lead-magnet-save").addEventListener');
  const handlerEnd = source.indexOf('document.getElementById("passport-candidate-results")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(!handler.includes("window.confirm"), "attaching an offer must not open a confirmation workflow");
  assert.ok(!handler.includes("confirmRights") && !handler.includes("confirmApproval"), "the owner attachment itself is the declaration");
  assert.ok(!handler.includes("passport-approve-version"), "no separate passport approval is required");
  const routeStart = source.indexOf("const passportLeadMagnetMatch =");
  const routeEnd = source.indexOf("const passportApprovalMatch =", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(!route.includes("raw.confirmRights") && !route.includes("raw.confirmApproval"), "the API must not require approval confirmations");
  assert.ok(!route.includes("raw.slaDuration") && !route.includes("raw.validUntil"), "the API must not require SLA or expiry fields");
  assert.ok(!route.includes('latest.status !== "DRAFT"'), "a separate draft/approval state must not gate attaching an offer");
});
test("Avito export has no approval state and exposes separate characteristics copy", () => {
  assert.ok(!source.includes("data-export-approved"), "export must not depend on an approval attribute");
  assert.ok(!source.includes("data-passport-source-current"), "historical passport freshness must not gate export");

  const statusStart = source.indexOf("function passportUpdateExportStatus");
  const statusEnd = source.indexOf("function passportInvalidateExportCardsForPassport", statusStart);
  const statusHandler = source.slice(statusStart, statusEnd);
  assert.ok(statusHandler.includes("button.disabled=false"), "copy controls stay enabled");
  assert.ok(!statusHandler.includes("button.disabled=true"), "missing history metadata must not disable copy");

  const variantStart = source.indexOf("function passportRenderCopyVariant");
  const variantEnd = source.indexOf("async function passportGenerateFromSelectedLot", variantStart);
  const variantRenderer = source.slice(variantStart, variantEnd);
  assert.ok(!variantRenderer.includes("variant.complianceStatus"), "the primary draft must not display a readiness verdict");
  assert.ok(!variantRenderer.includes('class="verdict'), "no BLOCKED badge is shown on the draft");
  assert.ok(variantRenderer.includes('data-copy-passport="all"'));
  assert.ok(variantRenderer.includes("Скопировать всё для Avito"));
  assert.ok(variantRenderer.includes("Найдено редакторских замечаний:"), "critic issues are summarized visibly beside the draft");
  assert.ok(variantRenderer.includes("Редакторские замечания и способы исправления"), "the issue panel explains the repair path");
  assert.ok(variantRenderer.includes("issues.length?"), "critic findings are expanded when present");

  const structuredStart = source.indexOf("const structuredCard=");
  const structuredEnd = source.indexOf("const primaryVariant=", structuredStart);
  const structuredRenderer = source.slice(structuredStart, structuredEnd);
  assert.ok(structuredRenderer.includes('data-copy-passport="structured"'));
  assert.ok(structuredRenderer.includes("Скопировать характеристики"));

  const acceptanceStart = source.indexOf("function passportRenderNewBuildAcceptance");
  const acceptanceEnd = source.indexOf("function passportRenderCopyVariant", acceptanceStart);
  const acceptanceRenderer = source.slice(acceptanceStart, acceptanceEnd);
  assert.ok(acceptanceRenderer.includes("Редакторская готовность: "));
  assert.ok(acceptanceRenderer.includes("hasGuidance?"), "non-passing editorial guidance is expanded automatically");
  assert.ok(!acceptanceRenderer.includes("Блокирующие пробелы"));
  assert.ok(acceptanceRenderer.includes("statusLabels[report.status]"), "editorial status is explicit and distinct from XML readiness");
});


test("switching or creating a passport clears stale generation results and construction stage", () => {
  const openStart = source.indexOf('document.getElementById("passport-open").addEventListener("click"');
  const openEnd = source.indexOf("passportCreateButton.addEventListener", openStart);
  const openHandler = source.slice(openStart, openEnd);
  const createStart = source.indexOf("passportCreateButton.addEventListener");
  const createEnd = source.indexOf("passportUploadButton.addEventListener", createStart);
  const createHandler = source.slice(createStart, createEnd);
  for (const [label, handler] of [["open", openHandler], ["create", createHandler]] as const) {
    assert.ok(handler.includes('document.getElementById("passport-copy-stage").value=""'),
      label + " must require a fresh construction-stage selection for the new passport");
    assert.ok(handler.includes('document.getElementById("passport-copy-results").innerHTML=""'),
      label + " must not leave the previous property's generated listing visible");
    assert.ok(handler.includes('document.getElementById("passport-copy-status").textContent=""'),
      label + " must clear the previous generation status");
  }
});




test("changing lot or construction stage invalidates stale generation output and loading state", () => {
  const helperStart = source.indexOf("function passportInvalidateGeneratedDraftForSelectionChange");
  const helperEnd = source.indexOf("function passportRenderCopyLotOptions", helperStart);
  const helper = source.slice(helperStart, helperEnd);
  assert.ok(helper.includes("passportGenerationRequestSequence++"), "a pending response must become stale");
  assert.ok(helper.includes('results.innerHTML=""'), "a listing for the previous selection must be hidden");
  assert.ok(helper.includes("Предыдущий результат скрыт; создайте новый черновик"),
    "the operator must be told why the previous result disappeared");
  assert.ok(helper.includes('status.textContent=""'), "irrelevant old status messages must be cleared");
  assert.ok(helper.includes("passportUpdateGenerateAvailability()"), "generation availability must refresh immediately");

  for (const selector of ["passport-copy-lot", "passport-copy-stage"]) {
    const handlerStart = source.indexOf('document.getElementById("' + selector + '").addEventListener("change"');
    const handlerEnd = source.indexOf(";", handlerStart) + 1;
    const handler = source.slice(handlerStart, handlerEnd);
    assert.ok(handler.includes("passportInvalidateGeneratedDraftForSelectionChange"),
      selector + " changes must invalidate the previous generation result");
  }
});

test("lot selector identifies each apartment by its parent building", () => {
  const rendererStart = source.indexOf("function passportRenderCopyLotOptions(");
  const rendererEnd = source.indexOf("function passportRenderNewBuildAcceptance", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("const buildingsById=new Map("), "the selector resolves the parent building for each lot");
  assert.ok(renderer.includes("buildingsById.get(lot.buildingId)"), "each lot label uses its exact parent building");
  assert.ok(renderer.includes('building.name+" — "+(lot.unitReference||lot.id)'), "identical unit references in different buildings remain distinguishable");
  assert.ok(renderer.includes("return '<option value=\"'+esc(lot.id)+'\">'+esc(label)+'</option>';"), "the rendered option uses the exact lot ID as its value and escapes the visible label");
});


test("marketing profile preview refreshes from the current immutable passport version", () => {
  const refreshStart = source.indexOf("async function passportRefreshVersions()");
  const refreshEnd = source.indexOf("async function passportRefreshSavedList()", refreshStart);
  const refresh = source.slice(refreshStart, refreshEnd);
  assert.ok(refresh.includes("await passportRefreshMarketingProfile()"),
    "every successful passport version refresh must rebuild the visible marketing profile");
  const profileStart = source.indexOf("async function passportRefreshMarketingProfile()");
  const profileEnd = source.indexOf('document.getElementById("passport-marketing-profile-refresh").addEventListener', profileStart);
  const profile = source.slice(profileStart, profileEnd);
  assert.ok(profile.includes('content.innerHTML=""'),
    "a previous passport profile must not remain visible while another version is loading");
  assert.ok(profile.includes("passportWorkspaceState?.version!==state.version"),
    "a stale profile response must not overwrite the currently opened passport version");
  const routeStart = source.indexOf("const passportMarketingProfileMatch =");
  const routeEnd = source.indexOf("const passportLatestMatch =", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("getLatestVersion(passportMarketingProfileMatch[1]!)"),
    "the profile must be derived from the latest immutable passport snapshot");
  assert.ok(route.includes("passportVersion: latest.version"),
    "the profile must carry the exact snapshot version it was derived from");
});
