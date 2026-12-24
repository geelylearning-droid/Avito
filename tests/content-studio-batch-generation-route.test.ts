import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("Content Studio exposes an authenticated 1–500 lot batch generation route", () => {
  assert.ok(source.includes('requestUrl.pathname === "/api/property-passport/batch-draft"'));
  assert.ok(source.includes("raw.selectedLotIds.length > 500"));
  assert.ok(source.includes('requestUrl.pathname.match(/^\\/api\\/property-passport\\/batch-draft\\/'));
  assert.ok(source.includes("newBuildBatchStore.createOrResumeRun"));
  assert.ok(source.includes("newBuildBatchStore.loadCheckpoints"));
});

test("batch generation requires an approved passport both at request time and on worker recovery", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && requestUrl.pathname === "/api/property-passport/batch-draft")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/draft")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes('latestPassport.status !== "APPROVED"'));
  assert.ok(route.includes('status: "PASSPORT_NOT_APPROVED"'));
  assert.ok(route.includes("Генерация из DRAFT запрещена."));
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("function startNewBuildBatchWorker", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.ok(worker.includes('pinnedPassport.status !== "APPROVED"'));
  assert.ok(worker.includes("Массовая генерация разрешена только из утверждённой версии паспорта."));
});

test("batch generation reuses the passport-backed single-lot copywriter and pins the passport version", () => {
  assert.ok(source.includes("generateNewBuildBatch({"));
  assert.ok(source.includes("generateNewBuildVariantsFromLatestPassport(pinnedPassportStore, model"));
  assert.ok(source.includes("const pinnedPassport = await passportStore.getVersion(run.passportId, run.passportVersion)"));
  assert.ok(source.includes("getLatestVersion: async (passportId: string) => passportId === run.passportId ? pinnedPassport : undefined"));
  assert.ok(source.includes("Resume must load that exact historical version"));
  assert.ok(source.includes("claimLot: ({ lotId }) => batchStore.claimLot(batchId, lotId)"));
  assert.ok(source.includes("concurrency: 4"));
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("function startNewBuildBatchWorker", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.ok(worker.includes("...(brokerPersona ? { brokerPersona } : {})"), "batch passes the captured broker profile into every lot");
  assert.ok(worker.includes("leadMagnetAttestations: [...(result.input?.leadMagnetAssets ?? [])]"), "batch persists the exact selected lead-magnet evidence per lot");
  assert.ok(worker.includes("newBuildAcceptance"), "batch persists the same editorial diagnostic as single-lot generation");
});

test("batch content persistence is idempotent and checkpoints are written only after content save", () => {
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("const server = createServer", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.ok(worker.includes("result.contentVersionIds = await contentStore.saveBatchDraftWithLease"));
  assert.ok(worker.includes("batchLotIdempotencyKey"));
  assert.ok(worker.includes("batchId,\n            lotId,\n            idempotencyKey,\n            leaseToken,"));
  assert.ok(source.includes("persistLot: async ({ lotId, idempotencyKey, leaseToken, status, result }) =>"));
  assert.ok(!worker.includes("await contentStore.saveDraft"), "batch content and checkpoint must use the fenced transaction");
  assert.ok(!worker.includes("await contentStore.listBatchLotContentVersionIds"), "IDs are returned by the atomic save operation");
  assert.ok(worker.includes("await batchStore.finalizeRun(batchId)"));
});

test("batch input is persisted and interrupted jobs are recovered without the browser", () => {
  assert.ok(source.includes("const generationContext = {"));
  assert.ok(source.includes("generationContext = run.generationContext"));
  assert.ok(source.includes("buyerBrief: buyerBrief ?? null"));
  assert.ok(source.includes("generationContext.buyerBrief"));
  assert.ok(source.includes("executeNewBuildBatch(batchId: string)"));
  assert.ok(source.includes("listRecoverableRuns(200)"));
  assert.ok(source.includes("const recoveryTimer = setInterval(recover, 60_000)"));
});

test("the operator can launch all passport lots and see persisted per-lot progress", () => {
  assert.ok(source.includes('id="passport-copy-generate-batch"'));
  assert.ok(source.includes('addEventListener("click",passportGenerateBatch)'));
  assert.ok(source.includes('fetch("/api/property-passport/batch-draft"'));
  assert.ok(source.includes('fetch("/api/property-passport/batch-draft/"+encodeURIComponent(batchId)'));
  assert.ok(source.includes("Сгенерировать объявления для всех квартир"));
});


test("batch status polling stays compact and listing content is loaded through a paginated results endpoint", () => {
  assert.ok(source.includes('const batchResultsMatch = requestUrl.pathname.match'));
  assert.ok(source.includes('requestedLimit > 20'));
  assert.ok(source.includes('contentStore.listBatchLotContentVersions(allContentVersionIds)'));
  assert.ok(source.includes("reviewNewBuildBatchTextSimilarity("));
  assert.ok(source.includes("seriesTextReview"));
  assert.ok(source.includes("similarityWarnings"));
  assert.ok(source.includes('data.totalCount'));
  assert.ok(source.includes('passportLoadBatchResults(terminal.batchId,0)'));
  assert.ok(source.includes('data-batch-page'));
  const statusStart = source.indexOf('if (req.method === "GET" && batchStatusMatch)');
  const statusEnd = source.indexOf('if (req.method === "POST" && requestUrl.pathname === "/api/property-passport/batch-draft")', statusStart);
  const statusRoute = source.slice(statusStart, statusEnd);
  assert.ok(!statusRoute.includes("listBatchLotContentVersions"), "status polling must not repeatedly download all generated copy");
});

test("editing a batch result carries its durable batch reference into the atomic version update", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-edit")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/export-docx")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes('typeof metadata.batchLotIdempotencyKey === "string"'));
  assert.ok(route.includes("contentStore.updateVersion(original.id, raw.title.trim(), raw.description.trim(), batchLotIdempotencyKey)"));
});

