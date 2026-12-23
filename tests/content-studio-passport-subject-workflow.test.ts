import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport creation validates required fields before making a network request", () => {
  const start = source.indexOf('passportCreateButton.addEventListener("click"');
  const end = source.indexOf("function passportRenderDeveloperPageMappings", start);
  const handler = source.slice(start, end);
  assert.ok(handler.indexOf("if(!complexName.value.trim())") < handler.indexOf("fetch(\"/api/property-passport\""), "blank complex name is rejected before the request");
  assert.ok(handler.indexOf("if(!city.value.trim())") < handler.indexOf("fetch(\"/api/property-passport\""), "blank city is rejected before the request");
  assert.ok(handler.indexOf("if(!sourceTitle.value.trim())") < handler.indexOf("fetch(\"/api/property-passport\""), "blank source title is rejected before the request");
  assert.ok(handler.includes("complexName.focus()") && handler.includes("city.focus()") && handler.includes("sourceTitle.focus()"), "the missing field receives focus");
});

test("passport workspace exposes an explicit multi-building and multi-lot addition flow", () => {
  assert.ok(source.includes('id="passport-subject-addition"'));
  assert.ok(source.includes('id="passport-subject-building"'));
  assert.ok(source.includes('id="passport-subject-new-building"'));
  assert.ok(source.includes('id="passport-subject-lot-reference"'));
  assert.ok(source.includes("passportRenderSubjectOptions();"));
  const createStart = source.indexOf('passportCreateButton.addEventListener("click"');
  const createEnd = source.indexOf("function passportRenderDeveloperPageMappings", createStart);
  assert.ok(source.slice(createStart, createEnd).includes("passportRenderSubjectOptions()"), "new passports must initialize the building selector");
  assert.ok(source.includes("passportRenderCopyLotOptions();"));
});

test("subject addition is version-bound and persists an immutable successor passport version", () => {
  const start = source.indexOf('const passportSubjectsMatch = req.method === "POST"');
  const end = source.indexOf('const passportLeadMagnetMatch', start);
  const route = source.slice(start, end);
  assert.ok(start >= 0 && end > start, "subject endpoint must exist before other passport mutations");
  assert.ok(route.includes("subjects$"));
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"));
  assert.ok(route.includes('latest.status !== "DRAFT"'));
  assert.ok(route.includes("addPassportSubject("));
  assert.ok(route.includes("version: latest.version + 1"));
  assert.ok(route.includes("store.saveVersion({ version, rawArtifacts: [] })"));
  assert.ok(route.includes("sendJson(res, 409"), "stale or concurrent writes must fail closed");
});

test("subject addition refreshes the selected lot, applicability and readiness from the returned passport snapshot", () => {
  const start = source.indexOf('document.getElementById("passport-subject-add").addEventListener');
  const end = source.indexOf("function passportRenderCopyLotOptions()", start);
  const handler = source.slice(start, end);
  assert.ok(handler.includes("expectedVersion"));
  assert.ok(handler.includes("passportWorkspaceState?.version!==expectedVersion"));
  assert.ok(handler.includes("passportWorkspaceState.passport=data.passport"));
  assert.ok(handler.includes("passportRenderApplicability()"));
  assert.ok(handler.includes("passportRenderCopyLotOptions()"));
  assert.ok(handler.includes("if(passportArtifactId)await passportLoadStoredDocxExtraction(passportArtifactId)"), "existing DOCX mapping choices must refresh after adding a new building or apartment");
  assert.ok(handler.includes("if(data.lotId)"), "the newly added apartment should become the selected lot");
  assert.ok(handler.includes("await passportRefreshVersions()"));
  assert.ok(handler.includes("await passportRefreshFactRegistry()"));
});

test("DOCX intake explains automatic exact suggestions and limits manual mapping to ambiguous rows", () => {
  assert.ok(source.includes("Система автоматически предлагает поля для однозначных подписей"), "the intake explains the automatic mapping already performed");
  assert.ok(source.includes("Однозначные пары «подпись — значение» уже сопоставлены"), "the mapping instructions do not ask users to repeat automatic work");
  assert.ok(source.includes("matchingSubjects.length===1"), "a suggestion is preselected only when exactly one subject exists at that scope");
  assert.ok(source.includes("suggestionCounts.get(suggestion.scope+\"|\"+suggestion.fieldKey)===1"), "duplicate values for the same field stay unmapped rather than being auto-selected");
  assert.ok(source.includes("Выберите точный корпус или квартиру — система не угадывает объект."), "ambiguous multi-subject mapping remains explicit rather than guessed");
  assert.ok(source.includes("Однозначные поля предложены автоматически; проверьте их и вручную сопоставьте только оставшиеся фрагменты."), "the upload result describes the actual next action");
  assert.ok(source.includes('document.getElementById("passport-docx-target-subject").addEventListener("change"'), "choosing an exact subject automatically applies matching suggestions");
  assert.ok(!source.includes("passport-docx-apply-suggestions"), "the operator should not need a second click to apply suggestions");
  const handlerStart = source.indexOf('document.getElementById("passport-docx-target-subject").addEventListener("change"');
  const handlerEnd = source.indexOf("function passportRenderSubjectOptions", handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes("passportApplyDocxTarget(scope,subjectId)"), "changing the exact target applies only that target's suggestions");
  const applyStart = source.indexOf("function passportApplyDocxTarget(scope,subjectId)");
  const applyEnd = source.indexOf("function passportRenderDocxTargetOptions", applyStart);
  const apply = source.slice(applyStart, applyEnd);
  assert.ok(apply.includes('scope==="COMPLEX"'), "complex-level exact fields use the single known complex subject automatically");
  assert.ok(apply.includes("buildDocxPassportComplexAutoMappings(passportDocumentBlocks,subjectId)"), "only unique exact complex labels are auto-mapped");
  assert.ok(apply.includes("buildDocxPassportSuggestedMappings(passportDocumentBlocks,{scope,subjectId})"), "building and lot mappings still require an explicit exact target");
  assert.ok(source.includes('passportApplyDocxTarget("COMPLEX",complexId)'), "complex-level suggestions are prefilled when document extraction loads");
  assert.ok(apply.includes("Проверьте значения и сохраните кандидатов"), "automatic mapping still leaves fact review to the operator");
});

