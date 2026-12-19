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
  assert.ok(route.includes("publicationReady: false"), "draft generation must never grant publication readiness");
  assert.ok(route.includes('variant.newBuildAcceptance?.status === "READY"'), "automated readiness requires New Build Acceptance READY");
  assert.ok(route.includes('(variant.newBuildAcceptance.hardBlockers?.length ?? 0) === 0'), "automated readiness requires zero hard blockers");
  assert.ok(source.includes("автопроверки пройдены: "), "the manager-facing status must use the accurate automated-check label");
  assert.ok(source.includes("решение менеджера: не принято"), "the UI must distinguish the missing human decision");
});

test("passport readiness preflight has one unambiguous module import", () => {
  const importLine = 'import { generateNewBuildVariantsFromLatestPassport, preparePassportNewBuildCopywriterInput } from "../src/application/content/passport-newbuild-copywriter.js";';
  assert.equal(source.split(importLine).length - 1, 1, "the shared preflight helper must be imported exactly once");
  assert.ok(!source.includes('import { preparePassportNewBuildCopywriterInput }'), "do not add a duplicate named import");
});

test("passport readiness endpoint reuses the exact generation preflight without calling the model", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf("const passportReadinessMatch");
  const end = source.indexOf("const passportArtifactMatch", route);
  const body = source.slice(route, end);
  assert.ok(route > authGate, "readiness must remain behind the existing auth gate");
  assert.ok(body.includes('req.method === "GET"'), "readiness must be read-only");
  assert.ok(body.includes("getLatestVersion"), "readiness must use the latest persisted passport version");
  assert.ok(body.includes("preparePassportNewBuildCopywriterInput"), "readiness must reuse the generation preflight");
  assert.ok(body.includes("selectedLotId"), "readiness must target one selected lot");
  assert.ok(body.includes("constructionStage"), "readiness must use the selected construction stage");
  assert.ok(body.includes("verifiedFactsCount"), "response must show how many trusted facts reach the copywriter");
  assert.ok(!body.includes("OpenAICopywriterModel"), "preflight must not initialize or call the model");
});

test("passport readiness fails closed while checking, on errors, and for stale responses", () => {
  assert.ok(source.includes("let passportCopyReadinessBlocked=true,passportCopyReadinessRequest=0"), "readiness must start blocked");
  assert.ok(source.includes("const requestId=++passportCopyReadinessRequest"), "each refresh must get a request sequence");
  assert.ok(source.includes("if(requestId!==passportCopyReadinessRequest)return"), "stale responses must not overwrite the latest lot/stage state");
  assert.ok(source.includes("const blocked=data.status!==\"READY_TO_GENERATE\""), "only an explicit READY_TO_GENERATE result may enable generation");
  assert.ok(source.includes("passportCopyReadinessBlocked=true;\n  button.disabled=true;"), "a failed readiness request must keep generation disabled");
  assert.ok(source.includes("||passportCopyReadinessBlocked;"), "generation completion must preserve the readiness gate");
  assert.ok(source.includes("if(passportCopyReadinessBlocked){status.textContent="), "generation handler must enforce the same client-side gate");
});

test("editing a generated variant refreshes its saved acceptance report instead of leaving stale checks visible", () => {
  assert.ok(source.includes("<details data-new-build-acceptance"), "acceptance details must have a replaceable UI boundary");
  assert.ok(source.includes('acceptance.outerHTML=passportRenderNewBuildAcceptance(data.newBuildAcceptance,data.critique?.angleConformance)'), "successful re-review must replace the old acceptance report");
  assert.ok(source.includes("Результат повторной проверки · "), "the manager must see the latest critic result");
  assert.ok(source.includes("Требуется отдельное решение менеджера."), "automatic acceptance must remain distinct from operator approval");
  assert.ok(source.includes("Исходная версия сохранена в истории."), "the edit flow must explain that the previous version remains preserved");
});

test("opening or creating a passport refreshes the selected lot and readiness context", () => {
  const openStart = source.indexOf('document.getElementById("passport-open").addEventListener("click"');
  const openEnd = source.indexOf("passportCreateButton.addEventListener", openStart);
  const openHandler = source.slice(openStart, openEnd);
  assert.ok(openHandler.indexOf("passportRenderCopyLotOptions()") > openHandler.indexOf("passportRenderApplicability()"), "opening an existing passport must replace the lot selector and invalidate prior readiness");

  const createStart = source.indexOf("passportCreateButton.addEventListener");
  const createEnd = source.indexOf("passportUploadButton.addEventListener", createStart);
  const createHandler = source.slice(createStart, createEnd);
  assert.ok(createHandler.includes("passportRenderCopyLotOptions()"), "creating a passport must not leave the previous passport's lot selected");
  assert.ok(createHandler.indexOf("passportRenderCopyLotOptions()") < createHandler.indexOf("passportRefreshVersions()"), "new passport lot/readiness context must refresh immediately after workspace replacement");
});