test("edited batch versions can be re-reviewed against their pinned approved passport and persist the result", () => {
  const routeStart=source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/review-version")');
  const routeEnd=source.indexOf('if (req.method === "POST" && req.url === "/api/draft")',routeStart);
  const route=source.slice(routeStart,routeEnd);
  assert.ok(routeStart>=0);
  assert.ok(route.includes("contentStore.listVersions(raw.selectedLotId)"));
  assert.ok(route.includes("new PostgresPropertyPassportStore(pool).getVersion(raw.passportId,Number(raw.passportVersion))"));
  assert.ok(route.includes('passportVersion.status !== "APPROVED"'));
  assert.ok(route.includes("preparePassportNewBuildCopywriterInput"));
  assert.ok(route.includes("reviewEditedNewBuildContent(saved,prepared.input"));
  assert.ok(route.includes("contentStore.recordAutomatedReview"));
  assert.ok(route.includes("newBuildAcceptance:reviewed.newBuildAcceptance"));
  assert.ok(route.includes("reviewed.complianceStatus === \"PASSED\" && reviewed.newBuildAcceptance?.status === \"READY\""));
  assert.ok(!route.includes("generateNewBuildVariantsFromLatestPassport"),"reviewing edited copy must not regenerate it");
  assert.ok(source.includes('data-passport-edit-review>Проверить сохранённую версию'));
  assert.ok(source.includes('fetch("/api/property-passport/review-version"'));
});

test("batch review renders saved copywriter variants with source claims and original apartment context", () => {
  assert.ok(source.includes("passportRenderCopyVariant(mapVariant(variant),true,context)"));
  assert.ok(source.includes("usedFacts:variant.claims||[]"));
  assert.ok(source.includes("constructionStage:data.constructionStage"));
  assert.ok(source.includes("batchVariantRank"));
});