test("passport DOCX intake supports sequential multi-file upload with per-version concurrency and partial progress", () => {
  assert.ok(source.includes('type="file" multiple accept=".docx,.rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf,text/rtf"'), "the owner can select several source documents at once");
  assert.ok(source.includes("не более 10 документов"), "the batch has a clear upper bound");
  assert.ok(source.includes("const files=Array.from(fileInput.files||[])"), "all selected files are processed, not only the first");
  assert.ok(source.includes("for(const file of files)"), "documents are uploaded sequentially");
  assert.ok(source.includes("const expectedVersion=uploaded?nextExpectedVersion:passportWorkspaceState.version"), "each upload uses the latest passport version");
  assert.ok(source.includes("passportWorkspaceState?.version!==fileExpectedVersion"), "concurrent passport changes are detected between files using each sequential version");
  assert.ok(source.includes('Сохранено документов: "+serverCommitted+" из "+files.length+".'), "partial batches report completed uploads when a later file fails");
  assert.ok(source.includes("fileInput.value=\"\""), "the file picker resets after a completed batch");
  const uploadStart = source.indexOf("passportUploadButton.addEventListener(\"click\"");
  const uploadEnd = source.indexOf("passportMapButton.addEventListener(\"click\"", uploadStart);
  const uploadHandler = source.slice(uploadStart, uploadEnd);
  const catchStart = uploadHandler.indexOf("}catch(error){");
  const catchEnd = uploadHandler.indexOf("}finally{", catchStart);
  const failurePath = uploadHandler.slice(catchStart, catchEnd);
  assert.ok(failurePath.includes("if(serverCommitted)fileInput.value=\"\""), "a partially completed batch clears the original selection to prevent duplicate uploads on retry");
  assert.ok(failurePath.includes("выберите только оставшиеся документы"), "the operator is told to retry only files that were not uploaded");
  assert.ok(uploadHandler.includes("let uploaded=0,serverCommitted=0,lastData=null"), "the client tracks server-confirmed uploads separately from UI progress");
  assert.ok(uploadHandler.includes("serverCommitted++"), "a successful HTTP response is recorded before later local concurrency checks");
  assert.ok(failurePath.includes('fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId),{cache:"no-store"})'), "after a committed upload and a local version race, the latest server snapshot is reloaded");
  assert.ok(failurePath.includes("passportWorkspaceState.version=latestData.version.version"), "the workspace version is reconciled after a concurrent update");
});


test("passport generation auto-selects the only exact lot but never guesses among multiple lots", () => {
  const start = source.indexOf("function passportRenderCopyLotOptions(resetSelection=false)");
  const end = source.indexOf("\nfunction ", start + 10);
  const renderer = source.slice(start, end);
  assert.ok(renderer.includes("else if(lots.length===1)select.value=lots[0].id"),
    "a passport with exactly one apartment should not require a redundant manual selection");
  assert.ok(renderer.includes("else select.value=\"\""),
    "multiple apartments must remain unselected until the owner chooses the exact lot");
  assert.ok(source.includes('<option value="" selected>Выберите стадию</option>'),
    "construction stage remains an explicit per-generation choice, including UNKNOWN");
});


test("DOCX mapping UI preserves a recognized unit when saving the selected value", () => {
  assert.ok(source.includes("data-unit="), "mapping controls retain the parsed unit");
  assert.ok(source.includes('...(select.dataset.unit&&select.dataset.unitFieldKey===fieldKey?{unit:select.dataset.unit}:{})'), "the unit is sent with the explicit fact mapping");
});


test("passport document mapping keeps source-status cells visible but non-mappable", () => {
  assert.ok(source.includes("item.isStatusCell"), "source-status cells are context only");
  assert.ok(source.includes("Статус источника: "), "the status is shown with the suggested value");
});