test("passport workflow presents facts and applicability before generation and exposes result navigation", () => {
  const factRegistry = source.indexOf('id="passport-fact-registry"');
  const applicability = source.indexOf('id="passport-applicability-tools"');
  const generation = source.indexOf('id="passport-copy-generation"');
  const results = source.indexOf('id="passport-copy-results"');
  assert.ok(factRegistry >= 0 && applicability > factRegistry, "fact review must precede optional applicability settings");
  assert.ok(applicability > factRegistry && generation > applicability, "applicability must be available before copy generation");
  assert.ok(source.includes('href="#passport-copy-results">4. Проверка и экспорт</a>'), "the primary workflow navigation must lead to the generated result and export area");
  assert.ok(source.includes('href="#passport-version-history">5. История версий и решение менеджера</a>'), "the primary workflow navigation must describe content-version history accurately");
  assert.ok(source.includes("Сбор с сайта застройщика, ручное добавление фактов и профиль покупателя — дополнительные инструменты"), "optional enrichment must not look like mandatory steps in the primary journey");
  assert.ok(source.includes('id="passport-version-history"'), "passport version history must have a stable navigation target");
  assert.ok(results > generation, "the review/export destination must be inside the generation result flow");
});

test("passport generation presents one primary draft as the manager task, not variant selection", () => {
  assert.ok(source.includes('id="passport-copy-generate" type="button" disabled>Создать основной черновик</button>'), "the primary action must describe the manager's actual task");
  assert.ok(source.includes("Сравнивать их или выбирать победителя не нужно."), "the manager must not be assigned variant comparison or winner selection");
  assert.ok(source.includes("const primaryVariant=variants.slice(0,1)"), "the first generated draft remains the single primary working draft");
  assert.ok(source.includes("Система выбрала этот черновик по результатам проверок"), "the UI must explain that the primary draft is selected by the system");
  assert.ok(source.includes("а не прогноз конверсии"), "editorial quality ranking must not be presented as proven conversion performance");
  assert.ok(source.includes("Дополнительные редакционные варианты — необязательно"), "additional variants remain available only on demand");
});

test("passport generation screen refreshes a manager-facing readiness summary on lot and stage changes", () => {
  assert.ok(source.includes('id="passport-copy-readiness"'), "generation form must expose the readiness panel");
  assert.ok(source.includes('getElementById("passport-copy-lot").addEventListener("change",()=>{passportGenerationRequestSequence++;passportRefreshCopyReadiness();})'), "changing lot must invalidate pending generation and refresh readiness");
  assert.ok(source.includes('getElementById("passport-copy-stage").addEventListener("change",()=>{passportGenerationRequestSequence++;passportRefreshCopyReadiness();})'), "changing construction stage must invalidate pending generation and refresh readiness");
  assert.ok(source.includes("ГЕНЕРАЦИЯ ЗАБЛОКИРОВАНА"), "blocking issues must be shown before generation");
  assert.ok(source.includes("После генерации варианты отдельно проходят Copy Critic и New Build Acceptance"), "preflight must be distinct from final copy review");
});


test("generic draft generation never treats automated PASS as publication approval", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/draft")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/photo-assess")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("copyChecksPassed: variants.some"), "generic generation may report automated copy checks separately");
  assert.ok(route.includes('managerDecision: "NOT_REVIEWED"'), "generic generated drafts must remain unreviewed");
  assert.ok(route.includes("publicationReady: false"), "automated PASS must never authorize publication");
  assert.ok(!route.includes("publicationReady: variants.some"), "publication readiness must not be derived from an automated PASS");
});


test("generic generated cards visibly separate automated checks from manager approval", () => {
  const renderStart = source.indexOf('return \'<article class="result" data-version-id="\'+esc(v.id||"")');
  const renderEnd = source.indexOf("}).join(\"\");wireCriticFeedback(cards)", renderStart);
  const renderer = source.slice(renderStart, renderEnd);
  assert.ok(renderer.includes("Автопроверка текста:"), "generated cards must show the automated text-check status");
  assert.ok(renderer.includes("Решение менеджера:</strong> не принято"), "generated cards must show that no manager decision exists yet");
  assert.ok(renderer.includes("Публикация:</strong> не разрешена"), "generated cards must not imply publication permission");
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
  assert.ok(handler.includes('Правки сохранены отдельной версией со статусом REVIEW; исходная версия осталась в истории. Новая версия: "+data.versionId+". Решение менеджера не переносится на новую версию.'), "the saved successor version and non-inherited manager decision must be identified to the operator");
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