test("batch keeps editorial acceptance advisory and only blocks explicit generation failures", () => {
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("function startNewBuildBatchWorker", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.match(worker, /isBlocked:\s*\(value\)\s*=>\s*value\.result\.status\s*===\s*"BLOCKED"/);
  const blockedPredicate = worker.match(/isBlocked:\\s*\\(value\\)\\s*=>\\s*([^,\\n]+)/)?.[1] ?? "";
  assert.ok(!blockedPredicate.includes("newBuildAcceptance"), "advisory editorial acceptance must not become a generation permission gate");
  assert.ok(worker.includes("contentVersionIds = await contentStore.saveBatchDraftWithLease"), "generated content versions are persisted with a fenced checkpoint");
});


test("passport lead-magnet attachment persists the owner's primary choice for its exact scope", () => {
  const routeStart = source.indexOf("const passportLeadMagnetMatch");
  const routeEnd = source.indexOf("const passportApprovalMatch", routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("primary: true"), "the presentation explicitly attached by the owner becomes the selected offer");
  assert.ok(route.includes("primary: false"), "a previous primary for the same scope is deselected");
  assert.ok(route.includes("existing.subjectScope === media.subjectScope"));
  assert.ok(route.includes("existing.subjectId === media.subjectId"));
});


test("batch generation refuses new runs and pauses recovery when no model credential is configured", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && requestUrl.pathname === "/api/property-passport/batch-draft")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/property-passport/draft")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.match(route, /if \(!apiKey && !fixtureMode\)/);
  assert.match(route, /На сервере не задан OPENAI_API_KEY/);
  const startupStart = source.indexOf('const batchGenerationAvailable =');
  const startupEnd = source.indexOf('if (authConfigured)', startupStart);
  const startup = source.slice(startupStart, startupEnd);
  assert.match(startup, /newBuildBatchStore && batchGenerationAvailable/);
  assert.match(startup, /recovery paused until OPENAI_API_KEY is configured/);
});

test("batch CSV export includes every persisted generated draft regardless of editorial acceptance", () => {
  assert.ok(source.includes("const batchExportMatch = requestUrl.pathname.match"));
  assert.ok(source.includes("/export\\.csv"));
  assert.ok(source.includes("buildNewBuildBatchCsvExportFromPersisted"));
  assert.ok(source.includes("contentVersions: versions"));
  assert.ok(source.includes("getVersion(run.passportId, run.passportVersion)"));
  assert.ok(source.includes('"Content-Type": "text/csv; charset=utf-8"'));
  assert.ok(source.includes("X-Content-Studio-Exported-Count"));
  assert.ok(source.includes("data-batch-export"));
  assert.ok(source.includes("Скачать CSV черновиков"));
  const exportStart = source.indexOf("const batchExportMatch");
  const exportEnd = source.indexOf("const batchResultsMatch", exportStart);
  const exportRoute = source.slice(exportStart, exportEnd);
  assert.ok(!exportRoute.includes('newBuildAcceptance?.status === "READY"'), "editorial acceptance must not block export");
});


