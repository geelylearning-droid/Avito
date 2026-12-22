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

test("batch generation reuses the passport-backed single-lot copywriter and pins the passport version", () => {
  assert.ok(source.includes("generateNewBuildBatch({"));
  assert.ok(source.includes("generateNewBuildVariantsFromLatestPassport(pinnedPassportStore, model"));
  assert.ok(source.includes("getLatestVersion: async (passportId: string) => passportId === run.passportId ? latestPassport : undefined"));
  assert.ok(source.includes("claimLot: ({ lotId }) => batchStore.claimLot(batchId, lotId)"));
  assert.ok(source.includes("concurrency: 4"));
});

test("batch content persistence is idempotent and checkpoints are written only after content save", () => {
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("const server = createServer", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.ok(worker.indexOf("await contentStore.saveDraft") < worker.indexOf("await contentStore.listBatchLotContentVersionIds"));
  assert.ok(worker.includes("batchLotIdempotencyKey"));
  assert.ok(source.includes("persistLot: ({ lotId, idempotencyKey, status, result }) => batchStore.persistLotResult"));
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

test("batch review renders saved copywriter variants with source claims and original apartment context", () => {
  assert.ok(source.includes("passportRenderCopyVariant(mapVariant(variant),true,context)"));
  assert.ok(source.includes("usedFacts:variant.claims||[]"));
  assert.ok(source.includes("constructionStage:data.constructionStage"));
  assert.ok(source.includes("batchVariantRank"));
});


test("batch lots stay BLOCKED unless every saved variant passes mandatory copy acceptance", () => {
  const workerStart = source.indexOf("async function executeNewBuildBatch");
  const workerEnd = source.indexOf("function startNewBuildBatchWorker", workerStart);
  const worker = source.slice(workerStart, workerEnd);
  assert.match(worker, /isBlocked:\s*\(value\)\s*=>\s*value\.result\.status\s*===\s*"BLOCKED"/);
  assert.match(worker, /value\.result\.variants\.length\s*===\s*0/);
  assert.match(worker, /value\.result\.variants\.some\(\(variant\)\s*=>\s*variant\.newBuildAcceptance\?\.status\s*!==\s*"READY"\)/);
  assert.ok(worker.includes("newBuildAcceptance?.hardBlockers"), "persisted blocked diagnostics must include acceptance blockers");
  assert.ok(worker.includes("new_build_acceptance_missing"), "missing acceptance reports must fail closed");
  assert.ok(worker.includes("contentVersionIds: result.contentVersionIds"), "blocked drafts remain persisted and editable for diagnosis");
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