test("batch XML preview uses the exact approved passport version and never publishes", () => {
  const routeStart = source.indexOf('if (req.method === "POST" && req.url === "/api/avito/autoload/preview/batch")');
  const routeEnd = source.indexOf('if (req.method === "POST" && req.url === "/api/avito/autoload/preview/passport")', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(routeStart >= 0);
  assert.ok(route.includes("getVersion(run.passportId, run.passportVersion)"));
  assert.ok(route.includes('passportVersion.status !== "APPROVED"'));
  assert.ok(route.includes("loadCheckpoints(batchId)"));
  assert.ok(route.includes("listBatchLotContentVersions(contentVersionIds)"));
  assert.ok(route.includes("buildAvitoNewBuildBatchXmlFeed"));
  assert.ok(route.includes("published: false"));
  assert.ok(route.includes("readOnly: true"));
  assert.ok(!route.includes("upload"));
});


test("batch results provide a read-only XML category picker and download only a complete validated feed", () => {
  assert.ok(source.includes('data-batch-xml-tools'));
  assert.ok(source.includes('data-batch-xml-load-category'));
  assert.ok(source.includes('data-batch-xml-preview'));
  assert.ok(source.includes('fetch("/api/avito/autoload/category-tree"'));
  assert.ok(source.includes('fetch("/api/avito/autoload/preview/batch"'));
  assert.ok(source.includes('if(!data.complete||typeof data.xml!=="string")'));
  assert.ok(source.includes('link.download="avito-batch-"+batchId+".xml"'));
  assert.ok(source.includes("Только предпросмотр: не опубликовано."));
  assert.ok(source.includes("официальный валидатор Авито не запускался"));
  assert.ok(source.includes("не подтверждает принятие фида площадкой"));

  const categoryLoadStart = source.indexOf("async function passportLoadBatchXmlCategories(container)");
  const previewStart = source.indexOf("async function passportPreviewBatchXml(button)", categoryLoadStart);
  const categoryLoad = source.slice(categoryLoadStart, previewStart);
  const previewEnd = source.indexOf("const passportCopyResults", previewStart);
  const preview = source.slice(previewStart, previewEnd);
  assert.ok(categoryLoad.includes("previewButton.disabled=true;"), "preview remains disabled until a leaf category is selected");
  assert.ok(categoryLoad.includes("host.replaceChildren();"), "a category reload clears stale selectors");
  assert.ok(source.includes("const passportBatchXmlCategoryPaths=new Map();"), "category selections are scoped and retained by batch ID across result rerenders");
  assert.ok(categoryLoad.includes("passportBatchXmlCategoryPaths.get(batchId)||[]"), "category reload restores the saved path");
  assert.ok(categoryLoad.includes("select.dispatchEvent(new Event(\"change\"))"), "saved category levels are replayed into the cascading selector");
  assert.ok(categoryLoad.includes("let restoringSavedPath=true;"), "saved levels are replayed only during initial restoration, not after a new manual selection");
  assert.ok(source.includes("if(xmlTools&&passportBatchXmlCategoryPaths.has(batchId))void passportLoadBatchXmlCategories(xmlTools);"), "the category selector is restored automatically after a batch results rerender");
  assert.ok(categoryLoad.includes("passportBatchXmlCategoryPaths.set(batchId,[...selectedPath])"), "each category selection updates the batch-scoped path");
  assert.ok(categoryLoad.includes("catch(error){"), "category-fetch errors are shown without terminating the page workflow");
  assert.ok(categoryLoad.includes("status.textContent=error instanceof Error?error.message"), "category-fetch failures are visible to the operator");
  assert.ok(source.includes("await passportLoadBatchXmlCategories(container);return;"), "the delegated category button can invoke the loader again after a failure");
  assert.ok(preview.includes("if(!data.complete||typeof data.xml!==\"string\")"), "incomplete previews never reach the download path");
  assert.ok(preview.includes("details.textContent=issues.slice(0,12)"), "per-lot validation errors and warnings remain visible");
  assert.match(preview, /finally\s*\{\s*button\.disabled=false;/, "preview can be retried after a network or validation error");
  assert.ok(preview.includes("link.click();"), "a file is downloaded only on the complete-preview branch");
  assert.ok(!categoryLoad.includes("innerHTML")&&!preview.includes("innerHTML"), "untrusted category names and validation messages are rendered as text");
});

test("batch copy UI distinguishes editorial readiness from strict XML export readiness", () => {
  const rendererStart = source.indexOf("function passportRenderNewBuildAcceptance(report,angleReport)");
  const rendererEnd = source.indexOf("function passportRenderCopyVariant", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes('Редакторская готовность: '));
  assert.ok(renderer.includes('statusLabels[report.status]'));
  assert.ok(renderer.includes('READY:"готово"'));
  assert.ok(renderer.includes('NOT_READY:"требует доработки"'));
  assert.ok(renderer.includes('NEEDS_DATA:"нужны данные"'));
  assert.ok(renderer.includes("не заменяет строгую проверку фактов, категории и XML"));
  assert.ok(!renderer.includes("не ограничивают сохранение или экспорт"));
});
