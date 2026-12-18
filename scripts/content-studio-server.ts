import { buildProfitabilityRanking } from "../src/application/analytics/profitability-ranking.js";
import { parseBulkCsv, buildBulkImportPlan } from "../src/application/bulk-publication/csv-import.js";
import { parseBulkXlsx } from "../src/application/bulk-publication/xlsx-import.js";
import { PostgresBulkPublicationBatchStore } from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";
import { PostgresBulkPublicationMappingTemplateStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-template-store.js";
import { PostgresBulkPublicationMappingApplicationStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-application-store.js";
import { runBulkIntakePipelineOnce } from "../src/application/bulk-publication/intake-pipeline-worker.js";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import { createReviewedDraftBatchItemProcessor, runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import { NotionInventoryExportIdentityResolver } from "../src/application/bulk-publication/notion-inventory-export-identity-resolver.js";
import { fingerprintBulkHeaders, BULK_CANONICAL_FIELDS, type BulkFieldMappingRule, type BulkCanonicalField } from "../src/application/bulk-publication/field-mapping.js";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { assertLoopbackBindHost } from "../src/application/auth/deployment-security.js";
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";
import { TLSSocket } from "node:tls";
import { TextDecoder } from "node:util";
import {
  createOpaqueSessionToken,
  hashEmployeePassword,
  normalizeEmployeeLogin,
  sha256Hex,
  verifyEmployeePassword,
  verifyTokenAgainstHash,
} from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";
import { generateReviewedDraft } from "../src/application/content/reviewed-draft-service.js";
import { PASSPORT_PARSER_VERSION, extractPassportText, extractPassportSuggestions, extractPassportFieldCandidates } from "../src/application/content/passport-import.js";
import { PassportReviewError } from "../src/application/content/passport-review.js";
import { reviewAndImportPassportDocument } from "../src/application/content/passport-knowledge-import.js";
import { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { LocalMediaStorage } from "../src/infrastructure/storage/local-media-storage.js";
import { PostgresListingContentAssignmentStore } from "../src/infrastructure/db/postgres-listing-content-assignment-store.js";
import { buildCompetitorSnapshot } from "../src/application/competitive-intelligence/competitor-url.js";
import { PostgresCompetitorObservationStore } from "../src/infrastructure/db/postgres-competitor-observation-store.js";
import { PostgresCompetitorMediaStore } from "../src/infrastructure/db/postgres-competitor-media-store.js";
import { OpenAICompetitorPhotoAnalyzer } from "../src/integrations/openai/openai-competitor-photo-analyzer.js";
import { analyzeCompetitorCohorts, type CompetitorObservation } from "../src/application/competitive-intelligence/analyze-competitors.js";
import { analyzeMarketContentPatterns } from "../src/application/competitive-intelligence/market-content-patterns.js";
import { analyzeCompetitorVisualPatterns, type CompetitorVisualObservation } from "../src/application/competitive-intelligence/visual-pattern-discovery.js";
import { analyzeTitlePerformance } from "../src/application/competitive-intelligence/title-performance-intelligence.js";
import { buildPromotionCostReports, type PromotionRankObservation } from "../src/application/promotion/promotion-cost-estimator.js";
import { buildSearchQueryPerformanceReports } from "../src/application/competitive-intelligence/search-query-performance.js";
import { buildQueryContentComparisons } from "../src/application/competitive-intelligence/query-content-performance.js";
import { planTitleExperiment, evaluateTitleExperiment } from "../src/application/competitive-intelligence/title-experiment.js";
import { PostgresTitleExperimentStore } from "../src/infrastructure/db/postgres-title-experiment-store.js";
import { planDescriptionExperiment, type DescriptionExperimentCandidate } from "../src/application/experiments/description-experiment.js";
import { evaluateDescriptionExperiment, isDescriptionMetricSource, type DescriptionExperimentMetricSnapshot } from "../src/application/experiments/description-experiment-evaluation.js";
import { PostgresDescriptionExperimentStore, type DescriptionConfounder } from "../src/infrastructure/db/postgres-description-experiment-store.js";
import { PostgresMetricSourceArtifactStore } from "../src/infrastructure/db/postgres-metric-source-artifact-store.js";
import { PostgresPromotionRankObservationStore } from "../src/infrastructure/db/postgres-promotion-rank-observation-store.js";
import { PostgresVasPriceSnapshotStore } from "../src/infrastructure/db/postgres-vas-price-snapshot-store.js";
import { PostgresCpxSnapshotStore } from "../src/infrastructure/db/postgres-cpx-snapshot-store.js";
import { PostgresEconomicSnapshotStore } from "../src/infrastructure/db/postgres-economic-snapshot-store.js";
import { PostgresDailyListingTrendStore } from "../src/infrastructure/db/postgres-daily-listing-trend-store.js";
import { buildPromotionDecisions, type PromotionDecisionInput } from "../src/application/promotion/promotion-budget-advisor.js";
import { buildPortfolioBudgetReadiness } from "../src/application/promotion/portfolio-budget-readiness.js";
import { PostgresLearningStore } from "../src/infrastructure/db/postgres-learning-store.js";
import { buildPromotionDoseLearningReport } from "../src/application/experiments/promotion-dose-learning-report.js";
import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";
import { AvitoIntegrationError } from "../src/integrations/avito/types.js";

const host = process.env.CONTENT_STUDIO_HOST ?? "127.0.0.1";
assertLoopbackBindHost(host);
const port = Number(process.env.CONTENT_STUDIO_PORT ?? 4173);
const demoCatalogPath = new URL("../docs/demo/demo_catalog_20.json", import.meta.url);
const demoPagePath = new URL("../docs/demo/index.html", import.meta.url);
const demoCatalog = JSON.parse(await readFile(demoCatalogPath, "utf8")) as {
  dataset_id: string;
  source_namespace: string;
  demo_only: boolean;
  publication_allowed: boolean;
  properties: Array<Record<string, unknown>>;
  complexes: Array<Record<string, unknown>>;
};
if (
  demoCatalog.dataset_id !== "content-studio-demo-catalog-20-v1" ||
  demoCatalog.source_namespace !== "demo_content_studio_v1" ||
  demoCatalog.demo_only !== true ||
  demoCatalog.publication_allowed !== false ||
  demoCatalog.properties.length !== 20 ||
  demoCatalog.complexes.length !== 3 ||
  demoCatalog.properties.some((item) =>
    item.demo_only !== true || item.publication_allowed !== false ||
    item.fact_status !== "DEMO_ONLY_NOT_VERIFIED" ||
    item.verified_property_id != null || item.verified_passport_id != null
  ) ||
  demoCatalog.complexes.some((item) =>
    item.demo_only !== true || item.publication_allowed !== false
  )
) {
  throw new Error("Demo catalog failed closed: expected 20 isolated synthetic properties and 3 synthetic complexes.");
}
const apiKey = process.env.OPENAI_API_KEY;
const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const openAiApiBaseUrl = (process.env.OPENAI_API_BASE_URL ?? "https://api.openai.com").replace(/\/+$/, "");
const databaseUrl = process.env.DATABASE_URL?.trim();
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 5 }) : undefined;
const mediaStorage = new LocalMediaStorage(process.env.CONTENT_STUDIO_MEDIA_DIR ?? "data/content-studio-media");
const contentStore = pool ? new PostgresContentStudioStore(pool) : undefined;
const employeeAuthStore = pool ? new PostgresEmployeeAuthStore(pool) : undefined;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const dummyPasswordHashPromise = hashEmployeePassword("content-studio-dummy-auth-check-" + randomUUID());
const assignmentStore = pool ? new PostgresListingContentAssignmentStore(pool) : undefined;
const titleExperimentStore = pool ? new PostgresTitleExperimentStore(pool) : undefined;
const descriptionExperimentStore = pool ? new PostgresDescriptionExperimentStore(pool) : undefined;
const metricSourceArtifactStore = pool ? new PostgresMetricSourceArtifactStore(pool) : undefined;
const competitorStore = pool ? new PostgresCompetitorObservationStore(pool) : undefined;
const competitorMediaStore = pool ? new PostgresCompetitorMediaStore(pool) : undefined;
const promotionRankStore = pool ? new PostgresPromotionRankObservationStore(pool) : undefined;
const vasPriceStore = pool ? new PostgresVasPriceSnapshotStore(pool) : undefined;
const cpxSnapshotStore = pool ? new PostgresCpxSnapshotStore(pool) : undefined;
const economicSnapshotStore = pool ? new PostgresEconomicSnapshotStore(pool) : undefined;
const learningStore = pool ? new PostgresLearningStore(pool) : undefined;
const bulkBatchStore = pool ? new PostgresBulkPublicationBatchStore(pool) : undefined;
const bulkMappingTemplateStore = pool ? new PostgresBulkPublicationMappingTemplateStore(pool) : undefined;
const bulkMappingApplicationStore = pool ? new PostgresBulkPublicationMappingApplicationStore(pool) : undefined;
const bulkPreparationStore = pool ? new PostgresBulkPublicationPreparationStore(pool) : undefined;
const bulkPreparationProcessor = pool && contentStore && apiKey
  ? createReviewedDraftBatchItemProcessor({
      db:pool,
      contentStore,
      modelFactory:()=>new OpenAICopywriterModel(apiKey,modelName,30_000,openAiApiBaseUrl),
      apiKeyConfigured:true,
      modelName,
      identityResolver:new NotionInventoryExportIdentityResolver(),
      identityBinder:{
        bind:(context,identity,sourceIdentity)=>bulkPreparationStore!.bindResolvedIdentity(context,identity,sourceIdentity),
      },
    })
  : undefined;
let bulkPreparationWorkerPromise:Promise<void>|undefined;
let bulkPreparationWorkerRequested=false;
let bulkPreparationRetryTimer:ReturnType<typeof setTimeout>|undefined;
function scheduleBulkPreparationRetry(delayMs:number):void {
  if(!bulkPreparationStore||!bulkPreparationProcessor)return;
  if(bulkPreparationRetryTimer)clearTimeout(bulkPreparationRetryTimer);
  bulkPreparationRetryTimer=setTimeout(()=>{
    bulkPreparationRetryTimer=undefined;
    ensureBulkPreparationWorker();
  },delayMs);
  bulkPreparationRetryTimer.unref?.();
}
function ensureBulkPreparationWorker():void {
  if(!bulkPreparationStore||!bulkPreparationProcessor)return;
  if(bulkPreparationRetryTimer){clearTimeout(bulkPreparationRetryTimer);bulkPreparationRetryTimer=undefined;}
  if(bulkPreparationWorkerPromise){bulkPreparationWorkerRequested=true;return;}
  bulkPreparationWorkerRequested=false;
  bulkPreparationWorkerPromise=(async()=>{
    let reachedCycleLimit=true;
    let failed=false;
    try{
      for(let cycle=0;cycle<50;cycle++){
        const result=await runBulkPreparationWorkerOnce(bulkPreparationStore,bulkPreparationProcessor,{
          batchLimit:10,maxChunks:10,chunkSize:5,leaseSeconds:300,
        });
        if(result.remainingWork)continue;
        if(bulkPreparationWorkerRequested){bulkPreparationWorkerRequested=false;continue;}
        if((await bulkPreparationStore.listRunnableBatches(10)).length>0)continue;
        reachedCycleLimit=false;
        break;
      }
    }catch(error){
      failed=true;
      process.stderr.write("Bulk preparation worker stopped: "+(error instanceof Error?error.message:"unknown error")+"\n");
    }finally{
      bulkPreparationWorkerPromise=undefined;
      if(bulkPreparationWorkerRequested){bulkPreparationWorkerRequested=false;ensureBulkPreparationWorker();return;}
      // Recheck after the 300-second lease window so a worker crash/restart is recoverable.
      scheduleBulkPreparationRetry(failed||reachedCycleLimit?30_000:310_000);
    }
  })();
}
let bulkIntakePipelinePromise:Promise<void>|undefined;
let bulkIntakePipelineRequested=false;
let bulkIntakePipelineRetryTimer:ReturnType<typeof setTimeout>|undefined;
function scheduleBulkIntakePipelineRetry(delayMs:number):void {
  if(!bulkBatchStore||!bulkMappingApplicationStore)return;
  if(bulkIntakePipelineRetryTimer)clearTimeout(bulkIntakePipelineRetryTimer);
  bulkIntakePipelineRetryTimer=setTimeout(()=>{
    bulkIntakePipelineRetryTimer=undefined;
    ensureBulkIntakePipeline();
  },delayMs);
  bulkIntakePipelineRetryTimer.unref?.();
}
function ensureBulkIntakePipeline():void {
  // Set this when intake/mapping workers run as separate processes instead of inside the web server.
  if(process.env.CONTENT_STUDIO_DISABLE_BULK_WORKERS==="1")return;
  if(!bulkBatchStore||!bulkMappingApplicationStore)return;
  if(bulkIntakePipelineRetryTimer){clearTimeout(bulkIntakePipelineRetryTimer);bulkIntakePipelineRetryTimer=undefined;}
  if(bulkIntakePipelinePromise){bulkIntakePipelineRequested=true;return;}
  bulkIntakePipelineRequested=false;
  bulkIntakePipelinePromise=(async()=>{
    let reachedCycleLimit=true;
    let failed=false;
    try{
      for(let cycle=0;cycle<50;cycle++){
        const result=await runBulkIntakePipelineOnce(
          bulkBatchStore,
          bulkMappingApplicationStore,
          {batchLimit:10,maxChunks:100,chunkSize:100},
        );
        if(result.remainingWork)continue;
        if(bulkIntakePipelineRequested){bulkIntakePipelineRequested=false;continue;}
        reachedCycleLimit=false;
        break;
      }
    }catch(error){
      failed=true;
      process.stderr.write("Bulk intake/mapping pipeline stopped: "+(error instanceof Error?error.message:"unknown error")+"\n");
    }finally{
      bulkIntakePipelinePromise=undefined;
      if(bulkIntakePipelineRequested){bulkIntakePipelineRequested=false;ensureBulkIntakePipeline();return;}
      // Expired database leases are recovered on the next bounded sweep after the 300-second lease window.
      scheduleBulkIntakePipelineRetry(failed||reachedCycleLimit?30_000:310_000);
    }
  })();
}

let avitoReadOnlyApi: AvitoReadOnlyApi | undefined;
try { avitoReadOnlyApi = new AvitoReadOnlyApi(loadAvitoConfig()); } catch { /* Optional until Avito credentials are configured. */ }

const html = String.raw`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Avito AI · Content Studio</title>
<style>
:root{font-family:Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#20231f;background:#f4f5f1;font-synthesis:none}
*{box-sizing:border-box}body{margin:0}.shell{max-width:1180px;margin:auto;padding:34px 24px 70px}
header{display:flex;justify-content:space-between;align-items:center;margin-bottom:32px}.brand{font-weight:800;letter-spacing:-.04em;font-size:21px}.brand span{color:#70836a}.status{font-size:12px;color:#52624c;background:#e5ebdf;padding:8px 12px;border-radius:99px}
h1{font-size:34px;letter-spacing:-.045em;margin:0 0 8px}.sub{color:#70776e;margin:0 0 28px;line-height:1.5}
.layout{display:grid;grid-template-columns:370px 1fr;gap:22px;align-items:start}.panel,.result{background:#fff;border:1px solid #e7e9e3;border-radius:18px;box-shadow:0 5px 22px #25301a08}
.panel{padding:22px;position:sticky;top:18px}.panel h2{font-size:16px;margin:0 0 18px}.field{margin-bottom:14px}.field label{display:block;font-size:12px;font-weight:650;color:#596057;margin-bottom:6px}.field input,.field textarea,.field select{width:100%;border:1px solid #dfe3da;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;background:#fff;color:#222}.field textarea{min-height:76px;resize:vertical}.twocol{display:grid;grid-template-columns:1fr 1fr;gap:10px}
button{border:0;border-radius:10px;padding:12px 16px;font-weight:700;font-size:14px;cursor:pointer}.primary{width:100%;background:#263b2c;color:white}.primary:disabled{opacity:.55;cursor:wait}
.hint{font-size:11px;color:#81877f;line-height:1.5;margin:12px 0 0}.results-head{display:flex;justify-content:space-between;align-items:center;margin:2px 0 14px}.results-head h2{font-size:17px;margin:0}.muted{font-size:12px;color:#858b82}
.empty{border:1px dashed #cfd5ca;border-radius:18px;padding:54px 28px;text-align:center;color:#7b8278;background:#fafbf8}.empty strong{display:block;color:#424b40;font-size:16px;margin-bottom:8px}
.cards{display:grid;gap:14px}.result{padding:20px}.result-top{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:12px}.angle{font-size:11px;font-weight:800;letter-spacing:.06em;color:#53694d}.verdict{font-size:11px;padding:6px 9px;border-radius:99px;background:#edf0e9;color:#53604e}.verdict.review{background:#fff2d9;color:#88601b}.verdict.block{background:#fde8e6;color:#a33d35}
.result input,.result textarea{width:100%;border:1px solid #e5e8e1;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;margin-bottom:9px}.result input{font-weight:750;font-size:16px}.result textarea{min-height:155px;line-height:1.55;resize:vertical}.issues{font-size:12px;color:#866326;margin:2px 0 12px;padding-left:17px}.result-actions{display:flex;justify-content:space-between;align-items:center;gap:10px}.copy{background:#edf1e9;color:#344a35}.facts{font-size:11px;color:#899087;margin-top:12px}.notice{display:none;padding:12px 14px;background:#fff1dc;border-radius:10px;color:#805b1b;font-size:13px;margin-bottom:14px}.photo-panel{margin-top:18px;background:#fff;border:1px solid #e7e9e3;border-radius:18px;padding:20px}.photo-panel h2{font-size:17px;margin:0 0 8px}.photo-panel p{font-size:12px;color:#737b70;line-height:1.5}.photo-upload{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px}.photo-upload input{max-width:100%;font-size:13px}.photo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px}.photo-card{border:1px solid #e5e8e1;border-radius:12px;padding:12px;min-width:0}.photo-card img{width:100%;height:150px;object-fit:cover;border-radius:8px;background:#f1f2ef}.photo-card strong{display:block;font-size:13px;margin:10px 0 6px;overflow-wrap:anywhere}.photo-score{font-size:12px;color:#52694e;font-weight:700}.photo-feedback{font-size:12px;line-height:1.5;color:#5f665d}
.toolbox{margin:0 0 20px;background:#fff;border:1px solid #e7e9e3;border-radius:16px;padding:0 18px}.toolbox>summary{cursor:pointer;list-style:none;padding:17px 2px;font-size:14px;font-weight:750;color:#42513f}.toolbox>summary::-webkit-details-marker{display:none}.toolbox[open]{padding-bottom:18px}.toolbox[open]>summary{border-bottom:1px solid #e7e9e3;margin-bottom:18px}.workflow-nav{display:flex;gap:8px;flex-wrap:wrap;margin:-14px 0 22px}.workflow-nav a{font-size:12px;font-weight:650;color:#42513f;text-decoration:none;background:#e9eee5;padding:9px 12px;border-radius:999px}.workflow-nav a:hover{background:#dfe8d9}@media(max-width:850px){.layout{grid-template-columns:1fr}.panel{position:static}.shell{padding:22px 14px 50px}h1{font-size:28px}header{margin-bottom:24px}}
</style></head><body><main class="shell">
<header><div class="brand">AVITO <span>AI</span> / CONTENT STUDIO</div><div class="status">Черновики · без публикации</div></header>
<nav class="workflow-nav" aria-label="Основной процесс"><a href="#passport-import-panel">1 · Паспорт</a><a href="#pkp-review-panel">2 · Проверка фактов</a><a href="#property-form">3 · Характеристики и текст</a><a href="#cards">4 · Варианты объявления</a><a href="#photo-intelligence-panel">5 · Фотографии</a><a href="#bulk-publication-panel">6 · Массовый импорт</a></nav><section class="photo-panel" id="auth-panel" style="margin:0 0 20px">
<h2>Доступ сотрудника</h2>
<p id="auth-message" aria-live="polite">Войдите, чтобы проверять факты объектов и работать с доступами.</p>
<form id="auth-login-form" class="photo-upload">
<input id="auth-login" class="field" autocomplete="username" placeholder="Логин" required maxlength="80" style="padding:11px;border:1px solid #dfe3da;border-radius:9px">
<input id="auth-password" type="password" autocomplete="current-password" placeholder="Пароль" required maxlength="1024" style="padding:11px;border:1px solid #dfe3da;border-radius:9px">
<button class="primary" type="submit" style="width:auto">Войти</button>
</form>
<div id="auth-current" class="photo-upload" hidden><strong id="auth-user-label"></strong><button class="copy" id="auth-logout" type="button">Выйти</button></div>
</section>

<section class="photo-panel" id="admin-users-panel" style="margin:0 0 20px" hidden>
<h2>Управление сотрудниками и доступом</h2>
<p>Создавайте учётные записи и выдавайте доступ только к нужным объектам. Администратор не получает доступ к объекту автоматически.</p>
<div class="field"><label>Логин</label><input id="admin-new-login" maxlength="80" placeholder="employee.login"></div>
<div class="field"><label>Имя сотрудника</label><input id="admin-new-name" maxlength="120" placeholder="Имя Фамилия"></div>
<div class="field"><label>Временный пароль (не менее 12 символов)</label><input id="admin-new-password" type="password" maxlength="1024" autocomplete="new-password"></div>
<div class="photo-upload"><select id="admin-new-role" style="padding:11px;border:1px solid #dfe3da;border-radius:9px"><option value="reviewer">Проверяющий</option><option value="reader">Только просмотр</option><option value="admin">Администратор</option></select><button class="copy" id="admin-create-user" type="button">Создать сотрудника</button><span id="admin-users-status" class="muted"></span></div>
<div class="photo-upload" style="margin-top:18px"><select id="admin-grant-user" style="min-width:260px;padding:11px;border:1px solid #dfe3da;border-radius:9px"><option value="">Выберите сотрудника</option></select><button class="copy" id="admin-grant-property" type="button">Выдать доступ к UUID объекта выше</button></div>
<div id="admin-user-list" class="photo-grid" style="margin-top:14px"></div>
</section><section class="photo-panel" id="bulk-publication-panel" style="margin:0 0 20px" hidden>
<h2>Массовая подготовка объявлений</h2>
<p>Загрузите CSV или XLSX до 9&nbsp;000 строк. Система сохранит пакет и построчный предварительный разбор. На этом этапе существующие объявления ещё не сверяются, а публикация и изменения на Avito не выполняются.</p>
<form id="bulk-import-form">
<div class="field"><label for="bulk-import-file">Файл инвентаризации</label><input id="bulk-import-file" type="file" accept=".csv,.xlsx" required></div>
<div class="field"><label for="bulk-source-id-column">Столбец с вашим стабильным ID объекта</label><input id="bulk-source-id-column" maxlength="128" placeholder="Например: object_id" required></div>
<button class="primary" id="bulk-import-submit" type="submit">Загрузить и проверить файл</button>
</form>
<p id="bulk-import-status" class="muted" aria-live="polite">Импорт доступен сотрудникам с ролью reviewer или admin.</p>
<div style="border-top:1px solid #e7e9e3;margin-top:18px;padding-top:16px">
<div class="results-head"><h3 style="font-size:14px;margin:0">Мои пакеты</h3><button class="copy" id="bulk-refresh" type="button">Обновить</button></div>
<div id="bulk-batch-list" class="photo-grid"></div>
<div id="bulk-batch-detail" style="margin-top:16px"></div>
<div id="bulk-mapping-editor" style="margin-top:16px"></div>
</div>
</section>
<details class="toolbox" id="saved-history"><summary>История сохранённых объектов и версий</summary>
<section class="photo-panel" style="margin:0 0 20px"><h2>Сохранённые объекты и история</h2><p id="history-status">История версий сохраняется в PostgreSQL при настроенном DATABASE_URL.</p><div class="photo-upload"><select id="saved-objects" style="min-width:240px;max-width:100%;padding:11px;border:1px solid #dfe3da;border-radius:9px"><option value="">Выберите сохранённый объект</option></select><button class="copy" id="load-history" type="button">Открыть историю</button></div><div id="compare-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 10px">Сравнение вариантов</h3><div class="photo-upload"><label>Вариант A <select id="compare-a"></select></label><label>Вариант B <select id="compare-b"></select></label><button class="copy" id="compare-now" type="button">Сравнить</button></div><div id="compare-output" class="photo-grid"></div></div><div id="assignment-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 6px">Связь версии с объявлением и результатами</h3><p>Фиксируйте версию только после того, как сотрудник подтвердил её фактическое размещение. Эта операция записывает историю в нашей системе, но не меняет объявление на Avito.</p><div class="photo-upload"><label>Объявление Avito <select id="assignment-listing"><option value="">Сначала выберите объект</option></select></label></div><p id="assignment-status" class="muted">Выберите объект и объявление, чтобы посмотреть периоды и метрики.</p><div id="assignment-performance" class="photo-grid"></div></div></section>
</details>
<details class="toolbox" id="advanced-workspaces"><summary>Дополнительные инструменты · эксперименты, аналитика и конкуренты</summary>
<section class="photo-panel" id="title-experiment-panel" style="margin:0 0 20px">
<h2>Центр экспериментов с заголовками</h2>
<p>Создайте план на сопоставимых объявлениях. Сначала вручную примените нужные версии на Avito и зафиксируйте каждую в блоке «Связь версии с объявлением». Запуск сверит все активные назначения. Публикация и изменения на Avito отсюда не выполняются.</p>
<div class="field"><label>ID эксперимента</label><input id="title-experiment-id" maxlength="100" placeholder="title-test-kazan-01"></div>
<div class="field"><label>Seed рандомизации</label><input id="title-experiment-seed" maxlength="120" placeholder="experiment-seed-2026-11"></div>
<div class="field"><label>Кандидаты (JSON-массив)</label><textarea id="title-experiment-candidates" rows="7" placeholder='[{"listingId":"UUID объявления","city":"Казань","propertyType":"apartment","rooms":2,"areaSqm":54,"priceRub":9000000,"controlVersionId":"UUID контрольной версии","variantVersionId":"UUID тестовой версии","controlTitle":"...","variantTitle":"...","controlDescription":"одинаковый текст","variantDescription":"одинаковый текст"}]'></textarea></div>
<div class="photo-upload"><button class="primary" id="title-experiment-create" type="button">Сформировать и сохранить план</button><button class="copy" id="title-experiment-refresh" type="button">Обновить список</button><span id="title-experiment-status" class="muted" aria-live="polite"></span></div>
<div id="title-experiment-list" class="photo-grid"></div>
<div id="title-experiment-detail" style="margin-top:14px"></div>
<div class="field"><label>Метрики одного общего окна (JSON-массив)</label><textarea id="title-experiment-metrics" rows="7" placeholder='[{"listingId":"UUID","arm":"CONTROL","assignedAt":"ISO дата из подтверждённых назначений","windowFrom":"ISO","windowTo":"ISO","impressions":1000,"views":100,"contacts":10,"qualifiedLeads":4,"crmCovered":true}]'></textarea></div>
<button class="copy" id="title-experiment-evaluate" type="button">Оценить результаты выбранного эксперимента</button>
</section>
<section class="photo-panel" id="description-experiment-panel" style="margin:0 0 20px">
<h2>Центр экспериментов с описаниями</h2>
<p>Проверяем только влияние описания: заголовки контрольной и тестовой версии должны совпадать. Сначала сотрудник вручную применяет назначенные версии и фиксирует их в истории Content Studio. Не менее 10 сопоставимых пар. Никаких изменений на Avito отсюда не выполняется.</p>
<div class="field"><label>ID эксперимента</label><input id="description-experiment-id" maxlength="100" placeholder="description-kazan-01"></div>
<div class="field"><label>Seed рандомизации</label><input id="description-experiment-seed" maxlength="120" placeholder="description-seed-2026-11"></div>
<div class="field"><label>Кандидаты (JSON-массив)</label><textarea id="description-experiment-candidates" rows="9" placeholder='[{"listingId":"UUID объявления","city":"Казань","district":"Центр","propertyType":"apartment","rooms":2,"areaSqm":54,"priceRub":9000000,"controlVersionId":"UUID версии A","variantVersionId":"UUID версии B","controlTitle":"Одинаковый заголовок","variantTitle":"Одинаковый заголовок","controlDescription":"Описание A","variantDescription":"Описание B","photoSetFingerprint":"photos-v1","promotionState":"standard","availabilityState":"available","listingAgeDays":12}]'></textarea></div>
<div class="photo-upload"><button class="primary" id="description-experiment-create" type="button">Сформировать и сохранить план</button><button class="copy" id="description-experiment-refresh" type="button">Обновить список</button><span id="description-experiment-status" class="muted" aria-live="polite"></span></div>
<div id="description-experiment-list" class="photo-grid"></div>
<div id="description-experiment-detail" style="margin-top:14px"></div>
<div class="photo-card" style="margin:14px 0"><strong>Исходный файл метрик · CSV</strong><p class="photo-feedback">Загрузите CSV-выгрузку метрик без ФИО, телефонов, сообщений и других персональных данных. Файл хранится в PostgreSQL неизменяемо; размер до 10 МБ. После загрузки используйте выданные artifactReference и artifactSha256 в sourceEvidence каждого снимка.</p><div class="photo-upload"><input id="description-metric-artifact-file" type="file" accept=".csv,text/csv"><button class="copy" id="description-metric-artifact-upload" type="button">Загрузить и зафиксировать SHA-256</button></div><p id="description-metric-artifact-status" class="photo-feedback" aria-live="polite"></p></div>
<div class="field" style="margin-top:16px"><label>Снимки метрик по каждому объявлению (JSON-массив)</label><textarea id="description-experiment-snapshots" rows="9" placeholder='[{"listingId":"UUID объявления","arm":"CONTROL","contentVersionId":"UUID назначенной версии","windowFrom":"ISO","windowTo":"ISO","capturedAt":"ISO","source":"MANUAL_VERIFIED","sourceReference":"номер отчёта / ссылка на выгрузку","complete":true,"views":100,"contacts":8,"qualifiedLeads":null}]'></textarea><p class="hint">Одно общее окно не короче 7 дней для всех объявлений. SYNTHETIC запрещён. qualifiedLeads оставляйте null, если нет полного подтверждённого покрытия. Для исходного файла можно дополнительно указать sourceEvidence с artifactReference и artifactSha256; это фиксирует заявленный отпечаток, но не подтверждает подлинность файла. Без доверенного коннектора все источники считаются неаутентифицированными.</p></div>
<button class="copy" id="description-experiment-evaluate" type="button">Оценить закрытый эксперимент</button>
<div id="description-experiment-evaluation" class="photo-grid" aria-live="polite"></div>
<h3 style="font-size:14px;margin:20px 0 8px">Неизменяемая история оценок</h3><div id="description-experiment-history" class="photo-grid" aria-live="polite"><p class="muted">Откройте эксперимент, чтобы загрузить сохранённые оценки.</p></div>
</section>
<section class="photo-panel" id="financial-center-panel" style="margin:0 0 20px">
<h2>Финансовый центр агентства</h2>
<p>Экономика объявлений, сверка рекламных расходов и прогноз месячного темпа. Неизвестные данные не подменяются нулями.</p>
<div class="photo-upload"><button class="copy" id="refresh-financial-center" type="button">Обновить отчёт</button><span id="financial-center-updated" class="muted">Отчёт загружается из истории ежедневных запусков</span></div>
<div id="financial-center-status" class="notice" style="display:block">Загрузка финансового отчёта…</div>
<div id="financial-center-metrics" class="photo-grid"></div>
<div id="financial-center-details" class="photo-grid"></div>
<h3 style="font-size:14px;margin:18px 0 8px">Предельная эффективность продвижения</h3>
<div id="financial-center-marginal" class="photo-grid"></div>
<h3 style="font-size:14px;margin:18px 0 8px">Динамика по непересекающимся дневным когортам</h3>
<div id="financial-center-trends" class="photo-grid"></div>
</section>
<section class="photo-panel" id="competitor-panel">
<h2>Конкурентная разведка · наблюдения по публичным объявлениям</h2>
<p>Добавьте ссылку Avito и внесите только те характеристики, которые видите в публичной карточке. Система сохранит снимок и покажет изменения при повторном наблюдении. Просмотры и контакты конкурента не заполняются без подтверждённого источника.</p>
<form id="competitor-form">
<div class="field"><label>Публичная ссылка Avito</label><input name="url" type="url" required placeholder="https://www.avito.ru/..._1234567890"></div>
<div class="twocol">
<div class="field"><label>Город</label><input name="city" placeholder="Казань"></div>
<div class="field"><label>Район</label><input name="district" placeholder="Центр"></div>
</div>
<div class="twocol">
<div class="field"><label>Тип недвижимости</label><select name="propertyType"><option value="">Не указан</option><option value="apartment">Квартира</option><option value="studio">Студия</option><option value="house">Дом</option><option value="room">Комната</option><option value="land">Участок</option></select></div>
<div class="field"><label>Жилой комплекс</label><input name="residentialComplex" placeholder="Название ЖК"></div>
</div>
<div class="twocol">
<div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" step="1"></div>
<div class="field"><label>Площадь, м²</label><input name="areaSqm" type="number" min="0.1" step=".1"></div>
</div>
<div class="twocol">
<div class="field"><label>Этаж</label><input name="floor" type="number" min="1" step="1"></div>
<div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" step="1"></div>
</div>
<div class="twocol">
<div class="field"><label>Цена, ₽</label><input name="priceRub" type="number" min="0" step="1"></div>
<div class="field"><label>Количество фотографий в объявлении</label><input name="photoCount" type="number" min="0" step="1"></div>
<div class="field"><label>Загрузить фотографии конкурента (необязательно, до 8 файлов)</label><input id="competitor-photo-files" type="file" accept="image/jpeg,image/png,image/webp" multiple><p class="muted">Фото добавляются вручную из публичной карточки или локальной папки. Автоматического скачивания с Avito нет.</p></div>
</div>
<div class="field"><label>Заголовок объявления</label><input name="title" maxlength="200"></div>
<div class="field"><label>Описание (если доступно)</label><textarea name="description" maxlength="10000"></textarea></div>
<div class="twocol">
<div class="field"><label>Поисковый запрос</label><input name="searchQuery" maxlength="300" placeholder="2-комнатная квартира, центр"></div>
<div class="field"><label>Позиция в выдаче</label><input name="searchPosition" type="number" min="1" step="1"></div>
</div>
<div class="field"><label>Доступность объявления</label><select name="availabilityState"><option value="UNKNOWN">Не проверено</option><option value="AVAILABLE">Доступно</option><option value="UNAVAILABLE">Недоступно</option></select></div>
<button class="primary" id="competitor-submit" type="submit">Сохранить наблюдение</button>
</form>
<p id="competitor-status" class="muted" aria-live="polite"></p>
<div class="photo-upload"><button class="primary" id="competitor-report-button" type="button">Сформировать сравнительный отчёт</button></div>
<div id="competitor-report" aria-live="polite"></div>
<div id="competitor-list" class="photo-grid"></div>
</section>
<section class="photo-panel" id="promotion-cost-panel">
<h2>Стоимость продвижения и позиции</h2>
<p>Фиксируйте расход и позицию собственного объявления. Чтобы сравнение было честным, указывайте тип размещения, устройство, сортировку и дополнительные фильтры. Это исторические наблюдения, а не гарантированная цена позиции.</p>
<form id="promotion-rank-form">
<div class="field"><label>Объявление агентства</label><select name="listingId" id="promotion-listing-select" required><option value="">Загружаем объявления…</option></select></div>
<div class="photo-upload"><button class="copy" id="promotion-cpx-probe" type="button">Проверить CPX</button><span id="promotion-cpx-probe-status" class="muted" aria-live="polite"></span></div>
<div class="photo-upload"><button class="copy" id="promotion-vas-probe" type="button">Получить цены услуг Avito (VAS)</button><span id="promotion-vas-probe-status" class="muted" aria-live="polite"></span></div>
<div id="promotion-vas-prices" class="photo-grid"></div>
<div class="twocol"><div class="field"><label>Город поиска</label><input name="city" required maxlength="120" placeholder="Казань"></div><div class="field"><label>Позиция в выдаче</label><input name="searchPosition" type="number" min="1" step="1" required placeholder="3"></div></div>
<div class="field"><label>Точный поисковый запрос</label><input name="searchQuery" required maxlength="300" placeholder="2-комнатная квартира в центре"></div>
<div class="twocol"><div class="field"><label>Тип позиции</label><select name="placementType" required><option value="UNKNOWN">Не удалось определить</option><option value="ORGANIC">Обычная выдача</option><option value="PROMOTED">Рекламное размещение</option></select></div><div class="field"><label>Устройство</label><select name="deviceType" required><option value="MOBILE">Телефон</option><option value="DESKTOP">Компьютер</option><option value="UNKNOWN">Неизвестно</option></select></div></div>
<div class="twocol"><div class="field"><label>Сортировка</label><select name="sortOrder" required><option value="RELEVANCE">По релевантности</option><option value="PRICE_ASC">Сначала дешевле</option><option value="PRICE_DESC">Сначала дороже</option><option value="DATE_DESC">Сначала новые</option><option value="OTHER">Другая</option></select></div><div class="field"><label>Дополнительные фильтры</label><input name="searchFilters" maxlength="500" placeholder="район, цена, тип сделки и т. п."></div></div>
<div class="twocol"><div class="field"><label>Начало окна расходов</label><input name="windowFrom" type="date" required></div><div class="field"><label>Конец окна (не включительно)</label><input name="windowTo" type="date" required></div></div>
<div class="field"><label>Фактический расход на продвижение, ₽ (необязательно)</label><input name="spendRub" type="number" min="0" step=".01" placeholder="Если пусто — возьмём promoSpending из синхронизированной статистики"></div>
<div class="field"><label>Сумма, которую предложил Avito за этот период, ₽ (необязательно)</label><input name="avitoQuoteRub" type="number" min="0" step=".01" placeholder="Для сравнения предложения площадки с фактическим расходом"></div>
<button class="primary" id="promotion-rank-submit" type="submit">Сохранить замер</button>
</form>
<p id="promotion-rank-status" class="muted" aria-live="polite"></p>
<div class="photo-upload"><button class="primary" id="promotion-cost-report-button" type="button">Рассчитать исторические диапазоны</button></div>
<div id="promotion-cost-report" aria-live="polite"></div>
</section>
</details>

<section class="photo-panel" id="passport-import-panel" style="margin:0 0 20px">
<h2>Паспорт объекта · DOCX / PDF</h2>
<p>Загрузите текстовый паспорт объекта. Система извлечёт текст и предложит заполнить поля. Извлечённые значения не считаются подтверждёнными, пока сотрудник не проверит их и не отметит подтверждение в карточке. Сканированные PDF без текстового слоя не поддерживаются.</p>
<div class="field"><label for="passport-property-select">Объект, к которому привязывается паспорт</label><select id="passport-property-select" required><option value="">Войдите и выберите доступный объект</option></select></div>
<div class="photo-upload"><input id="passport-file" type="file" accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"><button class="copy" id="import-passport" type="button">Загрузить и извлечь данные</button></div>
<p id="passport-notice" class="muted" aria-live="polite"></p><textarea id="passport-extracted-text" readonly aria-label="Извлечённый текст паспорта" style="width:100%;min-height:120px;border:1px solid #dfe3da;border-radius:9px;padding:11px;font:inherit;font-size:12px"></textarea>
</section>
<section class="photo-panel" id="pkp-review-panel" style="margin:0 0 20px" hidden>
<h2>Проверка фактов объекта</h2>
<p>Здесь проверяются атомарные факты и доказательства из профиля знаний. Решение сохраняется в неизменяемом аудите с учётной записью сотрудника.</p>
<div class="photo-upload"><input id="pkp-property-id" placeholder="UUID объекта" maxlength="36" style="padding:11px;border:1px solid #dfe3da;border-radius:9px;min-width:280px"><button class="copy" id="pkp-load-facts" type="button">Загрузить факты</button></div>
<div id="pkp-facts-status" class="muted" style="margin-top:12px" aria-live="polite"></div>
<div id="pkp-facts-list" class="photo-grid"></div>
</section>
<h1>Создание объявления</h1><p class="sub">Заполните характеристики объекта. AI подготовит три разных варианта текста, проверит опору на факты и покажет замечания редактора.</p>
<div class="layout"><section class="panel"><h2>Карточка объекта</h2>
<form id="property-form"><input type="hidden" name="propertyId" value=""><input type="hidden" name="passportId" value="">
<div class="twocol"><div class="field"><label>Город (для точного сравнения)</label><input name="city" maxlength="120" placeholder="Казань"></div><div class="field"><label>Район (если известен)</label><input name="district" maxlength="120" placeholder="Центр"></div></div><div class="twocol"><div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" max="20" placeholder="2"></div><div class="field"><label>Площадь, м²</label><input name="area" type="number" min="1" step=".1" placeholder="61.4"></div></div>
<div class="field"><label>Статус объекта (для предпубликационной проверки)</label><select name="status"><option value="UNKNOWN">Не подтверждён</option><option value="AVAILABLE">Доступен к продаже</option><option value="RESERVED">Забронирован</option><option value="SOLD">Продан</option></select></div><div class="field"><label>Жилой комплекс</label><input name="complex" placeholder="Название ЖК"></div>
<div class="field"><label>Адрес / район</label><input name="address" placeholder="Улица, район, город"></div>
<div class="twocol"><div class="field"><label>Этаж</label><input name="floor" type="number" min="1" placeholder="7"></div><div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" placeholder="17"></div></div>
<div class="twocol"><div class="field"><label>Цена, ₽</label><input name="price" type="number" min="1" placeholder="12500000"></div><div class="field"><label>Кухня, м²</label><input name="kitchenArea" type="number" min="1" step=".1" placeholder="12"></div></div>
<div class="field"><label>Ориентация окон (если подтверждена)</label><input name="windowOrientation" maxlength="160" placeholder="Например: во двор, на юго-запад"></div>
<div class="field"><label>Особенности и преимущества</label><textarea name="features" placeholder="Например: кухня-гостиная, панорамное остекление, гардеробная. Каждая характеристика с новой строки."></textarea></div>
<div class="field"><label>Транспорт и инфраструктура</label><textarea name="transport" placeholder="Только подтверждённые факты: метро 10 минут пешком, школа рядом..."></textarea></div>
<div class="field"><label>Поисковая фраза покупателя (если известна)</label><input name="searchIntent" maxlength="200" placeholder="Например: 2-комнатная квартира 55 м² в ЖК ..."></div>
<div class="field"><label>Целевая аудитория</label><select name="audience"><option value="Покупатели квартир, которым важны планировка и практичность">Практичный покупатель</option><option value="Семьи, которым важны комфорт и инфраструктура">Семья</option><option value="Покупатели первого жилья">Первое жильё</option><option value="Покупатели, рассматривающие недвижимость для инвестиций">Инвестиционная аудитория</option></select></div>
<div class="field"><label>Лимит заголовка</label><select name="maxTitleLength"><option>50</option><option>45</option><option>40</option><option>60</option></select></div>
<div id="passport-review-fields" style="display:none;margin:12px 0;padding:12px;border:1px solid #e5e8e1;border-radius:10px"><strong style="font-size:13px">Подтверждение полей паспорта</strong><p class="hint">Поставьте отдельную отметку у каждого распознанного поля после сверки с документом. Изменение значения после отметки автоматически снимет подтверждение.</p><div id="passport-review-summary" class="photo-feedback" aria-live="polite"></div><div id="passport-review-list"></div></div><button class="primary" id="generate" type="submit">Создать 3 варианта объявления</button>
<p class="hint">Используются только введённые сведения. Неизвестные характеристики не додумываются. Результаты требуют проверки сотрудником перед публикацией.</p>
</form></section>
<section><div class="results-head"><h2>Варианты объявления</h2><span class="muted" id="meta">Пока нет результатов</span></div>
<section class="photo-panel" id="publication-readiness" style="margin:0 0 16px"><h3>Готовность комплекта объявления</h3><p class="photo-feedback">Контрольный список показывает только то, что подтверждено в текущей рабочей сессии. Он не означает, что объявление опубликовано.</p><div id="readiness-items" class="photo-grid" aria-live="polite"></div><p id="readiness-summary" class="muted"></p></section><div class="notice" id="notice"></div><div class="empty" id="empty"><strong>Здесь появятся три варианта</strong>Заполните карточку объекта и нажмите «Создать».</div><div class="cards" id="cards"></div></section></div>
<section class="photo-panel" id="photo-intelligence-panel" style="margin:0 0 20px">
<h2>Photo Intelligence · фотографии объекта</h2>
<p>Загрузите фотографии с компьютера. Изображения сохраняются в файловом хранилище, а метаданные и порядок — в PostgreSQL. До 8 файлов за одну загрузку, не более 4 МБ каждый. Поддерживаются JPEG, PNG и WEBP.</p>
<div class="photo-upload"><input id="photo-files" type="file" accept="image/jpeg,image/png,image/webp" multiple><button class="primary" id="analyze-photos" type="button">Сохранить и оценить фотографии</button></div>
<p id="photo-notice" class="notice" role="status"></p><div id="photo-results" class="photo-grid"></div><div class="photo-upload" style="margin-top:14px"><button class="copy" id="load-photo-library" type="button">Открыть сохранённую галерею</button><button class="copy" id="save-photo-order" type="button" disabled>Сохранить порядок</button></div><p id="photo-library-status" class="muted" aria-live="polite"></p><div id="photo-library" class="photo-grid"></div>
</section>
</main>
<script>
let authCsrf = "";
const form=document.getElementById("property-form"),button=document.getElementById("generate"),cards=document.getElementById("cards"),empty=document.getElementById("empty"),notice=document.getElementById("notice"),meta=document.getElementById("meta");
const passportFile=document.getElementById("passport-file"),passportButton=document.getElementById("import-passport"),passportNotice=document.getElementById("passport-notice"),passportText=document.getElementById("passport-extracted-text");
const passportReviewFields=document.getElementById("passport-review-fields"),passportReviewList=document.getElementById("passport-review-list"),passportReviewSummary=document.getElementById("passport-review-summary");
const readinessItems=document.getElementById("readiness-items"),readinessSummary=document.getElementById("readiness-summary");
const readinessState={passport:"NOT_USED",facts:null,text:null,photos:null};
function renderReadiness(){
 if(!readinessItems||!readinessSummary)return;
 const checks=[];
 const add=(label,ok,detail,neutral=false)=>checks.push({label,ok,detail,neutral});
 const passportId=form.elements.namedItem("passportId")?.value||"";
 if(!passportId)add("Паспорт объекта",true,"Паспорт не использовался; характеристики заполняются вручную.",true);
 else if(readinessState.passport==="REVIEWED")add("Проверка паспорта",true,"Решение сотрудника сохранено. Факты профиля проверяются отдельно.");
 else add("Проверка паспорта",false,"Паспорт загружен, но проверка ещё не завершена.");
 if(!readinessState.facts)add("Факты объекта",false,"Загрузите профиль фактов и проверьте статусы каждого значения.");
 else {const f=readinessState.facts;add("Факты объекта",f.total>0&&f.confirmed===f.total,f.total+" всего · подтверждено "+f.confirmed+" · ожидают проверки "+f.pending+" · отклонено "+f.rejected+" · конфликт/устарело "+f.other);}
 const selected=readinessState.text;
 add("Текст объявления",!!(selected&&selected.selected&&selected.status==="PASSED"),selected?("Основной вариант: "+(selected.selected?"выбран":"не выбран")+" · проверка: "+(({PASSED:"ПРОВЕРКУ ПРОШЁЛ",REVIEW:"НУЖНА ПРОВЕРКА",PENDING:"ОЖИДАЕТ ПРОВЕРКИ",BLOCKED:"ЗАБЛОКИРОВАН"})[selected.status]||selected.status)):"Сгенерируйте варианты и выберите основной.");
 const photos=readinessState.photos;
 add("Фотографии и обложка",!!(photos&&photos.count>0&&photos.cover),photos?("В галерее "+photos.count+" · обложка "+(photos.cover?"назначена":"не назначена")):"Откройте сохранённую галерею, чтобы проверить фотографии и обложку.");
 const propertyAvailable=form.elements.namedItem("status")?.value==="AVAILABLE";
 const price=Number(form.elements.namedItem("price")?.value||0)>0;
 add("Основные данные",propertyAvailable&&price,"Доступность: "+(propertyAvailable?"подтверждена":"не подтверждена")+" · цена: "+(price?"указана":"не указана"));
 readinessItems.replaceChildren();
 checks.forEach(item=>{const card=document.createElement("article");card.className="photo-card";const title=document.createElement("strong");title.textContent=(item.ok?"✓ ":"○ ")+item.label;title.style.color=item.ok?"#28734a":"#a15b27";const detail=document.createElement("p");detail.className="photo-feedback";detail.textContent=item.detail;card.append(title,detail);readinessItems.append(card);});
 const completed=checks.filter(x=>x.ok).length;readinessSummary.textContent=completed+" из "+checks.length+" пунктов выполнено. "+(completed===checks.length?"Комплект собран для финальной проверки сотрудником.":"Комплект ещё требует внимания. Публикация через Content Studio не выполняется.");
}
form.addEventListener("input",renderReadiness);form.addEventListener("change",renderReadiness);
document.addEventListener("content-studio:passport-reviewed",()=>{readinessState.passport="REVIEWED";renderReadiness();});
document.addEventListener("content-studio:pkp-facts-loaded",event=>{readinessState.facts=event.detail;renderReadiness();});
document.addEventListener("content-studio:photos-loaded",event=>{readinessState.photos=event.detail;renderReadiness();});
document.addEventListener("content-studio:primary-selected",event=>{readinessState.text=event.detail;renderReadiness();});
let passportSuggestedKeys=[];
let propertyContextSequence=0;
document.addEventListener("content-studio:property-changing",()=>{propertyContextSequence++;});
function isCurrentPropertyContext(propertyId,sequence){return sequence===propertyContextSequence&&String(form.elements.namedItem("propertyId")?.value||"")===propertyId;}
renderReadiness();
function passportValueMatches(field,suggestion){
 const current=String(field.value||"").trim().replace(/\\s+/g," ");
 const expected=String(suggestion||"").trim().replace(/\\s+/g," ");
 if(field.type==="number")return current!==""&&Number(current)===Number(expected);
 return current.toLocaleLowerCase("ru")===expected.toLocaleLowerCase("ru");
}
const passportFieldLabels={city:"Город",district:"Район",complex:"Жилой комплекс",address:"Адрес",rooms:"Количество комнат",area:"Общая площадь",kitchenArea:"Площадь кухни",price:"Цена",floor:"Этаж",floorsTotal:"Этажность дома",features:"Особенности",transport:"Транспорт и инфраструктура",windowOrientation:"Ориентация окон"};
const passportImportantFields=["city","address","rooms","area","price","floor","floorsTotal"];
function renderPassportReviewFields(fields,candidates={}){
 passportSuggestedKeys=Object.keys(fields||{});
 if(!passportReviewFields||!passportReviewList)return;
 passportReviewList.replaceChildren();
 const missing=passportImportantFields.filter(key=>!Object.prototype.hasOwnProperty.call(fields||{},key));
 const conflicts=Object.entries(candidates||{}).filter(([,values])=>Array.isArray(values)&&values.length>1);
 const matched=passportSuggestedKeys.length;
 if(passportReviewSummary){
  passportReviewSummary.replaceChildren();
  const status=document.createElement("p");
  status.textContent="Распознано однозначных полей: "+matched+". Расхождений в документе: "+conflicts.length+". Не найдено важных полей: "+missing.length+".";
  passportReviewSummary.append(status);
  if(missing.length){const p=document.createElement("p");p.textContent="Не найдено в паспорте (можно заполнить вручную): "+missing.map(k=>passportFieldLabels[k]).join(", ")+". Это не означает, что объект не обладает этими характеристиками.";passportReviewSummary.append(p);}
  if(conflicts.length){const p=document.createElement("p");p.style.color="#a15b27";p.textContent="В документе обнаружены разные значения — они не подставлены автоматически: "+conflicts.map(([k,v])=>(passportFieldLabels[k]||k)+": "+v.join(" / ")).join("; ")+". Сверьте документ и внесите подтверждённое значение вручную.";passportReviewSummary.append(p);}
 }
 if(!matched){passportReviewFields.style.display="block";passportReviewList.textContent="Однозначных значений для автоматического подтверждения нет. Заполните карточку вручную; неподтверждённые поля паспорта не будут считаться источником проверенных фактов.";return;}
 passportReviewFields.style.display="block";
 for(const key of passportSuggestedKeys){
  const field=form.elements.namedItem(key);if(!field)continue;
  const row=document.createElement("div");row.style.cssText="display:grid;grid-template-columns:20px minmax(0,1fr);gap:8px;align-items:start;font-size:12px;margin:12px 0;color:#465044";
  const check=document.createElement("input");check.type="checkbox";check.dataset.passportKey=key;check.style.marginTop="2px";
  const details=document.createElement("div");
  const label=document.createElement("strong");label.style.display="block";
  const state=document.createElement("span");state.style.display="block";state.style.marginTop="3px";
  const update=()=>{
   const matches=passportValueMatches(field,fields[key]);
   label.textContent=(passportFieldLabels[key]||key)+": "+String(field.value||"не заполнено").trim();
   state.textContent=matches?"Совпадает со значением в паспорте: "+fields[key]:"Нужно сверить: в карточке «"+String(field.value||"не заполнено")+"», в паспорте «"+fields[key]+"». Подтверждение заблокировано до согласования.";
   state.style.color=matches?"#52694e":"#a15b27";
   check.disabled=!matches;
   if(!matches)check.checked=false;
  };
  update();field.oninput=update;field.onchange=update;
  details.append(label,state);row.append(check,details);passportReviewList.append(row);
 }
}
function collectConfirmedPassportFields(){
 const confirmed={};
 if(!passportSuggestedKeys.length)throw new Error("В паспорте не распознаны поля для подтверждения. Заполните карточку вручную без привязки паспорта.");
 for(const key of passportSuggestedKeys){
  const check=passportReviewList?.querySelector('input[data-passport-key="'+key+'"]'),field=form.elements.namedItem(key);
  if(!check||!field||!check.checked||!String(field.value||"").trim())throw new Error("Сверьте и отдельно подтвердите каждое распознанное поле паспорта.");
  confirmed[key]=String(field.value).trim();
 }
 return confirmed;
}
if(passportFile&&passportButton&&passportNotice&&passportText){
 passportButton.addEventListener("click",async()=>{
  const file=passportFile.files?.[0];passportNotice.textContent="";
  if(!file){passportNotice.textContent="Выберите DOCX или PDF-файл.";return}
  if(file.size>10*1024*1024){passportNotice.textContent="Размер паспорта не должен превышать 10 МБ.";return}
  const requestPropertyId=String(form.elements.namedItem("propertyId")?.value||"");
  const requestContextSequence=propertyContextSequence;
  if(!requestPropertyId){passportNotice.textContent="Сначала выберите объект.";return;}
  passportButton.disabled=true;passportButton.textContent="Извлекаем текст…";
  try{
   const response=await fetch("/api/passport/import",{method:"POST",headers:{"Content-Type":file.type||"application/octet-stream","X-File-Name":encodeURIComponent(file.name),"X-Property-Id":requestPropertyId,"X-CSRF-Token":authCsrf},body:file});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось обработать паспорт");
   if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence)){passportNotice.textContent="Паспорт сохранён для прежнего объекта ("+requestPropertyId+"), но выбранный объект уже изменился. Данные не перенесены в текущую карточку.";return;}
   form.elements.namedItem("passportId").value=result.passportId;
   if(!form.elements.namedItem("propertyId").value)form.elements.namedItem("propertyId").value=result.propertyId;
   readinessState.passport="IMPORTED";renderReadiness();
   passportText.value=result.extractedText;
   for(const [key,value] of Object.entries(result.suggestedFields||{})){
    const field=form.elements.namedItem(key);
    if(field&&typeof value==="string"&&value.trim()&&!String(field.value||"").trim())field.value=value;
   }
   renderPassportReviewFields(result.suggestedFields||{},result.fieldCandidates||{});
   const conflicts=Object.entries(result.fieldCandidates||{}).filter(([,values])=>Array.isArray(values)&&values.length>1).map(([key,values])=>key+": "+values.join(" / "));
   passportNotice.textContent="Текст извлечён. Найдено однозначных полей: "+Object.keys(result.suggestedFields||{}).length+". Проверьте значения в карточке и подтвердите каждое распознанное поле отдельно."+(conflicts.length?" Конфликты (не перенесены в профиль): "+conflicts.join("; ")+". Уточните по документу вручную.":"");
   passportFile.value="";
  }catch(error){if(isCurrentPropertyContext(requestPropertyId,requestContextSequence))passportNotice.textContent=error instanceof Error?error.message:"Ошибка импорта паспорта"}
  finally{passportButton.disabled=false;passportButton.textContent="Загрузить и извлечь данные"}
 });
}
const photoFiles=document.getElementById("photo-files"),photoButton=document.getElementById("analyze-photos"),photoResults=document.getElementById("photo-results"),photoNotice=document.getElementById("photo-notice");
if(photoFiles&&photoButton&&photoResults&&photoNotice){
photoButton.addEventListener("click",async()=>{
 const files=Array.from(photoFiles.files||[]);
 const requestPropertyId=String(form.elements.namedItem("propertyId")?.value||"");
 const requestContextSequence=propertyContextSequence;
 photoNotice.style.display="none";photoResults.innerHTML="";
 if(!requestPropertyId){photoNotice.textContent="Сначала выберите объект.";photoNotice.style.display="block";return}
 if(!files.length){photoNotice.textContent="Сначала выберите фотографии.";photoNotice.style.display="block";return}
 if(files.length>8){photoNotice.textContent="За один запрос можно загрузить не более 8 фотографий.";photoNotice.style.display="block";return}
 if(files.some(f=>f.size>4*1024*1024)){photoNotice.textContent="Размер каждого изображения не должен превышать 4 МБ.";photoNotice.style.display="block";return}
 photoButton.disabled=true;photoButton.textContent="Сохраняем и анализируем…";
 try{
  const photos=await Promise.all(files.map(file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,type:file.type,dataUrl:reader.result});reader.onerror=()=>reject(new Error("Не удалось прочитать файл "+file.name));reader.readAsDataURL(file)})));
  if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence))return;
  const response=await fetch("/api/photo-assess",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({photos,propertyId:requestPropertyId})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Ошибка сохранения фотографий");
  if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence)){photoNotice.textContent="Фотографии сохранены для прежнего объекта ("+requestPropertyId+"), но выбранный объект уже изменился. Галерея текущего объекта не затронута.";photoNotice.style.display="block";return;}
  photoResults.innerHTML=result.assessments.map(item=>{const a=item.assessment;const pct=n=>Math.round(n*100)+"%";return '<article class="photo-card"><img src="'+esc(item.preview)+'" alt="'+esc(item.name)+'"><strong>'+esc(item.name)+'</strong><div class="photo-score">Общее качество: '+pct(a.qualityScore)+' · Привлекательность: '+pct(a.attractivenessScore??0)+'</div><p class="photo-feedback">'+esc(a.visualFeedback||"Нет дополнительных рекомендаций")+'</p><p class="photo-feedback">Свет: '+pct(a.brightnessScore)+' · Информативность: '+pct(a.informationScore??0)+' · Загруженность кадра: '+pct(a.clutterScore)+'</p><p class="photo-feedback">Сцена: '+esc(a.scene||"не определена")+' · Текст: '+(a.hasTextOverlay?"есть":"нет")+' · Водяной знак: '+(a.hasWatermark?"есть":"нет")+'</p><p class="photo-feedback">Сохранено: '+esc(item.mediaId)+'</p></article>'}).join("");
  photoNotice.textContent="Сохранено фотографий: "+result.assessments.length+" · объект: "+requestPropertyId;photoNotice.style.display="block";photoFiles.value="";document.getElementById("load-photo-library")?.click();
 }catch(err){if(isCurrentPropertyContext(requestPropertyId,requestContextSequence)){photoNotice.textContent=err.message;photoNotice.style.display="block"}}
 finally{photoButton.disabled=false;photoButton.textContent="Сохранить и оценить фотографии"}
});
}
const photoLibraryButton=document.getElementById("load-photo-library"),savePhotoOrder=document.getElementById("save-photo-order"),photoLibrary=document.getElementById("photo-library"),photoLibraryStatus=document.getElementById("photo-library-status");
let photoLibraryIds=[];
let photoLibraryLoadSequence=0;
if(photoLibraryButton&&savePhotoOrder&&photoLibrary&&photoLibraryStatus){
 const loadPhotoLibrary=async()=>{
  const propertyId=form.elements.namedItem("propertyId")?.value||"";
  const requestSequence=++photoLibraryLoadSequence;
  if(!propertyId){photoLibraryIds=[];photoLibraryStatus.textContent="Сначала выберите объект.";return}
  photoLibraryStatus.textContent="Загружаем сохранённую галерею…";
  try{
   const response=await fetch("/api/photo-library?propertyId="+encodeURIComponent(propertyId));
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить галерею");
   if(requestSequence!==photoLibraryLoadSequence||form.elements.namedItem("propertyId")?.value!==propertyId)return;
   photoLibraryIds=data.photos.map(p=>p.id);
   document.dispatchEvent(new CustomEvent("content-studio:photos-loaded",{detail:{count:data.photos.length,cover:data.photos.some(p=>p.is_cover)}}));
   photoLibrary.innerHTML=data.photos.map((p,i)=>'<article class="photo-card" data-photo-id="'+esc(p.id)+'"><img src="'+esc(p.url)+'" alt="'+esc(p.original_name||"Фото объекта")+'"><strong>'+esc(p.original_name||"Фотография")+(p.is_cover?' · ОБЛОЖКА':'')+'</strong><p class="photo-feedback">Позиция: '+(i+1)+' · Качество: '+(p.quality_score==null?"—":Math.round(p.quality_score*100)+"%")+' · Сцена: '+esc(p.scene||"не определена")+'</p><div class="photo-upload"><button class="copy" type="button" data-cover="true" '+(p.is_cover?"disabled":"")+'>★ Обложка</button><button class="copy" type="button" data-move="up" '+(i===0?"disabled":"")+'>↑ Выше</button><button class="copy" type="button" data-move="down" '+(i===data.photos.length-1?"disabled":"")+'>↓ Ниже</button><button class="copy" type="button" data-delete="true">Удалить</button></div></article>').join("");
   savePhotoOrder.disabled=data.photos.length<2;
   photoLibraryStatus.textContent="В галерее сохранено фотографий: "+data.photos.length+". Измените порядок стрелками и сохраните его.";
  }catch(error){
   if(requestSequence===photoLibraryLoadSequence&&form.elements.namedItem("propertyId")?.value===propertyId)photoLibraryStatus.textContent=error.message;
  }
 };
 photoLibraryButton.addEventListener("click",loadPhotoLibrary);
 photoLibrary.addEventListener("click",async event=>{
  const action=event.target.closest("button[data-move],button[data-cover],button[data-delete]");
  if(!action)return;
  const card=action.closest("[data-photo-id]");if(!card)return;
  const propertyId=form.elements.namedItem("propertyId")?.value||"";
  const requestContextSequence=propertyContextSequence;
  if(!propertyId)return;
  if(action.dataset.cover){
   action.disabled=true;
   try{const response=await fetch("/api/photo-cover",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({propertyId,photoId:card.dataset.photoId})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось назначить обложку");if(!isCurrentPropertyContext(propertyId,requestContextSequence))return;await loadPhotoLibrary();if(isCurrentPropertyContext(propertyId,requestContextSequence))photoLibraryStatus.textContent="Обложка сохранена.";}catch(error){if(isCurrentPropertyContext(propertyId,requestContextSequence)){photoLibraryStatus.textContent=error.message;action.disabled=false;}}
   return;
  }
  if(action.dataset.delete){
   if(!confirm("Удалить эту фотографию из галереи?"))return;
   action.disabled=true;
   try{const response=await fetch("/api/photo-delete",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({propertyId,photoId:card.dataset.photoId})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось удалить фотографию");if(!isCurrentPropertyContext(propertyId,requestContextSequence))return;card.remove();await loadPhotoLibrary();if(isCurrentPropertyContext(propertyId,requestContextSequence))photoLibraryStatus.textContent="Фотография удалена.";}catch(error){if(isCurrentPropertyContext(propertyId,requestContextSequence)){photoLibraryStatus.textContent=error.message;action.disabled=false;}}
   return;
  }
  const sibling=action.dataset.move==="up"?card.previousElementSibling:card.nextElementSibling;
  if(!sibling)return;
  if(action.dataset.move==="up")photoLibrary.insertBefore(card,sibling);else photoLibrary.insertBefore(sibling,card);
  savePhotoOrder.disabled=false;
  Array.from(photoLibrary.children).forEach((el,i)=>{const p=el.querySelector(".photo-feedback");if(p)p.textContent=p.textContent.replace(/Позиция: \\d+/,"Позиция: "+(i+1));});
 });
 savePhotoOrder.addEventListener("click",async()=>{
  const propertyId=form.elements.namedItem("propertyId")?.value||"";
  const requestContextSequence=propertyContextSequence;
  const photoIds=Array.from(photoLibrary.querySelectorAll("[data-photo-id]")).map(el=>el.dataset.photoId);
  if(!propertyId)return;
  try{const response=await fetch("/api/photo-reorder",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({propertyId,photoIds})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить порядок");if(!isCurrentPropertyContext(propertyId,requestContextSequence))return;photoLibraryIds=photoIds;photoLibraryStatus.textContent="Порядок фотографий сохранён.";savePhotoOrder.disabled=true;}catch(error){if(isCurrentPropertyContext(propertyId,requestContextSequence))photoLibraryStatus.textContent=error.message;}
 });
}
const savedObjects=document.getElementById("saved-objects"),loadHistory=document.getElementById("load-history"),historyStatus=document.getElementById("history-status");
const comparePanel=document.getElementById("compare-panel"),compareA=document.getElementById("compare-a"),compareB=document.getElementById("compare-b"),compareNow=document.getElementById("compare-now"),compareOutput=document.getElementById("compare-output");
const assignmentPanel=document.getElementById("assignment-panel"),assignmentListing=document.getElementById("assignment-listing"),assignmentStatus=document.getElementById("assignment-status"),assignmentPerformance=document.getElementById("assignment-performance");
const financialCenterRefresh=document.getElementById("refresh-financial-center"),financialCenterStatus=document.getElementById("financial-center-status"),financialCenterMetrics=document.getElementById("financial-center-metrics"),financialCenterDetails=document.getElementById("financial-center-details"),financialCenterMarginal=document.getElementById("financial-center-marginal"),financialCenterTrends=document.getElementById("financial-center-trends"),financialCenterUpdated=document.getElementById("financial-center-updated");
let activeHistory=[];
const labels={FACT_FIRST:"ФАКТЫ НА ПЕРВОМ МЕСТЕ",LIFESTYLE:"ОБРАЗ ЖИЗНИ",INVESTMENT:"ИНВЕСТИЦИОННЫЙ УГОЛ"};
const statusLabels={PASSED:"ПРОВЕРКУ ПРОШЁЛ",REVIEW:"НУЖНА ПРОВЕРКА",PENDING:"ОЖИДАЕТ ПРОВЕРКИ",BLOCKED:"ЗАБЛОКИРОВАН"};
const statusExplanations={PASSED:"Автоматические проверки не нашли блокирующих проблем. Перед публикацией всё равно нужна финальная проверка сотрудника.",REVIEW:"Есть замечания или неподтверждённые формулировки. Проверьте перечисленные ниже пункты и исправьте текст при необходимости.",PENDING:"Для окончательного вывода не хватает подтверждения отдельных данных.",BLOCKED:"Обнаружена проблема, препятствующая использованию варианта. Сначала устраните блокирующие замечания."};
const severityLabels={BLOCK:"БЛОКИРУЕТ",REVIEW:"ПРОВЕРИТЬ",INFO:"ЗАМЕЧАНИЕ"};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}


function rubles(kopecks){return new Intl.NumberFormat("ru-RU",{style:"currency",currency:"RUB",maximumFractionDigits:0}).format(kopecks/100)}
function metricCard(label,value,detail=""){return '<article class="photo-card"><div class="muted">'+esc(label)+'</div><strong>'+esc(value)+'</strong>'+(detail?'<div class="photo-feedback">'+esc(detail)+'</div>':"")+'</article>'}
async function refreshFinancialCenter(){
  financialCenterRefresh.disabled=true;financialCenterStatus.textContent="Загружаем последний ежедневный отчёт…";
  try{
    const response=await fetch("/api/financial-center/latest",{cache:"no-store"}),data=await response.json();
    if(!response.ok)throw new Error(data.error||"Не удалось загрузить отчёт");
    const center=data.agencyFinancialCenter||{},coverage=center.coverage||{},forecast=data.promotionBudgetForecast||{},spend=data.promotionSpendReconciliation||{};
    financialCenterStatus.textContent=center.status==="FULL_PORTFOLIO"?"Полнота портфельной экономики подтверждена по данным этого отчёта.":center.status==="PARTIAL_PORTFOLIO"?"Частичный отчёт: портфельные CPQL/ROMI скрыты там, где не хватает покрытия.":"Недостаточно данных для портфельной оценки.";
    financialCenterMetrics.innerHTML=[
      metricCard("Наблюдаемые расходы",rubles(center.observedSpendKopecks||0),coverage.listingsWithSpend+" из "+coverage.listings+" объявлений с расходами"),
      metricCard("События квалификации",String(center.observedQualifiedLeads??"—"),coverage.listingsWithQualifiedLeadCount+" из "+coverage.listings+" объявлений · по дате статуса CRM"),
      metricCard("Операционная стоимость квалификации",center.qualifiedLeadCostKopecks===undefined?"Недостаточно данных":rubles(center.qualifiedLeadCostKopecks),"Расходы периода / события QUALIFIED того же периода; не когортная атрибуция к CONTACT."),
      metricCard("Маржа по сделкам",center.attributedMarginKopecks===undefined?"Недостаточно данных":rubles(center.attributedMarginKopecks)),
      metricCard("Чистый вклад после Avito",center.netContributionAfterAvitoSpendKopecks===undefined?"Недостаточно данных":rubles(center.netContributionAfterAvitoSpendKopecks)),
      metricCard("ROMI",center.romi===undefined?"Недостаточно данных":(center.romi*100).toFixed(1)+"%")
    ].join("");
    financialCenterDetails.innerHTML=[
      metricCard("Сверка расходов Avito",spend.status||"Нет данных",spend.avitoPromoSpendKopecks===undefined?"Полный расход аккаунта не подтверждён":"Avito Stats: "+rubles(spend.avitoPromoSpendKopecks)),
      metricCard("Расход по журналу агента",spend.agentNetCommittedSpendKopecks===undefined?"—":rubles(spend.agentNetCommittedSpendKopecks),"Резервы отдельно: "+rubles(spend.outstandingReservationsKopecks||0)),
      metricCard("Неразобранная разница",spend.unmatchedAvitoSpendKopecks===undefined?"Не рассчитана":rubles(spend.unmatchedAvitoSpendKopecks),"Не классифицируется автоматически как ручная покупка"),
      metricCard("Прогноз месячного темпа",forecast.projectedMonthlySpendKopecks===undefined?"Недостаточно данных":rubles(forecast.projectedMonthlySpendKopecks),forecast.status||"Нет прогноза"),
      metricCard("Месячный лимит",forecast.monthlyCapKopecks===undefined?"Не настроен":rubles(forecast.monthlyCapKopecks),forecast.projectedCapUtilization===undefined?"Доля лимита неизвестна":(forecast.projectedCapUtilization*100).toFixed(1)+"% прогнозного использования"),
      metricCard("Отклонение от лимита",forecast.projectedOverCapKopecks===undefined?"Не рассчитано":rubles(forecast.projectedOverCapKopecks))
    ].join("");
    const trend=data.dailyListingTrend||{};
    const trendSignals=Array.isArray(trend.signals)?trend.signals:[];
    const trendDirection={WORSENING:"Ухудшение",IMPROVING:"Улучшение",STABLE:"Без существенных изменений"};
    const rankedTrendSignals=[...trendSignals].sort((a,b)=>
      (a.direction==="WORSENING"?0:1)-(b.direction==="WORSENING"?0:1)
      ||Math.abs(b.relativeChange)-Math.abs(a.relativeChange));
    const trendCards=rankedTrendSignals.slice(0,12).map(signal=>{
      const metric=signal.metric==="CPQL"?"Стоимость квалифицированного лида · CONTACT-когорта"
        :signal.metric==="QUALIFIED_LEAD_COUNT"?"Квалифицированные лиды · CONTACT-когорта"
        :signal.metric==="CONTACT_TO_QUALIFIED_RATE"?"CONTACT → QUALIFIED"
        :signal.metric==="CONTACT_TO_VIEWING_RATE"?"CONTACT → VIEWING"
        :signal.metric==="CONTACT_TO_RESERVATION_RATE"?"CONTACT → RESERVATION"
        :signal.metric==="CONTACT_TO_DEAL_RATE"?"CONTACT → DEAL"
        :signal.metric==="CONTACT_TO_LOST_EVENT_RATE"?"CONTACT → LOST (событие)"
        :signal.metric==="VIEW_TO_CONTACT_RATE"?"Конверсия просмотров в контакты":"Чистый вклад на рубль";
      const format=value=>signal.metric==="CPQL"?rubles(value):signal.metric==="QUALIFIED_LEAD_COUNT"?String(value):signal.metric==="VIEW_TO_CONTACT_RATE"?(value*100).toFixed(2)+"%":(value*100).toFixed(1)+"%";
      const periods=signal.previousPeriod&&signal.recentPeriod
        ? "Периоды: "+signal.previousPeriod.from.slice(0,10)+"—"+signal.previousPeriod.to.slice(0,10)+" → "+signal.recentPeriod.from.slice(0,10)+"—"+signal.recentPeriod.to.slice(0,10)
        : "";
      return metricCard(metric+" · "+trendDirection[signal.direction],format(signal.previousValue)+" → "+format(signal.recentValue),
        "Объявление "+signal.listingId+" · изменение "+(signal.relativeChange*100).toFixed(1)+"% · "+signal.evidence+" · "+periods);
    });
    trendCards.unshift(metricCard("Дневные наблюдения",String((trend.observations||[]).length),
      "Точные UTC-дни: "+(trend.coverage?.exactDailyWindows??0)+" · полные CRM-когорты: "+(trend.coverage?.qualifiedLeadCompleteListingDays??0)+" · созревшие финансовые когорты: "+(trend.coverage?.maturedFinancialDays??0)));
    trendCards.unshift(metricCard("Окно созревания CRM-когорты",String(trend.cohortMaturationDays??90)+" дней",
      "Сравниваются только CONTACT-когорты с одинаковым полным периодом наблюдения; свежие обращения не занижают конверсию из-за нехватки времени."));
    const latestCohortByListing=new Map();
    for(const row of (trend.observations||[])){
      if(row.qualifiedLeadCoverage!=="COMPLETE"||row.crmContacts===undefined)continue;
      const prior=latestCohortByListing.get(row.listingId);
      if(!prior||row.day>prior.day)latestCohortByListing.set(row.listingId,row);
    }
    for(const [listingId,row] of [...latestCohortByListing.entries()].slice(0,6)){
      trendCards.push(metricCard("Когорта "+row.day.slice(0,10),
        "Контакты "+row.crmContacts+" → квалификация "+(row.qualifiedLeads??0),
        "Объявление "+listingId+" · просмотры "+(row.viewings??0)+" · брони "+(row.reservations??0)+" · сделки "+(row.deals??0)+" · потери "+(row.lost??0)+" · по исходным CONTACT за первые "+(trend.cohortMaturationDays??90)+" дней"));
    }
    if(!trendSignals.length)trendCards.push(metricCard("Статус динамики","Недостаточно данных",
      (trend.limitations||[]).join("; ")||"Нужны точные суточные окна Avito и полные CRM watermarks."));
    trendCards.push(metricCard("Область выводов","Только уровень объявления",
      "Когортные этапы считаются по явной ссылке на исходный CONTACT. Непривязанные события блокируют полноту. Исторический состав портфеля пока не подтверждён; финансовые сигналы запаздывают на 90 дней и не доказывают причинный эффект."));
    financialCenterTrends.innerHTML=trendCards.join("");
    const portfolio=data.promotionPortfolio||null;
    if(!portfolio){
      financialCenterMarginal.innerHTML=metricCard("Статус","Нет решения по перераспределению","Для анализа нужны подтверждённые причинные dose-response кривые и включённый теневой контур.");
    }else{
      const cuts=Array.isArray(portfolio.cuts)?portfolio.cuts:[];
      const additions=Array.isArray(portfolio.additions)?portfolio.additions:[];
      const evidence=Array.isArray(portfolio.doseEvidence)?portfolio.doseEvidence:[];
      const decisions=[
        ...cuts.map(row=>metricCard("Сокращение · "+row.listingId,rubles(row.reduceSpendKopecks),"Предельный ROMI: "+(row.marginalRomI*100).toFixed(1)+"% · только валидированный сегмент")),
        ...additions.map(row=>metricCard("Добавление · "+row.listingId,rubles(row.additionalSpendKopecks),"Скорректированный предельный ROMI: "+(row.confidenceAdjustedMarginalRomI*100).toFixed(1)+"% · ожидаемая маржа: "+rubles(row.expectedAdditionalMarginKopecks))),
        metricCard("Дозовые эксперименты",String(evidence.length),evidence.map(row=>row.status+" · "+row.observations+" наблюдений").join("; ")||"Нет подтверждённых наблюдений")
      ];
      if(!cuts.length&&!additions.length)decisions.unshift(metricCard("Решение","Без перераспределения","Нет сегмента с достаточным причинным подтверждением для изменения бюджета."));
      financialCenterMarginal.innerHTML=decisions.join("")+metricCard("Исполнение",portfolio.executionBlocked?"Заблокировано":"Требует штатного approval","Панель только показывает решение; покупка продвижения отсюда не запускается.");
    }
    const limitations=[...(center.limitations||[]),...(forecast.limitations||[])];
    if(limitations.length)financialCenterStatus.textContent+=" Ограничения: "+limitations.join(", ");
    financialCenterUpdated.textContent="Отчёт: "+new Date(data.startedAt).toLocaleString("ru-RU")+" · запуск "+data.runStatus;
  }catch(error){
    financialCenterStatus.textContent=error.message;
    financialCenterMetrics.innerHTML="";financialCenterDetails.innerHTML="";financialCenterMarginal.innerHTML="";financialCenterTrends.innerHTML="";
  }finally{financialCenterRefresh.disabled=false}
}
financialCenterRefresh.addEventListener("click",refreshFinancialCenter);
const titleExperimentList=document.getElementById("title-experiment-list"),titleExperimentDetail=document.getElementById("title-experiment-detail"),titleExperimentStatus=document.getElementById("title-experiment-status");
const titleExperimentId=document.getElementById("title-experiment-id"),titleExperimentSeed=document.getElementById("title-experiment-seed"),titleExperimentCandidates=document.getElementById("title-experiment-candidates"),titleExperimentMetrics=document.getElementById("title-experiment-metrics");
const titleExperimentCreate=document.getElementById("title-experiment-create"),titleExperimentRefresh=document.getElementById("title-experiment-refresh"),titleExperimentEvaluate=document.getElementById("title-experiment-evaluate");
let selectedTitleExperimentId="";
async function refreshTitleExperiments(){
 titleExperimentRefresh.disabled=true;
 try{const r=await fetch("/api/title-experiments",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить эксперименты");
  titleExperimentList.innerHTML=(d.experiments||[]).map(e=>'<article class="photo-card"><strong>'+esc(e.id)+'</strong><p class="photo-feedback">Статус: '+esc(e.status)+' · пар: '+e.plan.matchedPairs+' · объявлений: '+e.plan.assignments.length+'</p><p class="photo-feedback">Создан: '+esc(new Date(e.plannedAt).toLocaleString("ru-RU"))+'</p><button class="copy" type="button" data-open-title-experiment="'+esc(e.id)+'">Открыть</button></article>').join("")||'<p class="muted">Сохранённых экспериментов пока нет.</p>';
  titleExperimentList.querySelectorAll("[data-open-title-experiment]").forEach(b=>b.addEventListener("click",()=>loadTitleExperiment(b.dataset.openTitleExperiment)));
  titleExperimentStatus.textContent="Экспериментов: "+(d.experiments||[]).length;
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentRefresh.disabled=false;}
}
async function loadTitleExperiment(id){
 try{const r=await fetch("/api/title-experiments/"+encodeURIComponent(id),{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось открыть эксперимент");
  selectedTitleExperimentId=id;const e=d.experiment,activation=new Map((d.activations||[]).map(a=>[a.listingId,a]));
  const rows=e.plan.assignments.map(a=>{const actual=activation.get(a.listingId),confirmed=actual&&actual.contentVersionId===a.contentVersionId&&actual.assignedAt;return '<tr><td>'+esc(a.arm)+'</td><td>'+esc(a.listingId)+'</td><td>'+esc(a.title)+'</td><td>'+esc(a.contentVersionId)+'</td><td>'+(confirmed?'Подтверждено · '+esc(new Date(actual.assignedAt).toLocaleString("ru-RU")):'Не применено / не зафиксировано')+'</td></tr>';}).join("");
  titleExperimentDetail.innerHTML='<article class="photo-card"><h3>'+esc(e.id)+' · '+esc(e.status)+'</h3><p class="photo-feedback">Сопоставимых пар: '+e.plan.matchedPairs+' · исключено: '+e.plan.excludedListingIds.length+' · seed: '+esc(e.seed)+'</p><p class="photo-feedback">Перед запуском проверьте заголовки, вручную примените каждый назначенный вариант на Avito и зафиксируйте его в истории Content Studio. Все активные версии должны совпасть с планом.</p>'+(e.status==="PLANNED"?'<button class="primary" id="title-experiment-start" type="button">Проверить назначения и запустить</button>':"")+(e.evaluation?'<p class="photo-feedback">Последняя оценка: '+esc(e.evaluation.status)+' · CTR lift: '+(e.evaluation.ctrLiftPercentagePoints===null?"н/д":e.evaluation.ctrLiftPercentagePoints.toFixed(2)+" п.п.")+'</p><ul>'+e.evaluation.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':"")+'<details open><summary>Назначения по объявлениям</summary><table><thead><tr><th>Группа</th><th>Объявление</th><th>Заголовок</th><th>Версия</th><th>Активация</th></tr></thead><tbody>'+rows+'</tbody></table></details><details><summary>История событий</summary><ul>'+(d.events||[]).map(v=>'<li>'+esc(v.eventType)+' · '+esc(new Date(v.occurredAt).toLocaleString("ru-RU"))+'</li>').join("")+'</ul></details></article>';
  const start=document.getElementById("title-experiment-start");if(start)start.addEventListener("click",async()=>{start.disabled=true;try{const sr=await fetch("/api/title-experiments/"+encodeURIComponent(id)+"/start",{method:"POST"}),sd=await sr.json();if(!sr.ok)throw new Error(sd.error||"Не удалось запустить");titleExperimentStatus.textContent="Эксперимент запущен после проверки активных версий.";await refreshTitleExperiments();await loadTitleExperiment(id);}catch(err){titleExperimentStatus.textContent=err.message;start.disabled=false;}});
 }catch(e){titleExperimentDetail.textContent=e.message;}
}
titleExperimentRefresh.addEventListener("click",refreshTitleExperiments);
titleExperimentCreate.addEventListener("click",async()=>{
 titleExperimentCreate.disabled=true;try{const candidates=JSON.parse(titleExperimentCandidates.value);if(!Array.isArray(candidates))throw new Error("Кандидаты должны быть JSON-массивом");
  const r=await fetch("/api/title-experiments/plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({experimentId:titleExperimentId.value.trim(),seed:titleExperimentSeed.value.trim(),candidates})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось создать план");titleExperimentStatus.textContent="План сохранён. Теперь проверьте и примените назначения.";await refreshTitleExperiments();await loadTitleExperiment(d.experiment.id);
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentCreate.disabled=false;}
});
titleExperimentEvaluate.addEventListener("click",async()=>{
 if(!selectedTitleExperimentId){titleExperimentStatus.textContent="Сначала откройте эксперимент.";return;}
 titleExperimentEvaluate.disabled=true;try{const metrics=JSON.parse(titleExperimentMetrics.value);if(!Array.isArray(metrics))throw new Error("Метрики должны быть JSON-массивом");
  const r=await fetch("/api/title-experiments/"+encodeURIComponent(selectedTitleExperimentId)+"/evaluate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({metrics})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось оценить эксперимент");titleExperimentStatus.textContent="Результат: "+d.evaluation.status;await refreshTitleExperiments();await loadTitleExperiment(selectedTitleExperimentId);
 }catch(e){titleExperimentStatus.textContent=e.message;}finally{titleExperimentEvaluate.disabled=false;}
});
const descriptionExperimentId=document.getElementById("description-experiment-id"),descriptionExperimentSeed=document.getElementById("description-experiment-seed"),descriptionExperimentCandidates=document.getElementById("description-experiment-candidates");
const descriptionExperimentCreate=document.getElementById("description-experiment-create"),descriptionExperimentRefresh=document.getElementById("description-experiment-refresh"),descriptionExperimentStatus=document.getElementById("description-experiment-status"),descriptionExperimentList=document.getElementById("description-experiment-list"),descriptionExperimentDetail=document.getElementById("description-experiment-detail");
const descriptionExperimentSnapshots=document.getElementById("description-experiment-snapshots"),descriptionExperimentEvaluate=document.getElementById("description-experiment-evaluate"),descriptionExperimentEvaluation=document.getElementById("description-experiment-evaluation");
const descriptionExperimentHistory=document.getElementById("description-experiment-history");
const metricArtifactFile=document.getElementById("description-metric-artifact-file"),metricArtifactUpload=document.getElementById("description-metric-artifact-upload"),metricArtifactStatus=document.getElementById("description-metric-artifact-status");
metricArtifactUpload.addEventListener("click",async()=>{
 const file=metricArtifactFile.files?.[0];if(!file){metricArtifactStatus.textContent="Выберите CSV-файл.";return;}
 metricArtifactUpload.disabled=true;metricArtifactStatus.textContent="Проверяем и сохраняем файл…";
 try{
  const response=await fetch("/api/description-metric-artifacts",{method:"POST",headers:{"Content-Type":"text/csv","X-File-Name":encodeURIComponent(file.name)},body:file});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить файл");
  const snippet=JSON.stringify({artifactReference:data.artifact.id,artifactSha256:data.artifact.sha256,recordLocator:"строка/запись в CSV"});
  metricArtifactStatus.textContent="Файл сохранён. SHA-256 вычислен сервером. Используйте sourceEvidence: "+snippet+"; bytes: "+data.artifact.byteSize+"; файл: "+data.artifact.fileName;
 }catch(error){metricArtifactStatus.textContent=error.message;}finally{metricArtifactUpload.disabled=false;}
});

let selectedDescriptionExperimentId="";
async function refreshDescriptionExperiments(){
 descriptionExperimentRefresh.disabled=true;
 try{const r=await fetch("/api/description-experiments",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить эксперименты");
  descriptionExperimentList.innerHTML=(d.experiments||[]).map(e=>'<article class="photo-card"><strong>'+esc(e.id)+'</strong><p class="photo-feedback">Статус: '+esc(e.status)+' · пар: '+e.plan.matchedPairs+' · объявлений: '+e.plan.assignments.length+'</p><p class="photo-feedback">Создан: '+esc(new Date(e.plannedAt).toLocaleString("ru-RU"))+'</p><button class="copy" type="button" data-open-description-experiment="'+esc(e.id)+'">Открыть</button></article>').join("")||'<p class="muted">Сохранённых экспериментов пока нет.</p>';
  descriptionExperimentList.querySelectorAll("[data-open-description-experiment]").forEach(b=>b.addEventListener("click",()=>loadDescriptionExperiment(b.dataset.openDescriptionExperiment)));
  descriptionExperimentStatus.textContent="Экспериментов: "+(d.experiments||[]).length;
 }catch(e){descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentRefresh.disabled=false;}
}
async function loadDescriptionEvaluationHistory(id){
 try{
  const r=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/evaluations",{cache:"no-store"}),d=await r.json();
  if(!r.ok)throw new Error(d.error||"Не удалось загрузить историю оценок");
  const rows=d.history||[];
  descriptionExperimentHistory.innerHTML=rows.map(h=>{const e=h.result,fmt=v=>v===null||v===undefined?"н/д":(v*100).toFixed(2)+"%";
   return '<article class="photo-card"><strong>'+esc(e.status)+' · '+esc(new Date(h.evaluatedAt).toLocaleString("ru-RU"))+'</strong><p class="photo-feedback">Снимков: '+h.snapshotCount+' · целостность: '+esc(h.integrity)+' · SHA-256: '+esc(h.inputSha256)+'</p><p class="photo-feedback">CONTROL: '+e.control.listings+' объявлений · '+e.control.views+' просмотров · '+e.control.contacts+' контактов · '+fmt(e.control.rate)+' · qualified leads: '+(e.control.qualifiedLeads??"н/д")+'</p><p class="photo-feedback">VARIANT: '+e.variant.listings+' объявлений · '+e.variant.views+' просмотров · '+e.variant.contacts+' контактов · '+fmt(e.variant.rate)+' · qualified leads: '+(e.variant.qualifiedLeads??"н/д")+'</p><p class="photo-feedback">Пар: '+e.matchedPairs+' · средняя разница: '+(e.meanPairedLiftPercentagePoints===null?"н/д":e.meanPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · медианная: '+(e.medianPairedLiftPercentagePoints===null?"н/д":e.medianPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · причинность: '+esc(e.causalConclusion)+' · происхождение: '+esc(e.sourceProvenance?.classification??"н/д")+' · аутентифицирован: НЕТ · причина: '+esc((e.reasons||[]).join("; ")||"нет") +'</p><details><summary>Ограничения и снимки источника ('+h.snapshots.length+')</summary><ul>'+e.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:11px">'+esc(JSON.stringify(h.snapshots,null,2))+'</pre></details><p class="photo-feedback">Запись неизменяема; SHA-256 относится к исходному массиву снимков.</p></article>';
  }).join("")||'<p class="muted">Для этого эксперимента ещё нет сохранённых оценок.</p>';
 }catch(e){descriptionExperimentHistory.innerHTML='<p class="muted">'+esc(e.message)+'</p>';}
}
async function loadDescriptionExperiment(id){
 try{const r=await fetch("/api/description-experiments/"+encodeURIComponent(id),{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось открыть эксперимент");
  selectedDescriptionExperimentId=id;const e=d.experiment,activation=new Map((d.activations||[]).map(a=>[a.listingId,a]));
  await loadDescriptionEvaluationHistory(id);
  const rows=e.plan.assignments.map(a=>{const actual=activation.get(a.listingId),confirmed=actual&&actual.contentVersionId===a.contentVersionId&&actual.assignedAt;return '<tr><td>'+esc(a.arm)+'</td><td>'+esc(a.listingId)+'</td><td>'+esc(a.contentVersionId)+'</td><td>'+(confirmed?'С '+esc(new Date(actual.assignedAt).toLocaleString("ru-RU"))+' · до '+esc(actual.endsAt?new Date(actual.endsAt).toLocaleString("ru-RU"):"настоящее время"):'Не применено / не зафиксировано')+'</td><td>'+(actual?.currentVersionMatches?'Совпадает':'Проверить назначение')+'</td></tr>';}).join("");
  const canStart=e.status==="PLANNED",canClose=e.status==="RUNNING"||e.status==="CONTAMINATED";
  descriptionExperimentDetail.innerHTML='<article class="photo-card"><h3>'+esc(e.id)+' · '+esc(e.status)+'</h3><p class="photo-feedback">Пар: '+e.plan.matchedPairs+' · исключено: '+e.plan.excludedListingIds.length+' · seed: '+esc(e.seed)+'</p><p class="photo-feedback">Фактический период: '+esc(e.startedAt?new Date(e.startedAt).toLocaleString("ru-RU"):"ещё не начат")+' — '+esc(e.closedAt?new Date(e.closedAt).toLocaleString("ru-RU"):"идёт / не начат")+'</p><p class="photo-feedback">Перед запуском примените вручную версии из плана и зафиксируйте каждую в Content Studio. Изменения цены, фотографий, продвижения и доступности обязательно регистрируйте: они загрязняют сравнение.</p>'+(canStart?'<button class="primary" id="description-experiment-start" type="button">Проверить назначения и запустить</button>':"")+(canClose?'<button class="copy" id="description-experiment-close" type="button">Закрыть период</button><div class="field" style="margin-top:12px"><label>Объявление с изменившимися условиями</label><select id="description-confounder-listing">'+e.plan.assignments.map(a=>'<option value="'+esc(a.listingId)+'">'+esc(a.listingId)+'</option>').join("")+'</select></div><div class="twocol"><div class="field"><label>Что изменилось</label><select id="description-confounder-type"><option value="PRICE">Цена</option><option value="PHOTOS">Фотографии</option><option value="PROMOTION">Продвижение</option><option value="AVAILABILITY">Доступность</option><option value="OTHER">Другое</option></select></div><div class="field"><label>Описание изменения</label><input id="description-confounder-details" maxlength="1000" placeholder="Например, цена снижена на 200 000 ₽"></div></div><button class="copy" id="description-confounder-save" type="button">Зафиксировать смешивающий фактор</button>':"")+'<details open><summary>Назначения и периоды использования</summary><table><thead><tr><th>Группа</th><th>Объявление</th><th>Версия</th><th>Период</th><th>Проверка</th></tr></thead><tbody>'+rows+'</tbody></table></details><details><summary>Исходные условия</summary><ul>'+e.plan.assignments.map(a=>'<li>'+esc(a.listingId)+' · '+esc(JSON.stringify(a.baseline))+'</li>').join("")+'</ul></details><details><summary>Журнал событий</summary><ul>'+(d.events||[]).map(v=>'<li>'+esc(v.eventType)+' · '+esc(v.listingId||"эксперимент")+' · '+esc(new Date(v.occurredAt).toLocaleString("ru-RU"))+' · '+esc(JSON.stringify(v.payload))+'</li>').join("")+'</ul></details></article>';
  const start=document.getElementById("description-experiment-start");if(start)start.addEventListener("click",async()=>{start.disabled=true;try{const sr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/start",{method:"POST"}),sd=await sr.json();if(!sr.ok)throw new Error(sd.error||"Не удалось запустить");descriptionExperimentStatus.textContent="Эксперимент запущен после сверки активных версий.";await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;start.disabled=false;}});
  const close=document.getElementById("description-experiment-close");if(close)close.addEventListener("click",async()=>{close.disabled=true;try{const cr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/close",{method:"POST"}),cd=await cr.json();if(!cr.ok)throw new Error(cd.error||"Не удалось закрыть период");await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;close.disabled=false;}});
  const save=document.getElementById("description-confounder-save");if(save)save.addEventListener("click",async()=>{save.disabled=true;try{const cr=await fetch("/api/description-experiments/"+encodeURIComponent(id)+"/confounders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId:document.getElementById("description-confounder-listing").value,type:document.getElementById("description-confounder-type").value,details:document.getElementById("description-confounder-details").value})}),cd=await cr.json();if(!cr.ok)throw new Error(cd.error||"Не удалось записать изменение");descriptionExperimentStatus.textContent="Изменение записано. Сравнение помечено как CONTAMINATED.";await refreshDescriptionExperiments();await loadDescriptionExperiment(id);}catch(err){descriptionExperimentStatus.textContent=err.message;save.disabled=false;}});
 }catch(e){descriptionExperimentDetail.textContent=e.message;}
}
descriptionExperimentEvaluate.addEventListener("click",async()=>{
 if(!selectedDescriptionExperimentId){descriptionExperimentStatus.textContent="Сначала откройте эксперимент.";return;}
 descriptionExperimentEvaluate.disabled=true;descriptionExperimentEvaluation.innerHTML="";
 try{const snapshots=JSON.parse(descriptionExperimentSnapshots.value);if(!Array.isArray(snapshots))throw new Error("Снимки метрик должны быть JSON-массивом");
  const r=await fetch("/api/description-experiments/"+encodeURIComponent(selectedDescriptionExperimentId)+"/evaluate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({snapshots})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось оценить эксперимент");
  const e=d.evaluation,fmt=v=>v===null||v===undefined?"н/д":(v*100).toFixed(2)+"%";
  descriptionExperimentEvaluation.innerHTML='<article class="photo-card"><strong>Результат: '+esc(e.status)+'</strong><p class="photo-feedback">Вывод о причинности: '+esc(e.causalConclusion)+' · метрика: просмотры → контакты · причина статуса: '+esc((e.reasons||[]).join("; ")||"нет") +'</p><div class="photo-grid"><div><b>Контроль</b><p class="photo-feedback">Объявлений: '+e.control.listings+' · просмотров: '+e.control.views+' · контактов: '+e.control.contacts+' · конверсия: '+fmt(e.control.rate)+' · квалифицированных лидов: '+(e.control.qualifiedLeads??"н/д")+'</p></div><div><b>Вариант</b><p class="photo-feedback">Объявлений: '+e.variant.listings+' · просмотров: '+e.variant.views+' · контактов: '+e.variant.contacts+' · конверсия: '+fmt(e.variant.rate)+' · квалифицированных лидов: '+(e.variant.qualifiedLeads??"н/д")+'</p></div></div><p class="photo-feedback">Происхождение метрик: '+esc(e.sourceProvenance.classification)+' · только ссылка: '+e.sourceProvenance.referenceOnlyCount+' · заявлен хеш файла: '+e.sourceProvenance.artifactHashDeclaredCount+' · байты файла проверены: '+e.sourceProvenance.artifactBytesVerifiedCount+' · источник аутентифицирован: НЕТ</p><p class="photo-feedback">Сопоставимых пар: '+e.matchedPairs+' · средняя парная разница: '+(e.meanPairedLiftPercentagePoints===null?"н/д":e.meanPairedLiftPercentagePoints.toFixed(2)+" п.п.")+' · медианная: '+(e.medianPairedLiftPercentagePoints===null?"н/д":e.medianPairedLiftPercentagePoints.toFixed(2)+" п.п.")+'</p><p class="photo-feedback">Это описательное наблюдение, не победитель и не доказательство причинного эффекта.</p><ul>'+e.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>';
  descriptionExperimentStatus.textContent="Оценка и исходные снимки сохранены в неизменяемой истории. Статус: "+e.status+".";await loadDescriptionEvaluationHistory(selectedDescriptionExperimentId);
 }catch(e){descriptionExperimentEvaluation.innerHTML='<article class="photo-card"><strong>NOT_EVALUABLE / ошибка проверки</strong><p class="photo-feedback">'+esc(e.message)+'</p></article>';descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentEvaluate.disabled=false;}
});
descriptionExperimentRefresh.addEventListener("click",refreshDescriptionExperiments);
descriptionExperimentCreate.addEventListener("click",async()=>{
 descriptionExperimentCreate.disabled=true;
 try{const candidates=JSON.parse(descriptionExperimentCandidates.value);if(!Array.isArray(candidates))throw new Error("Кандидаты должны быть JSON-массивом");
  const r=await fetch("/api/description-experiments/plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({experimentId:descriptionExperimentId.value.trim(),seed:descriptionExperimentSeed.value.trim(),candidates})});
  const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось создать план");descriptionExperimentStatus.textContent="План сохранён. Проверьте и вручную примените назначения.";await refreshDescriptionExperiments();await loadDescriptionExperiment(d.experiment.id);
 }catch(e){descriptionExperimentStatus.textContent=e.message;}finally{descriptionExperimentCreate.disabled=false;}
});
async function refreshObjects(){try{const r=await fetch("/api/objects");const d=await r.json();savedObjects.innerHTML='<option value="">Выберите сохранённый объект</option>'+(d.objects||[]).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.label)+' · '+o.versionsCount+' верс.</option>').join("");historyStatus.textContent=d.enabled?"История сохраняется автоматически. Выберите объект, чтобы открыть все версии.":"История отключена: настройте DATABASE_URL и примените миграции.";}catch{historyStatus.textContent="Не удалось загрузить историю объектов.";}}
function wireCardActions(){cards.querySelectorAll("[data-copy]").forEach(btn=>btn.addEventListener("click",()=>{const card=btn.closest(".result");navigator.clipboard.writeText(card.querySelector("input").value+"\n\n"+card.querySelector("textarea").value).then(()=>btn.textContent="Скопировано").catch(()=>btn.textContent="Не удалось скопировать");}));cards.querySelectorAll("[data-save]").forEach(btn=>btn.addEventListener("click",async()=>{const card=btn.closest(".result");btn.disabled=true;try{const r=await fetch("/api/versions/"+encodeURIComponent(card.dataset.versionId),{method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({title:card.querySelector("input").value,description:card.querySelector("textarea").value})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить");card.dataset.versionId=d.versionId;btn.textContent="Сохранено новой версией";card.querySelector(".verdict").textContent="REVIEW";}catch(e){btn.textContent=e.message;}finally{btn.disabled=false;}}));}
function wireGeneratedPrimarySelection(propertyId){
 cards.querySelectorAll("[data-select-primary]").forEach(btn=>btn.addEventListener("click",async()=>{
  const card=btn.closest(".result"),versionId=card?.dataset.versionId;
  if(!propertyId||!versionId){notice.textContent="Сначала сохраните вариант и выберите объект.";notice.style.display="block";return;}
  btn.disabled=true;btn.textContent="Сохраняем выбор…";
  try{
   const response=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/versions/"+encodeURIComponent(versionId)+"/select",{method:"POST",headers:{"X-CSRF-Token":authCsrf}});
   const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось выбрать основной вариант");
   cards.querySelectorAll("[data-select-primary]").forEach(other=>{other.disabled=false;other.textContent="Выбрать основным";});
   btn.textContent="Основной вариант выбран";btn.disabled=true;
   const selectedStatus=card.querySelector(".verdict")?.textContent||"";
   document.dispatchEvent(new CustomEvent("content-studio:primary-selected",{detail:{selected:true,status:statusLabels.PASSED===selectedStatus?"PASSED":statusLabels.REVIEW===selectedStatus?"REVIEW":statusLabels.BLOCKED===selectedStatus?"BLOCKED":statusLabels.PENDING===selectedStatus?"PENDING":selectedStatus}}));
   cards.querySelectorAll(".primary-choice").forEach(node=>node.remove());
   const mark=document.createElement("p");mark.className="photo-feedback primary-choice";mark.textContent="Этот вариант выбран основным для объекта.";card.append(mark);
   notice.textContent="Основной вариант сохранён в истории объекта. Публикация не выполнялась.";notice.style.display="block";
  }catch(error){btn.disabled=false;btn.textContent="Выбрать основным";notice.textContent=error.message;notice.style.display="block";}
 }));
}
function renderVersions(versions){activeHistory=versions;const selectedVersion=versions.find(v=>v.selected);readinessState.text=selectedVersion?{selected:true,status:selectedVersion.complianceStatus}:null;renderReadiness();cards.innerHTML=versions.map(v=>'<article class="result" data-version-id="'+esc(v.id)+'"><div class="result-top"><span class="angle">'+esc(v.angle||"СОХРАНЁННАЯ ВЕРСИЯ")+'</span><span class="verdict '+(v.selected?"":"review")+'">'+(v.selected?"ВЫБРАННЫЙ ВАРИАНТ":esc(v.complianceStatus))+'</span></div><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea><div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button><button class="copy" type="button" data-select>Выбрать основной</button><button class="copy" type="button" data-assign>Зафиксировать применение</button></div><div class="facts">Сохранено: '+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+'</div></article>').join("");comparePanel.style.display=versions.length>1?"block":"none";const opts=versions.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.angle||"Вариант")+" · "+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+(v.selected?" · выбран":"")+'</option>').join("");compareA.innerHTML=opts;compareB.innerHTML=opts;if(versions.length>1)compareB.selectedIndex=1;wireCardActions();wireAssignmentButtons();cards.querySelectorAll("[data-select]").forEach(btn=>btn.addEventListener("click",async()=>{const id=btn.closest(".result").dataset.versionId;btn.disabled=true;try{const r=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions/"+encodeURIComponent(id)+"/select",{method:"POST",headers:{"X-CSRF-Token":authCsrf}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось выбрать вариант");historyStatus.textContent="Основной вариант сохранён. После появления метрик его можно будет связать с результатами объявления.";const refreshed=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions");const data=await refreshed.json();renderVersions(data.versions||[]);}catch(e){notice.textContent=e.message;notice.style.display="block";}finally{btn.disabled=false;}}));}
function diffParts(a,b){let start=0;while(start<a.length&&start<b.length&&a[start]===b[start])start++;let endA=a.length,endB=b.length;while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}return {before:a.slice(start,endA),after:b.slice(start,endB),prefix:a.slice(0,start),suffix:a.slice(endA)};}
function compareVersions(){const a=activeHistory.find(v=>v.id===compareA.value),b=activeHistory.find(v=>v.id===compareB.value);if(!a||!b||a.id===b.id){compareOutput.innerHTML="<p>Выберите два разных варианта.</p>";return;}const fields=[["Заголовок",a.title,b.title],["Описание",a.description,b.description]];compareOutput.innerHTML=fields.map(([label,left,right])=>{const d=diffParts(left,right);return '<article class="photo-card"><strong>'+label+'</strong><p class="photo-feedback"><b>Общее:</b> '+esc(d.prefix)+(d.suffix?" … "+esc(d.suffix):"")+'</p><p class="photo-feedback"><span style="color:#a33d35">Удалено из A: '+esc(d.before||"—")+'</span></p><p class="photo-feedback"><span style="color:#28734a">Добавлено в B: '+esc(d.after||"—")+'</span></p></article>';}).join("");}
compareNow.addEventListener("click",compareVersions);

async function loadListingsForObject(propertyId){assignmentPanel.style.display="block";assignmentListing.innerHTML='<option value="">Загрузка объявлений…</option>';assignmentPerformance.innerHTML="";try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить объявления");assignmentListing.innerHTML='<option value="">Выберите объявление Avito</option>'+(d.listings||[]).map(l=>'<option value="'+esc(l.id)+'">'+esc(l.externalItemId?"ID "+l.externalItemId:"Без внешнего ID")+" · "+esc(l.state)+'</option>').join("");if(!d.listings?.length){assignmentStatus.textContent="У этого объекта пока нет записей объявлений Avito. После создания объявления оно появится здесь.";}else{assignmentStatus.textContent="Зафиксируйте версию после подтверждения её фактического размещения на Avito.";}}catch(e){assignmentListing.innerHTML='<option value="">Ошибка загрузки</option>';assignmentStatus.textContent=e.message;}}
function fmtMetric(value){return value===undefined||value===null?"нет данных":Number(value).toLocaleString("ru-RU");}
async function loadContentPerformance(){const listingId=assignmentListing.value;if(!listingId){assignmentPerformance.innerHTML="";return;}try{const r=await fetch("/api/listings/"+encodeURIComponent(listingId)+"/content-performance");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить результаты");const rows=d.assignments||[];assignmentPerformance.innerHTML=rows.map(a=>'<article class="photo-card"><strong>'+esc(a.title)+'</strong><p class="photo-feedback">Период: '+esc(new Date(a.startsAt).toLocaleString("ru-RU"))+' — '+esc(a.endsAt?new Date(a.endsAt).toLocaleString("ru-RU"):"сейчас")+'</p><p class="photo-feedback">Периодов статистики Avito: '+fmtMetric(a.eligibleMetricWindows)+' · исключено пограничных: '+fmtMetric(a.excludedBoundaryWindows)+'</p><p class="photo-feedback">Просмотры: '+fmtMetric(a.views)+' · контакты Avito: '+fmtMetric(a.contacts)+' · конверсия: '+(a.viewToContactRate===undefined?"недостаточно данных":(a.viewToContactRate*100).toFixed(2).replace(".",",")+"%")+'</p><p class="photo-feedback">Показы: '+fmtMetric(a.impressions)+' · расходы: '+(a.spendKopecks===undefined?"нет данных":(a.spendKopecks/100).toLocaleString("ru-RU")+" ₽")+'</p><p class="photo-feedback">CRM: '+(a.crmEvents===undefined?"данные не подключены":"контакты "+fmtMetric(a.crmContacts)+" · квалифицированные "+fmtMetric(a.qualifiedLeads)+" · ответы с замером "+fmtMetric(a.respondedContacts)+(a.avgFirstResponseSeconds===undefined?"":" · среднее время ответа "+Math.round(a.avgFirstResponseSeconds/60)+" мин")+(a.responseCoverage===undefined?"":" · покрытие "+(a.responseCoverage*100).toFixed(0)+"%"))+'</p></article>').join("")||'<p class="muted">Для этого объявления ещё нет зафиксированных периодов контента.</p>';}catch(e){assignmentStatus.textContent=e.message;}}
assignmentListing.addEventListener("change",loadContentPerformance);
function wireAssignmentButtons(){cards.querySelectorAll("[data-assign]").forEach(btn=>btn.addEventListener("click",async()=>{const propertyId=savedObjects.value,listingId=assignmentListing.value,versionId=btn.closest(".result").dataset.versionId;if(!propertyId||!listingId){assignmentStatus.textContent="Сначала выберите сохранённый объект и объявление Avito.";return;}btn.disabled=true;try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings/"+encodeURIComponent(listingId)+"/versions/"+encodeURIComponent(versionId)+"/assign",{method:"POST",headers:{"X-CSRF-Token":authCsrf}});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось зафиксировать версию");assignmentStatus.textContent=d.alreadyActive?"Эта версия уже отмечена как действующая.":"Зафиксировано начало использования версии: "+new Date(d.startsAt).toLocaleString("ru-RU")+". Само объявление на Avito не изменялось.";await loadContentPerformance();}catch(e){assignmentStatus.textContent=e.message;}finally{btn.disabled=false;}}));}

const competitorForm=document.getElementById("competitor-form"),competitorSubmit=document.getElementById("competitor-submit"),competitorStatus=document.getElementById("competitor-status"),competitorList=document.getElementById("competitor-list");
const competitorPhotoFiles=document.getElementById("competitor-photo-files");
const competitorReportButton=document.getElementById("competitor-report-button"),competitorReport=document.getElementById("competitor-report");
competitorReportButton.addEventListener("click",async()=>{competitorReportButton.disabled=true;competitorReportButton.textContent="Анализируем…";competitorReport.textContent="Формируем сопоставимые группы…";try{const r=await fetch("/api/competitors/report");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сформировать отчёт");if(!d.cohorts.length&&!(d.marketContent||[]).length&&!(d.titlePerformance||[]).length&&!(d.visualPatterns||[]).length){competitorReport.innerHTML='<p class="muted">Пока нет достаточных данных. Добавьте объявления с городом, типом недвижимости и количеством комнат.</p>';return;}competitorReport.innerHTML=(d.visualRowsTruncated?'<p class="photo-feedback">Внимание: в отчёт вошли последние 5000 фотографий; выборка может быть неполной.</p>':'')+d.cohorts.map(c=>{const i=c.insight;const labels={strong:"выше медианы",weak:"ниже медианы",unknown:"нет данных"};return '<article class="photo-card"><h3>'+esc(i.segment)+'</h3><p class="photo-feedback">В выборке: '+i.sampleSize+' · уверенность: '+(i.confidence==="moderate"?"умеренная":"низкая")+'</p><p class="photo-feedback">Видимость: '+i.assessed.filter(x=>x.visibility==="strong").length+' сильных · '+i.assessed.filter(x=>x.visibility==="weak").length+' слабых · '+i.assessed.filter(x=>x.visibility==="unknown").length+' без замера</p><p class="photo-feedback">Популярность: '+(i.assessed.some(x=>x.popularity!=="unknown")?"есть подтверждённые данные просмотров":"данных о просмотрах нет") +'</p><p class="photo-feedback">Конверсия: '+(i.assessed.some(x=>x.conversionRate!==null)?"доступна только для объявлений с подтверждёнными просмотрами и контактами":"не рассчитывается — метрики не предоставлены") +'</p><strong>Рекомендации для проверки</strong><ul>'+i.recommendations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Ограничения</strong><ul>'+i.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><details><summary>Оценки объявлений в группе</summary>'+i.assessed.map(a=>'<p class="photo-feedback">ID '+esc(a.id)+' · видимость: '+labels[a.visibility]+' · популярность: '+labels[a.popularity]+' · '+(a.conversionRate===null?"конверсия неизвестна":"контакты/просмотры: "+(a.conversionRate*100).toFixed(2)+"%") +'</p>').join("")+'</details></article>';}).join("")+(d.marketContent||[]).map(m=>'<article class="photo-card"><h3>Паттерны описаний · '+esc(m.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+m.uniqueListings+' · заголовки доступны: '+m.titleAvailableListings+' · описания доступны: '+m.descriptionAvailableListings+' · статус: '+(m.evidence==="REPEATED_OBSERVATION"?"повторяющиеся наблюдения":"данных недостаточно")+'</p><p class="photo-feedback">Когорта: '+esc(m.cohortDimensions.city)+' · '+esc(m.cohortDimensions.propertyType)+' · '+m.cohortDimensions.rooms+' комн. · район: '+esc(m.cohortDimensions.district)+' · площадь: '+esc(m.cohortDimensions.areaBand)+' · цена/м²: '+esc(m.cohortDimensions.pricePerSqmBand)+' · запрос: '+esc(m.cohortDimensions.searchQuery)+'</p><p class="photo-feedback">Период наблюдений: '+(m.observationPeriod.start?new Date(m.observationPeriod.start).toLocaleDateString("ru-RU"):"неизвестен")+' — '+(m.observationPeriod.end?new Date(m.observationPeriod.end).toLocaleDateString("ru-RU"):"неизвестен")+' · '+(m.observationPeriod.aligned?"сопоставимый (до 30 дней)":"не подтверждён / более 30 дней")+'</p><strong>Конструкции заголовков</strong><ul>'+m.titlePatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Структура и приёмы описаний</strong><ul>'+m.descriptionPatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Качество аргументации · эвристическая оценка</strong><p class="photo-feedback">Оценено описаний: '+m.descriptionQuality.assessedListings+' · статус: '+(m.descriptionQuality.evidence==="REPEATED_OBSERVATION"?"достаточная выборка для повторяющихся текстовых сигналов":"данных недостаточно")+'</p><p class="photo-feedback">Конкретика: высокая '+m.descriptionQuality.specificity.high+' · средняя '+m.descriptionQuality.specificity.medium+' · низкая '+m.descriptionQuality.specificity.low+'.</p><p class="photo-feedback">Связка характеристики с практической ценностью в одном предложении: '+m.descriptionQuality.argumentation.factToValueBridge+' · польза без конкретной опоры: '+m.descriptionQuality.argumentation.benefitWithoutConcreteAnchor+' · не обнаружена: '+m.descriptionQuality.argumentation.notDetected+'.</p><p class="photo-feedback">CTA: конкретный '+m.descriptionQuality.cta.specific+' · общий '+m.descriptionQuality.cta.generic+' · отсутствует '+m.descriptionQuality.cta.missing+'. Маркеры общих оценочных обещаний: '+m.descriptionQuality.genericClaimMarkers+'.</p><p class="photo-feedback">Метод: '+esc(m.descriptionQuality.method)+'. Достоверность фактов конкурента: '+esc(m.descriptionQuality.factualTruthfulness)+'.</p><ul>'+m.descriptionQuality.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Часто встречающиеся фразы (только наблюдение)</strong><ul>'+m.recurringTitlePhrases.map(p=>'<li>'+esc(p.label)+' · '+p.listings+'/'+p.denominator+' объявлений</li>').join("")+'</ul><p class="photo-feedback">Частота не доказывает эффективность и не означает, что фразу нужно копировать. Все паттерны имеют класс FREQUENCY_ONLY.</p><p class="photo-feedback">Фото: медианное количество '+(m.photoEvidence.medianPhotoCount===null?"нет данных":m.photoEvidence.medianPhotoCount)+'. Порядок и визуальные характеристики фото конкурентов не собираются.</p><strong>Ограничения</strong><ul>'+m.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("")+(d.titlePerformance||[]).map(t=>'<article class="photo-card"><h3>Эффективность заголовков · '+esc(t.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+t.uniqueListings+' · с проверенными метриками: '+t.verifiedMetricListings+' · статус: '+(t.status==="OBSERVATIONAL"?"есть наблюдательные данные":"данных недостаточно")+'</p><p class="photo-feedback">CTR (просмотры / показы), просмотры в день и контакты / просмотры — разные этапы воронки, они оцениваются отдельно.</p><table><thead><tr><th>Конструкция заголовка</th><th>CTR с ней</th><th>CTR без неё</th><th>Статус</th></tr></thead><tbody>'+t.features.map(f=>'<tr><td>'+esc(f.label)+'</td><td>'+(f.medianCtrWith===null?"н/д":(f.medianCtrWith*100).toFixed(2)+"%")+'</td><td>'+(f.medianCtrWithout===null?"н/д":(f.medianCtrWithout*100).toFixed(2)+"%")+'</td><td>'+(f.evidence==="OBSERVATIONAL"?"наблюдение":"недостаточно данных")+'</td></tr>').join("")+'</tbody></table><strong>Ограничения</strong><ul>'+t.overallLimitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("")+(d.visualPatterns||[]).map(v=>'<article class="photo-card"><h3>Визуальные паттерны · '+esc(v.segment)+'</h3><p class="photo-feedback">Объявлений: '+v.uniqueListings+' · с завершённым AI-анализом: '+v.analyzedListings+' · фотографий: '+v.analyzedPhotos+' · статус: '+(v.evidence==="REPEATED_OBSERVATION"?"повторяющиеся наблюдения":"данных недостаточно")+'</p><p class="photo-feedback">Когорта: '+esc(v.dimensions.city)+' · '+esc(v.dimensions.propertyType)+' · '+v.dimensions.rooms+' комн. · район: '+esc(v.dimensions.district)+' · площадь: '+esc(v.dimensions.areaBand)+' · цена/м²: '+esc(v.dimensions.pricePerSqmBand)+'</p><p class="photo-feedback">Период: '+(v.observationPeriod.start?new Date(v.observationPeriod.start).toLocaleDateString("ru-RU"):"неизвестен")+' — '+(v.observationPeriod.end?new Date(v.observationPeriod.end).toLocaleDateString("ru-RU"):"неизвестен")+'</p><strong>Типы фотографий в галереях</strong><ul>'+v.roomTypePatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяющееся наблюдение":"данных недостаточно")+'</li>').join("")+'</ul><strong>Первые фотографии в загруженных галереях</strong><ul>'+v.firstPositionPatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%)</li>').join("")+'</ul><strong>Явно назначенные обложки</strong><ul>'+v.explicitCoverPatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%)</li>').join("")+'</ul><strong>Визуальные оценки по типам кадров</strong><ul>'+v.scoreSummaries.map(x=>'<li>'+esc(x.roomType)+' ('+x.analyzedPhotos+' фото): качество '+(x.meanQuality===null?"н/д":(x.meanQuality*100).toFixed(0)+"%")+', свет '+(x.meanBrightness===null?"н/д":(x.meanBrightness*100).toFixed(0)+"%")+', загруженность '+(x.meanClutter===null?"н/д":(x.meanClutter*100).toFixed(0)+"%")+', визуальная привлекательность '+(x.meanAttractiveness===null?"н/д":(x.meanAttractiveness*100).toFixed(0)+"%")+'</li>').join("")+'</ul><strong>Ограничения</strong><ul>'+v.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="photo-feedback">Частоты описывают распространённость, а не эффективность. Визуальная привлекательность — субъективная оценка AI, не прогноз CTR или обращений.</p></article>').join("");}catch(e){competitorReport.textContent=e.message;}finally{competitorReportButton.disabled=false;competitorReportButton.textContent="Сформировать сравнительный отчёт";}});
async function refreshCompetitors(){
 try{
  const r=await fetch("/api/competitors");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить наблюдения");
  competitorList.innerHTML=(d.items||[]).map(x=>'<article class="photo-card"><strong>'+esc(x.title||("Объявление "+x.externalItemId))+'</strong><p class="photo-feedback">'+esc([x.city,x.district,x.rooms==null?"":x.rooms+" комн.",x.areaSqm==null?"":x.areaSqm+" м²"].filter(Boolean).join(" · "))+'</p><p class="photo-feedback">Цена: '+(x.priceRub==null?"нет данных":Number(x.priceRub).toLocaleString("ru-RU")+" ₽")+' · Фото в карточке: '+(x.photoCount==null?"нет данных":x.photoCount)+' · Позиция: '+(x.searchPosition==null?"не замерялась":x.searchPosition)+'</p><p class="photo-feedback">Последнее наблюдение: '+esc(new Date(x.lastObservedAt).toLocaleString("ru-RU"))+' · качество данных: '+esc(x.captureQuality)+'</p><p class="photo-feedback">Просмотры/контакты: '+(x.metricsObserved?"получены из источника":"не предоставлены — не оцениваются")+'</p><div class="photo-upload"><a href="'+esc(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Открыть объявление</a><button class="copy" type="button" data-competitor-history="'+esc(x.id)+'">История</button><button class="copy" type="button" data-competitor-gallery="'+esc(x.id)+'">Галерея фото</button><button class="copy" type="button" data-competitor-add-photos="'+esc(x.id)+'">Добавить фото</button><input id="competitor-add-files-'+esc(x.id)+'" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-competitor-photo-input="'+esc(x.id)+'"></div><div id="competitor-history-'+esc(x.id)+'"></div><div id="competitor-gallery-'+esc(x.id)+'"></div></article>').join("")||'<p class="muted">Пока нет сохранённых объявлений конкурентов.</p>';
  competitorList.querySelectorAll("[data-competitor-history]").forEach(b=>b.addEventListener("click",()=>loadCompetitorHistory(b.dataset.competitorHistory)));
 }catch(e){competitorStatus.textContent=e.message;}
}
async function encodeCompetitorFiles(files){
 return Promise.all(Array.from(files).map(file=>new Promise((resolve,reject)=>{
  const reader=new FileReader();reader.onload=()=>resolve({name:file.name,dataUrl:String(reader.result)});reader.onerror=()=>reject(new Error("Не удалось прочитать файл "+file.name));reader.readAsDataURL(file);
 })));
}
async function uploadCompetitorGallery(listingId,files){
 const items=Array.from(files);
 if(!items.length)return null;
 if(items.length>8)throw new Error("За один раз можно загрузить не более 8 фотографий");
 if(items.some(file=>file.size<=0||file.size>4*1024*1024))throw new Error("Каждая фотография должна весить не более 4 МБ");
 if(items.some(file=>!["image/jpeg","image/png","image/webp"].includes(file.type)))throw new Error("Поддерживаются только JPEG, PNG и WEBP");
 const photos=await encodeCompetitorFiles(items);
 const response=await fetch("/api/competitor-gallery/upload",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({competitorListingId:listingId,photos})});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить галерею конкурента");
 return data;
}
async function loadCompetitorGallery(listingId){
 const target=document.getElementById("competitor-gallery-"+listingId);if(!target)return;
 target.textContent="Загружаем галерею конкурента…";
 try{
  const response=await fetch("/api/competitor-gallery?listingId="+encodeURIComponent(listingId));const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить галерею");
  const gallery=data.gallery;
  if(!gallery){target.innerHTML='<p class="muted">Галерея ещё не загружена. Добавьте фотографии из публичной карточки.</p>';return;}
  target.innerHTML='<p class="photo-feedback">Галерея собрана вручную · '+new Date(gallery.observedAt).toLocaleString("ru-RU")+' · фотографий: '+gallery.photos.length+'</p><div class="photo-upload"><button class="copy" type="button" data-gallery-analyze="'+esc(gallery.id)+'">Проанализировать фотографии с AI</button><span class="muted">Оценка визуальных признаков, не конверсии</span></div><div class="photo-grid">'+gallery.photos.map((p,i)=>'<article class="photo-card" data-competitor-photo-id="'+esc(p.id)+'"><img src="'+esc(p.url)+'" alt="'+esc(p.originalName)+'" style="width:100%;max-height:240px;object-fit:contain"><strong>'+esc(p.originalName)+(p.isCover?' · ОБЛОЖКА':'')+'</strong><p class="photo-feedback">Позиция: '+(i+1)+' · анализ: '+esc(p.analysisStatus||"PENDING")+'</p>'+(p.roomType?'<p class="photo-feedback">Сцена: '+esc(p.scene)+' · тип: '+esc(p.roomType)+'</p><p class="photo-feedback">Качество: '+Math.round((p.visualQualityScore??0)*100)+'% · свет: '+Math.round((p.brightnessScore??0)*100)+'% · загруженность: '+Math.round((p.clutterScore??0)*100)+'%</p><p class="photo-feedback">Визуальная привлекательность: '+Math.round((p.attractivenessScore??0)*100)+'% · информативность: '+Math.round((p.informationScore??0)*100)+'%</p><p class="photo-feedback">'+esc(p.visualFeedback||"")+'</p><p class="photo-feedback">Текст: '+(p.hasTextOverlay?"есть":"нет")+' · водяной знак: '+(p.hasWatermark?"есть":"нет")+'</p>':(p.analysisStatus==="FAILED"?'<p class="photo-feedback">Ошибка анализа: '+esc(p.analysisError||"Неизвестная ошибка")+'</p>':'<p class="photo-feedback">Визуальный анализ ещё не выполнен.</p>'))+'<div class="photo-upload"><button class="copy" type="button" data-gallery-move="up" '+(i===0?'disabled':'')+'>↑ Выше</button><button class="copy" type="button" data-gallery-move="down" '+(i===gallery.photos.length-1?'disabled':'')+'>↓ Ниже</button><button class="copy" type="button" data-gallery-cover="true" '+(p.isCover?'disabled':'')+'>★ Обложка</button></div></article>').join("")+'</div><div class="photo-upload"><button class="copy" type="button" data-gallery-save-order="'+esc(gallery.id)+'" disabled>Сохранить порядок</button></div>';
  target.dataset.galleryId=gallery.id;
 }catch(error){target.textContent=error.message;}
}
async function saveCompetitorGalleryOrder(target){
 const galleryId=target.dataset.galleryId;
 const photoIds=Array.from(target.querySelectorAll("[data-competitor-photo-id]")).map(el=>el.dataset.competitorPhotoId);
 const button=target.querySelector("[data-gallery-save-order]");
 if(!galleryId||!button)return;
 button.disabled=true;
 try{
  const response=await fetch("/api/competitor-gallery/reorder",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({galleryId,photoIds})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить порядок");
  await loadCompetitorGallery(target.id.replace("competitor-gallery-",""));
 }catch(error){button.disabled=false;competitorStatus.textContent=error.message;}
}
competitorList.addEventListener("click",async event=>{
 const analyzeButton=event.target.closest("button[data-gallery-analyze]");
 if(analyzeButton){
  const galleryId=analyzeButton.dataset.galleryAnalyze;const listingId=analyzeButton.closest('[id^="competitor-gallery-"]')?.id.replace("competitor-gallery-","");
  analyzeButton.disabled=true;analyzeButton.textContent="AI анализирует фотографии…";competitorStatus.textContent="Анализируем каждую фотографию отдельно. Это может занять некоторое время.";
  try{
   const response=await fetch("/api/competitor-gallery/analyze",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({galleryId})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось проанализировать галерею");
   competitorStatus.textContent="AI-анализ завершён: успешно "+data.analyzed+", ошибок "+data.failed+".";
   if(listingId)await loadCompetitorGallery(listingId);
  }catch(error){competitorStatus.textContent=error.message;analyzeButton.disabled=false;analyzeButton.textContent="Повторить AI-анализ";}
  return;
 }
 const galleryButton=event.target.closest("button[data-competitor-gallery]");
 if(galleryButton){await loadCompetitorGallery(galleryButton.dataset.competitorGallery);return;}
 const addButton=event.target.closest("button[data-competitor-add-photos]");
 if(addButton){document.getElementById("competitor-add-files-"+addButton.dataset.competitorAddPhotos)?.click();return;}
 const coverButton=event.target.closest("button[data-gallery-cover]");
 if(coverButton){
  const target=coverButton.closest('[id^="competitor-gallery-"]');const card=coverButton.closest("[data-competitor-photo-id]");
  if(!target?.dataset.galleryId||!card)return;
  coverButton.disabled=true;
  try{const response=await fetch("/api/competitor-gallery/cover",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({galleryId:target.dataset.galleryId,photoId:card.dataset.competitorPhotoId})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось назначить обложку");await loadCompetitorGallery(target.id.replace("competitor-gallery-",""));}catch(error){competitorStatus.textContent=error.message;coverButton.disabled=false;}
  return;
 }
 const moveButton=event.target.closest("button[data-gallery-move]");
 if(moveButton){
  const card=moveButton.closest("[data-competitor-photo-id]");const target=moveButton.closest('[id^="competitor-gallery-"]');if(!card||!target)return;
  const sibling=moveButton.dataset.galleryMove==="up"?card.previousElementSibling:card.nextElementSibling;if(!sibling)return;
  if(moveButton.dataset.galleryMove==="up")card.parentElement.insertBefore(card,sibling);else card.parentElement.insertBefore(sibling,card);
  const saveButton=target.querySelector("[data-gallery-save-order]");if(saveButton)saveButton.disabled=false;
  Array.from(target.querySelectorAll("[data-competitor-photo-id]")).forEach((el,index)=>{const p=el.querySelector(".photo-feedback");if(p)p.textContent="Позиция: "+(index+1);});
  return;
 }
 const saveButton=event.target.closest("button[data-gallery-save-order]");
 if(saveButton){const target=saveButton.closest('[id^="competitor-gallery-"]');if(target)await saveCompetitorGalleryOrder(target);}
});
competitorList.addEventListener("change",async event=>{
 const input=event.target.closest("input[data-competitor-photo-input]");if(!input)return;
 const listingId=input.dataset.competitorPhotoInput;const files=input.files;
 if(!listingId||!files?.length)return;
 input.disabled=true;
 try{const result=await uploadCompetitorGallery(listingId,files);competitorStatus.textContent="Сохранена новая галерея конкурента: "+result.count+" фото.";await loadCompetitorGallery(listingId);}
 catch(error){competitorStatus.textContent=error.message;}
 finally{input.value="";input.disabled=false;}
});
async function loadCompetitorHistory(id){const target=document.getElementById("competitor-history-"+id);if(!target)return;target.textContent="Загружаем историю…";try{const r=await fetch("/api/competitors/"+encodeURIComponent(id)+"/history");const d=await r.json();if(!r.ok)throw new Error(d.error||"Ошибка истории");target.innerHTML=(d.items||[]).map(x=>'<p class="photo-feedback">'+esc(new Date(x.observedAt).toLocaleString("ru-RU"))+' · '+(x.priceRub==null?"цена не указана":Number(x.priceRub).toLocaleString("ru-RU")+" ₽")+' · '+(x.title?esc(x.title):"без заголовка")+' · '+(x.searchPosition==null?"позиция неизвестна":"позиция "+x.searchPosition)+'</p>').join("")||'<p class="muted">История пока пуста.</p>';}catch(e){target.textContent=e.message;}}
const promotionRankForm=document.getElementById("promotion-rank-form"),promotionRankStatus=document.getElementById("promotion-rank-status"),promotionListingSelect=document.getElementById("promotion-listing-select"),promotionRankSubmit=document.getElementById("promotion-rank-submit"),promotionCostReportButton=document.getElementById("promotion-cost-report-button"),promotionCostReport=document.getElementById("promotion-cost-report"),promotionCpxProbeButton=document.getElementById("promotion-cpx-probe"),promotionCpxProbeStatus=document.getElementById("promotion-cpx-probe-status"),promotionVasProbeButton=document.getElementById("promotion-vas-probe"),promotionVasProbeStatus=document.getElementById("promotion-vas-probe-status"),promotionVasPrices=document.getElementById("promotion-vas-prices");
async function refreshPromotionListings(){try{const r=await fetch("/api/promotion-intelligence/listings");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить объявления");promotionListingSelect.innerHTML='<option value="">Выберите своё объявление</option>'+(d.items||[]).map(x=>'<option value="'+esc(x.id)+'">Avito №'+esc(x.externalItemId)+' · '+esc(x.propertyType)+' · '+x.rooms+' комн. · '+x.areaSqm+' м²</option>').join("");if(!(d.items||[]).length)promotionListingSelect.innerHTML='<option value="">Нет активных объявлений с заполненными характеристиками</option>';}catch(e){promotionListingSelect.innerHTML='<option value="">Не удалось загрузить объявления</option>';promotionRankStatus.textContent=e.message;}}
promotionVasProbeButton.addEventListener("click",async()=>{const listingId=promotionListingSelect.value;if(!listingId){promotionVasProbeStatus.textContent="Сначала выберите своё объявление.";return;}promotionVasProbeButton.disabled=true;promotionVasProbeStatus.textContent="Запрашиваем цены услуг через Avito API. Покупка не выполняется…";promotionVasPrices.innerHTML="";try{const r=await fetch("/api/promotion-intelligence/vas-prices",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId})});const d=await r.json();if(d.status==="DEPENDENCY_MISSING"||d.status==="NOT_CONFIGURED"){promotionVasProbeStatus.textContent=d.error||"Не настроены необходимые подключения.";return;}if(d.status==="UNAVAILABLE"){promotionVasProbeStatus.textContent="Avito не предоставил цены VAS для объявления (HTTP "+d.httpStatus+"). Причина может быть в правах, категории или статусе объявления.";return;}if(!r.ok||d.status!=="AVAILABLE")throw new Error(d.error||"Не удалось получить цены VAS");promotionVasProbeStatus.textContent="Получено цен услуг: "+d.serviceCount+". Снимок сохранён "+new Date(d.fetchedAt).toLocaleString("ru-RU")+". Запрос только читает цены и ничего не покупает.";promotionVasPrices.innerHTML=(d.services||[]).length?d.services.map(x=>'<article class="photo-card"><strong>'+esc(x.slug)+'</strong><div class="photo-feedback">Текущая цена: '+Number(x.priceRub).toLocaleString("ru-RU")+' ₽'+(x.priceOldRub===null?"":' · без скидки: '+Number(x.priceOldRub).toLocaleString("ru-RU")+' ₽')+'</div></article>').join(""):'<p class="muted">Avito вернул пустой список услуг для этого объявления.</p>'+(d.stickers?.length?'<p class="photo-feedback">Доступные значки: '+d.stickers.map(x=>esc(x.title)).join(", ")+'</p>':"");}catch(e){promotionVasProbeStatus.textContent=e.message;}finally{promotionVasProbeButton.disabled=false;}});
promotionCpxProbeButton.addEventListener("click",async()=>{const listingId=promotionListingSelect.value;if(!listingId){promotionCpxProbeStatus.textContent="Сначала выберите своё объявление.";return;}promotionCpxProbeButton.disabled=true;promotionCpxProbeStatus.textContent="Проверяем CPX через Avito API…";try{const r=await fetch("/api/promotion-intelligence/cpx-probe",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listingId})});const d=await r.json();if(d.status==="DEPENDENCY_MISSING"){promotionCpxProbeStatus.textContent=d.error||"Для проверки не настроена база данных.";return;}if(d.status==="NOT_CONFIGURED"){promotionCpxProbeStatus.textContent="Avito API не подключён: задайте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере.";return;}if(d.status==="NO_DATA"){promotionCpxProbeStatus.textContent="CPX API ответил, но не вернул параметров продвижения для этого объявления. Доступность CPX для недвижимости пока не подтверждена.";return;}if(d.status==="UNAVAILABLE"){promotionCpxProbeStatus.textContent="Avito не вернул CPX для этого объявления (HTTP "+d.httpStatus+"). Возможны ограничения категории, прав доступа или статуса объявления.";return;}if(!r.ok||d.status!=="AVAILABLE")throw new Error(d.error||"Проверка CPX не удалась");const rub=v=>v==null?"нет данных":(Number(v)/100).toLocaleString("ru-RU")+" ₽";const details=[];if(d.manual)details.push("рекомендованная ставка "+rub(d.manual.recommendedBidKopecks)+"; диапазон "+rub(d.manual.minBidKopecks)+"–"+rub(d.manual.maxBidKopecks));if(d.auto)details.push("диапазон бюджета "+rub(d.auto.minBudgetKopecks)+"–"+rub(d.auto.maxBudgetKopecks));promotionCpxProbeStatus.textContent="CPX отвечает для этого объявления. Тип действия: "+d.actionTypeId+"; режим: "+d.selectedType+". "+details.join(". ")+". Это данные по нашему объявлению, не ставки конкурентов и не гарантия позиции.";}catch(e){promotionCpxProbeStatus.textContent=e.message;}finally{promotionCpxProbeButton.disabled=false;}});
promotionRankForm.addEventListener("submit",async e=>{e.preventDefault();promotionRankSubmit.disabled=true;promotionRankSubmit.textContent="Сохраняем…";promotionRankStatus.textContent="";try{const data=Object.fromEntries(new FormData(promotionRankForm).entries());data.searchPosition=Number(data.searchPosition);if(data.spendRub==="")delete data.spendRub;else data.spendRub=Number(data.spendRub);if(data.avitoQuoteRub==="")delete data.avitoQuoteRub;else data.avitoQuoteRub=Number(data.avitoQuoteRub);const r=await fetch("/api/promotion-intelligence/observations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить замер");promotionRankStatus.textContent="Замер сохранён. Источник расхода: "+(d.observation.spendSource==="AVITO_STATS"?"статистика Avito API":"ручной ввод по кабинету")+". Обновите отчёт, чтобы увидеть его в выборке.";}catch(e){promotionRankStatus.textContent=e.message;}finally{promotionRankSubmit.disabled=false;promotionRankSubmit.textContent="Сохранить замер";}});
promotionCostReportButton.addEventListener("click",async()=>{promotionCostReportButton.disabled=true;promotionCostReportButton.textContent="Считаем…";promotionCostReport.textContent="Проверяем накопленные наблюдения…";try{const r=await fetch("/api/promotion-intelligence/report");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось построить отчёт");if(!d.reports.length&&!(d.profitabilityRanking?.rows||[]).length&&!(d.decisions||[]).length){promotionCostReport.innerHTML='<p class="muted">Пока нет замеров и финансовых данных. Синхронизируйте статистику Avito и CRM, чтобы получить ранжирование по подтверждённой прибыльности.</p>';return;}const ranking=d.profitabilityRanking;const rankingRub=v=>v===null||v===undefined?"нет данных":(Number(v)/100).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const rankingHtml='<h3 style="margin:4px 0 10px">Рейтинг объявлений · прибыль на вложенный рубль</h3><p class="photo-feedback">В рейтинг входят только объявления с FULL_ROMI, положительным фактическим расходом и прямой финансовой атрибуцией зрелой когорты. Историческая ROMI не доказывает, что следующий рубль даст такую же отдачу.</p>'+(ranking?.rows?.length?ranking.rows.map(x=>'<article class="photo-card"><strong>#'+x.rank+' · Avito №'+esc((d.economics||[]).find(y=>y.listingId===x.listingId)?.externalItemId||x.listingId)+'</strong><p class="photo-feedback">ROMI '+(x.romi*100).toFixed(1)+'% · маржа '+rankingRub(x.marginKopecks)+' · расход '+rankingRub(x.spendKopecks)+' · вклад после Avito '+rankingRub(x.netContributionAfterAvitoSpendKopecks)+'</p><p class="photo-feedback">Квалифицированных лидов: '+(x.qualifiedLeads??"нет данных")+' · цена квалифицированного лида: '+rankingRub(x.costPerQualifiedLeadKopecks)+' · сделок: '+(x.deals??"нет данных")+' · цена сделки: '+rankingRub(x.costPerDealKopecks)+'</p></article>').join(""):'<p class="muted">Пока нет объявлений с подтверждённой полной ROMI. Неопределённые данные не превращаются в нулевую прибыль.</p>')+'<p class="photo-feedback">В рейтинге: '+(ranking?.eligibleListings??0)+' · исключено из-за неполных данных: '+(ranking?.excludedListings??0)+'</p>';const advisorHtml='<h3 style="margin:4px 0 10px">AI-оптимизатор: рекомендации по объявлениям</h3>'+((d.decisions||[]).map(x=>{const rub=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const labels={REVIEW_REDUCTION:"Кандидат на сокращение",SCALE_CANDIDATE:"Кандидат на осторожное увеличение",MAINTAIN:"Сохранить текущий подход",REVIEW_TRACKING:"Проверить сбор статистики",COLLECT_DATA:"Накопить данные"};return '<article class="photo-card"><strong>'+esc(x.label||labels[x.action]||x.action)+'</strong><p class="photo-feedback">Объявление Avito №'+esc(x.externalItemId||x.listingId)+' · окон: '+x.windows+' · уверенность: '+esc(x.confidence)+'</p><p class="photo-feedback">'+esc(x.reason)+'</p><p class="photo-feedback">Расход: '+rub(x.spendRub)+' · показы: '+(x.impressions===null?"нет данных":x.impressions)+' · просмотры: '+(x.views===null?"нет данных":x.views)+' · контакты: '+(x.contacts===null?"нет данных":x.contacts)+' · квалифицированные лиды: '+(x.qualifiedLeads===null?"нет данных":x.qualifiedLeads)+'</p><p class="photo-feedback">Стоимость контакта: '+rub(x.costPerContactRub)+' · стоимость квалифицированного лида: '+rub(x.costPerQualifiedLeadRub)+' · медиана сопоставимых объявлений: '+rub(x.cohortMedianCostPerQualifiedLeadRub)+'</p><p class="photo-feedback">Финансы: '+(x.financial?.status==="FULL_ROMI"?"полный ROMI подтверждён · "+(x.financial.romi*100).toFixed(1)+"% · маржа "+rub(x.financial.marginRub):x.financial?.evidence==="MATURED_ZERO_DEALS"?"зрелая когорта без сделок · ROMI "+(x.financial.romi*100).toFixed(1)+"%":"ROMI не подтверждён · "+(x.financial?.evidence||"нет данных"))+'</p><ul>'+x.limitations.concat(x.financial?.limitations||[]).map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul></article>';}).join("")||'<p class="muted">Нет данных для рекомендаций. Сначала сохраните несколько замеров и синхронизируйте Avito Stats и CRM.</p>')+'<p class="photo-feedback">Это подсказки для проверки человеком. Система не меняет бюджеты и не покупает продвижение.</p>';const portfolio=d.portfolioReadiness;const portfolioHtml=portfolio?'<h3 style="margin:24px 0 10px">Портфель агентства: готовность к перераспределению бюджета</h3><p class="photo-feedback">Объектов: '+portfolio.evaluatedListings+' · положительный подтверждённый ROMI: '+portfolio.positiveFullRomi+' · ROMI не выше нуля: '+portfolio.nonPositiveFullRomi+' · финансовые данные неполные: '+portfolio.incompleteFinancialEvidence+'</p><p class="photo-feedback">'+esc(portfolio.explanation)+'</p>'+(portfolio.historicalLeaders.length?portfolio.historicalLeaders.map(x=>'<article class="photo-card"><strong>Исторический лидер: '+esc(x.listingId)+'</strong><p class="photo-feedback">ROMI '+(x.romi*100).toFixed(1)+'% · маржа '+Number(x.marginRub||0).toLocaleString("ru-RU")+' ₽ · расход '+Number(x.spendRub||0).toLocaleString("ru-RU")+' ₽ · сделок '+(x.deals??"нет данных")+'</p><p class="photo-feedback">'+esc(x.reason)+'</p></article>').join(""):'<p class="muted">Пока нет объявлений с подтверждённым положительным FULL_ROMI.</p>')+'<p class="photo-feedback">Статус распределения: '+esc(portfolio.allocationStatus)+' · исполнимость: отключена.</p>':'<p class="muted">Портфельная экономика пока недоступна.</p>';const dose=d.doseLearning;const doseHtml=dose?'<h3 style="margin:26px 0 10px">История обучения: эксперименты и dose-response</h3><p class="photo-feedback">Всего: '+dose.experimentCount+' · подтверждено: '+dose.validatedCount+' · отклонено: '+dose.rejectedCount+' · недостаточно данных: '+dose.insufficientCount+' · свежих причинных кривых: '+dose.freshCausalCurveCount+'</p>'+(dose.confirmedFindings.length?dose.confirmedFindings.map(x=>'<article class="photo-card"><strong>'+(x.finding==="DIMINISHING_RETURNS"?"Подтверждена убывающая отдача":"Убывающая отдача не подтверждена")+'</strong><p class="photo-feedback">'+esc(x.scopeKey||"Scope не указан")+' · оценка '+new Date(x.validatedAt).toLocaleDateString("ru-RU")+' · актуально до '+(x.staleAfter?new Date(x.staleAfter).toLocaleDateString("ru-RU"):"не указано")+'</p><p class="photo-feedback">'+esc(x.description)+'</p></article>').join(""):'<p class="muted">Пока нет свежих причинных dose-response кривых с достаточными данными и сроком актуальности.</p>')+dose.experiments.slice(0,20).map(x=>'<article class="photo-card"><strong>Эксперимент '+esc(x.experimentId)+'</strong><p class="photo-feedback">'+esc(x.scopeKey||"Scope не указан")+' · '+esc(x.status)+' · объектов '+x.listingCount+' · CONTROL/LOW/MEDIUM/HIGH: '+x.armCounts.CONTROL+'/'+x.armCounts.LOW+'/'+x.armCounts.MEDIUM+'/'+x.armCounts.HIGH+'</p>'+(x.latestEvaluation?'<p class="photo-feedback">Последняя оценка: '+esc(x.latestEvaluation.status)+' · '+esc(x.latestEvaluation.confidence)+' · '+new Date(x.latestEvaluation.evaluatedAt).toLocaleString("ru-RU")+' · причинная пригодность: '+(x.latestEvaluation.causalEligible?"да":"нет")+'</p>'+(x.latestEvaluation.budgetForecast?'<p class="photo-feedback"><strong>Рекомендация по бюджету когорты:</strong> '+(x.latestEvaluation.budgetForecast.recommendedSpendRub===null?"недостаточно данных":Number(x.latestEvaluation.budgetForecast.recommendedSpendRub).toLocaleString("ru-RU")+" ₽")+' · статус '+esc(x.latestEvaluation.budgetForecast.status)+' · '+esc(x.latestEvaluation.budgetForecast.reason)+'</p>'+(x.latestEvaluation.budgetForecast.steps||[]).map((v,i)=>'<p class="photo-feedback">Ступень '+(i+1)+': '+(v.fromSpendKopecks/100).toLocaleString("ru-RU")+' → '+(v.toSpendKopecks/100).toLocaleString("ru-RU")+' ₽ · нижняя граница маржи '+(v.conservativeMarginLowerBoundKopecks/100).toLocaleString("ru-RU")+' ₽ · чистая нижняя маржа '+(v.conservativeNetMarginKopecks/100).toLocaleString("ru-RU")+' ₽ · '+esc(v.decision)+'</p>').join(""):"")+(x.latestEvaluation.segments||[]).map((v,i)=>'<p class="photo-feedback">Шаг '+(i+1)+': '+(v.fromSpendKopecks/100).toLocaleString("ru-RU")+' → '+(v.toSpendKopecks/100).toLocaleString("ru-RU")+' ₽ · +'+Number(v.incrementalImpressions).toLocaleString("ru-RU")+' показов · '+Number(v.impressionsPerRuble).toFixed(2)+' показов/₽ · дополнительная маржа '+(v.incrementalMarginKopecks/100).toLocaleString("ru-RU")+' ₽</p>').join(""):'<p class="photo-feedback">Оценка пока не сохранена.</p>')+'<p class="photo-feedback">Снимков оценки: '+x.history.length+(x.history.length?' · '+x.history.map(h=>new Date(h.evaluatedAt).toLocaleDateString("ru-RU")+' '+h.status).join(' → '):"")+'</p></article>').join("")+'<ul>'+dose.globalLimitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':'<p class="muted">История dose-response недоступна: настройте DATABASE_URL и примените миграции.</p>';const queryPerformanceHtml='<h3 style="margin:24px 0 10px">Поисковые запросы: показатели объявлений в окнах наблюдения</h3><p class="photo-feedback">Это показатели объявлений в периодах, когда оператор зафиксировал конкретный запрос, а не метрики, атрибутированные самому запросу. CTR = просмотры / показы; квалификация — только по CRM. Avito и CRM не показывают, какой именно запрос привёл каждый контакт.</p>'+((d.queryPerformance||[]).map(q=>'<article class="photo-card"><strong>'+esc(q.city)+' · «'+esc(q.searchQuery)+'»</strong><p class="photo-feedback">'+esc(q.propertyType)+' · '+q.rooms+' комн. · '+esc(q.placementType)+' · '+esc(q.deviceType)+' · '+esc(q.sortOrder)+' · '+q.uniqueListings+' объявлений · '+q.crmCoveredListings+' с CRM</p><p class="photo-feedback">Показы: '+(q.impressions??"нет данных")+' · просмотры: '+(q.views??"нет данных")+' · CTR: '+(q.ctr===null?"нет данных":(q.ctr*100).toFixed(2)+"%")+' · контакты: '+(q.contacts??"нет данных")+' · контакт/просмотр: '+(q.viewToContactRate===null?"нет данных":(q.viewToContactRate*100).toFixed(2)+"%")+'</p><p class="photo-feedback">CRM-контакты: '+(q.crmContacts===null?"нет данных":q.crmContacts)+' · квалифицированные лиды: '+(q.qualifiedLeads===null?"нет данных":q.qualifiedLeads)+' · CRM-контакт → квалифицированный: '+(q.contactToQualifiedRate===null?"недостаточно CRM-данных":(q.contactToQualifiedRate*100).toFixed(2)+"%")+'</p><p class="photo-feedback">Статус: '+(q.status==="OBSERVATIONAL"?"наблюдательный сигнал":"недостаточно данных")+'</p><ul>'+q.limitations.map(v=>'<li>'+esc(v)+'</li>').join("")+'</ul></article>').join("")||'<p class="muted">Нет сопоставимых поисковых наблюдений с точным окном статистики Avito.</p>');const queryContentHtml = '<h3 style="margin:24px 0 10px">Какая версия контента работает в поисковом контексте</h3><p class="photo-feedback">Сравниваются только версии, назначенные на весь период окна. Это наблюдение по объявлению, а не изолированный причинный эффект запроса.</p>' + ((d.queryContentComparisons || []).map(q => {
  const variants = q.variants.map(v => {
    const ctr = v.ctr === null ? "нет данных" : (v.ctr * 100).toFixed(2) + "%";
    const contactRate = v.viewToContactRate === null ? "нет данных" : (v.viewToContactRate * 100).toFixed(2) + "%";
    const qualified = v.qualifiedLeads === null ? "нет данных" : String(v.qualifiedLeads);
    return '<div style="border-top:1px solid #e7e9e3;padding-top:9px;margin-top:9px"><strong>' +
      esc(v.titlePattern) + ' · ' + esc(v.descriptionPattern) +
      '</strong><p class="photo-feedback">Пример: ' + esc(v.exampleTitle) +
      ' · версий ' + v.contentVersions + ' · объявлений ' + v.uniqueListings +
      ' · CTR ' + ctr + ' · контакт/просмотр ' + contactRate +
      ' · CRM квалифицировано ' + qualified + '</p><p class="photo-feedback">' +
      esc(v.exampleDescriptionOpening) + '</p></div>';
  }).join("");
  return '<article class="photo-card"><strong>' + esc(q.city) + ' · «' + esc(q.searchQuery) +
    '»</strong><p class="photo-feedback">' + esc(q.propertyType) + ' · ' + q.rooms +
    ' комн. · ' + esc(q.placementType) + ' · ' + esc(q.deviceType) + ' · ' +
    esc(q.sortOrder) + ' · ' + (q.status === "OBSERVATIONAL" ? "есть наблюдательный сигнал" : "недостаточно данных") +
    '</p>' + variants + '<ul>' + q.limitations.map(x => '<li>' + esc(x) + '</li>').join("") +
    '</ul></article>';
}).join("") || '<p class="muted">Нет полных периодов статистики, покрытых подтверждённой версией контента.</p>');promotionCostReport.innerHTML=rankingHtml+portfolioHtml+doseHtml+queryPerformanceHtml+queryContentHtml+advisorHtml+d.reports.map(c=>'<article class="photo-card"><h3>'+esc(c.city)+' · '+esc(c.searchQuery)+'</h3><p class="photo-feedback">'+esc(c.propertyType)+' · '+c.rooms+' комн. · '+(c.placementType==="PROMOTED"?"рекламная позиция":c.placementType==="ORGANIC"?"органическая позиция":"тип позиции не определён")+' · '+(c.deviceType==="MOBILE"?"телефон":c.deviceType==="DESKTOP"?"компьютер":"устройство неизвестно")+' · сортировка: '+esc(c.sortOrder)+' · '+(c.searchFilters?"фильтры: "+esc(c.searchFilters):"без дополнительных фильтров")+' · медианная площадь '+c.medianAreaSqm+' м² · '+c.uniqueListings+' объявлений / '+c.sampleSize+' замеров</p>'+c.targets.map(t=>'<div class="photo-feedback"><strong>Топ-'+t.targetPosition+'</strong>: '+(t.spendMedianRub===null?'недостаточно данных':('медиана '+Number(t.spendMedianRub).toLocaleString("ru-RU")+' ₽ · минимум '+Number(t.spendMinRub).toLocaleString("ru-RU")+' ₽ · P75 '+Number(t.spendP75Rub).toLocaleString("ru-RU")+' ₽'))+' · '+t.uniqueListings+' объявлений / '+t.qualifyingObservations+' замеров · уверенность: '+(t.confidence==="MODERATE"?"умеренная":t.confidence==="LOW"?"низкая":"недостаточно данных")+'</div>'+(t.avitoQuoteMedianRub===null?"":'<p class="photo-feedback">Предложение Avito: '+Number(t.avitoQuoteMedianRub).toLocaleString("ru-RU")+' ₽ · фактический расход в этих же замерах: '+(t.actualSpendWithQuoteMedianRub===null?"нет данных":Number(t.actualSpendWithQuoteMedianRub).toLocaleString("ru-RU")+" ₽")+' · отношение: '+(t.quoteToActualRatio===null?"не рассчитывается":t.quoteToActualRatio+"×")+' · замеров с предложением: '+t.quoteObservations+'</p>')).join("")+'<ul>'+c.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><p class="photo-feedback">Последний замер: '+esc(new Date(c.latestObservedAt).toLocaleString("ru-RU"))+'</p></article>').join("")+'<h3 style="margin:24px 0 10px">Единая история: позиция · цены Avito · расходы · результаты</h3>'+((d.integrated||[]).map(x=>{const rub=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";const count=v=>v===null||v===undefined?"нет данных":Number(v).toLocaleString("ru-RU");const vas=Array.isArray(x.vas?.services)?x.vas.services.map(v=>esc(v.slug)+": "+rub(v.priceRub)).join(" · "):"";const cpx=x.cpx?(x.cpx.manualRecommendedBidRub!==null?"ставка "+rub(x.cpx.manualRecommendedBidRub)+" ("+rub(x.cpx.manualMinBidRub)+"–"+rub(x.cpx.manualMaxBidRub)+")": "бюджет "+rub(x.cpx.autoMinBudgetRub)+"–"+rub(x.cpx.autoMaxBudgetRub)):"нет снимка";const crm=x.crm?"CRM: "+count(x.crm.contacts)+" контактов · "+count(x.crm.qualifiedLeads)+" квалифицированных · первый ответ "+(x.crm.avgFirstResponseSeconds===null?"нет данных":Math.round(x.crm.avgFirstResponseSeconds/60)+" мин"):"CRM: нет событий в окне / источник не подтверждён";const fin="маржа по этой строке не рассчитывается: совпадение сделки с периодом расходов не доказывает связь с лидом Avito; нужна зрелая когорта с точным leadSourceRecordId";const stats=x.avitoStats?"Avito: показы "+count(x.avitoStats.impressions)+" · просмотры "+count(x.avitoStats.views)+" · контакты "+count(x.avitoStats.contacts)+" · расход продвижения "+rub(x.avitoStats.promoSpendRub):"Avito Stats: нет точного окна";return '<article class="photo-card"><strong>'+esc(x.city)+' · '+esc(x.searchQuery)+' · позиция '+count(x.searchPosition)+'</strong><p class="photo-feedback">'+esc(x.propertyType)+' · '+count(x.rooms)+' комн. · '+esc(x.placementType)+' · '+esc(x.deviceType)+' · '+esc(x.sortOrder)+' · '+new Date(x.observedAt).toLocaleString("ru-RU")+'</p><p class="photo-feedback">Фактический расход: '+rub(x.spendRub)+' ('+esc(x.spendSource)+') · предложение Avito при замере: '+rub(x.avitoQuoteRub)+'</p><p class="photo-feedback">'+stats+'</p><p class="photo-feedback">'+crm+'</p><p class="photo-feedback">'+fin+'</p><p class="photo-feedback">CPX: '+cpx+(x.cpx?' · снимок '+new Date(x.cpx.fetchedAt).toLocaleString("ru-RU"):"")+'</p><p class="photo-feedback">VAS: '+(vas||"нет снимка или услуги не возвращены")+(x.vas?' · снимок '+new Date(x.vas.fetchedAt).toLocaleString("ru-RU"):"")+'</p></article>';}).join("")||'<p class="muted">Нет сохранённых замеров позиций. После накопления данных здесь появится связанная история по каждому окну расходов.</p>');}catch(e){promotionCostReport.textContent=e.message;}finally{promotionCostReportButton.disabled=false;promotionCostReportButton.textContent="Рассчитать исторические диапазоны";}});

refreshPromotionListings();
competitorForm.addEventListener("submit",async e=>{
 e.preventDefault();competitorSubmit.disabled=true;competitorSubmit.textContent="Сохраняем…";competitorStatus.textContent="";
 let listingSaved=false;let listingId="";
 try{
  const data=Object.fromEntries(new FormData(competitorForm).entries());
  const response=await fetch("/api/competitors/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось сохранить наблюдение");
  listingSaved=true;listingId=result.id;
  competitorStatus.textContent=result.snapshotCreated?"Наблюдение сохранено.":"Данные не изменились — дубликат снимка не создан, время последней проверки обновлено.";
  if(competitorPhotoFiles?.files?.length){
   const gallery=await uploadCompetitorGallery(listingId,competitorPhotoFiles.files);
   competitorStatus.textContent+=" Галерея конкурента сохранена: "+gallery.count+" фото.";
   competitorPhotoFiles.value="";
  }
  await refreshCompetitors();
  if(competitorPhotoFiles)competitorPhotoFiles.value="";
  if(listingId)await loadCompetitorGallery(listingId);
 }catch(error){competitorStatus.textContent=listingSaved?"Объявление сохранено, но загрузка галереи не завершена: "+error.message:error.message;}
 finally{competitorSubmit.disabled=false;competitorSubmit.textContent="Сохранить наблюдение";}
});
refreshCompetitors();
refreshTitleExperiments();
refreshDescriptionExperiments();
refreshObjects();
refreshFinancialCenter();
loadHistory.addEventListener("click",async()=>{if(!savedObjects.value)return;document.dispatchEvent(new CustomEvent("content-studio:property-changing"));const requestContextSequence=propertyContextSequence;loadHistory.disabled=true;try{const id=savedObjects.value;const objectResponse=await fetch("/api/objects/"+encodeURIComponent(id));const objectData=await objectResponse.json();if(requestContextSequence!==propertyContextSequence)return;if(!objectResponse.ok)throw new Error(objectData.error||"Ошибка загрузки объекта");for(const [key,value] of Object.entries(objectData.object||{})){const field=form.elements.namedItem(key);if(field&&value!=null)field.value=Array.isArray(value)?value.join("\n"):String(value);}form.elements.namedItem("propertyId").value=id;await loadListingsForObject(id);if(requestContextSequence!==propertyContextSequence)return;const r=await fetch("/api/objects/"+encodeURIComponent(id)+"/versions");const d=await r.json();if(requestContextSequence!==propertyContextSequence)return;if(!r.ok)throw new Error(d.error||"Ошибка загрузки");renderVersions(d.versions||[]);empty.style.display="none";meta.textContent=(d.versions||[]).length+" сохранённых версий · карточка загружена";}catch(e){if(requestContextSequence===propertyContextSequence){notice.textContent=e.message;notice.style.display="block";}}finally{loadHistory.disabled=false;}});



form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="Готовим варианты…";notice.style.display="none";cards.innerHTML="";empty.style.display="none";meta.textContent="AI анализирует объект";
const data=Object.fromEntries(new FormData(form).entries());
const requestPropertyId=String(data.propertyId||"");
const requestContextSequence=propertyContextSequence;
try{
if(data.passportId && passportSuggestedKeys.length){
 const passportResponse=await fetch("/api/passports/"+encodeURIComponent(data.passportId));
 const passportState=await passportResponse.json();
 if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence))return;
 if(!passportResponse.ok)throw new Error(passportState.error||"Не удалось проверить статус паспорта");
 if(passportState.passport?.status!=="REVIEWED"){
  const confirmedFields=collectConfirmedPassportFields();
  const reviewResponse=await fetch("/api/passport/review",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:JSON.stringify({passportId:data.passportId,confirmedFields})});
  const reviewResult=await reviewResponse.json();
   if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence))return;
   if(!reviewResponse.ok)throw new Error(reviewResult.error||"Не удалось зафиксировать проверку паспорта");
  document.getElementById("pkp-property-id").value=data.propertyId||"";
  document.dispatchEvent(new CustomEvent("content-studio:passport-reviewed"));
  throw new Error("Поля паспорта сохранены. Теперь подтвердите или отклоните импортированные факты в блоке «Проверка фактов объекта», затем снова нажмите «Создать 3 варианта объявления».");
 }
}
if(data.passportId&&!passportSuggestedKeys.length)delete data.passportId;
const response=await fetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf,"X-Property-ID":data.propertyId||""},body:JSON.stringify(data)});const result=await response.json();
if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence))return;
if(!response.ok)throw new Error(result.error||"Не удалось создать варианты");
cards.innerHTML=result.variants.map((v,i)=>{const status=v.complianceStatus;const cls=status==="BLOCKED"?"block":status==="REVIEW"||status==="PENDING"?"review":"";const issues=(v.critique?.issues||[]).map(x=>"<li><strong>"+esc(severityLabels[x.severity]||"ПРОВЕРИТЬ")+"</strong> · "+esc(x.message)+"</li>").join("");const facts=(v.usedFacts||[]).join(" · ");const intel=v.critique?.intelligence;const semantic=intel?.semantic;const quality=intel?.quality;const buyerFit=intel?.buyerFit;const intelHtml=intel?'<div class="photo-card" style="margin-top:12px"><strong>Анализ описания · оценка по измерениям</strong><ul class="issues">'+(quality?.dimensions||[]).map(d=>'<li><strong>'+esc(d.label)+'</strong> · '+esc(d.status==="GOOD"?"хорошо":d.status==="NEEDS_WORK"?"нужно улучшить":d.status==="BLOCKED"?"блокирует":"недостаточно данных")+'<br>'+esc(d.explanation)+'<br><em>'+esc(d.recommendation)+'</em>'+(d.evidence?.length?'<br><span class="muted">Основание: '+esc(d.evidence.join(", "))+'</span>':"")+'</li>').join("")+'</ul><p class="photo-feedback">Hook: '+esc(quality?.hook?.type??"н/д")+' · CTA: '+(quality?.cta?.present?"есть":"нет")+' · достоверность: '+esc(intel.factIntegrity?.status??"н/д")+' · неподтверждённые характеристики: '+esc((intel.factIntegrity?.unverifiedDescriptorClaims||[]).join(", ")||"нет")+'</p><p class="photo-feedback">Аудитория: '+esc(buyerFit?.segment??"н/д")+' · аргументы в тексте: '+esc((buyerFit?.expressedFactKeys||[]).join(", ")||"не обнаружены")+' · подтверждённые, но не раскрытые: '+esc((buyerFit?.notExpressedFactKeys||[]).join(", ")||"нет")+'</p><p class="photo-feedback">'+esc(buyerFit?.limitation??"")+'</p>'+((buyerFit?.argumentHypotheses||[]).length?'<ul class="issues">'+buyerFit.argumentHypotheses.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · '+esc(String(x.factValue))+'<br>Потребность: '+esc(x.buyerNeed)+'<br>Практическая ценность: '+esc(x.practicalValue)+'<br>Аргумент: '+esc(x.argument)+'<br>Черновик формулировки: «'+esc(x.suggestedCopy)+'»<br>Редакционное направление: '+esc(x.editorialDirection)+' · '+(x.status==="EXPRESSED"?"уже раскрыто":"не раскрыто")+' · эффект: не измерен</li>').join("")+'</ul>':"")+((buyerFit?.verificationQuestions||[]).length?'<p class="photo-feedback">Проверить исходные данные:</p><ul class="issues">'+buyerFit.verificationQuestions.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · приоритет: '+esc(x.priority==="CRITICAL"?"критичный":x.priority==="HIGH"?"высокий":"обычный")+' · '+esc(x.requirement==="HARD_REQUIREMENT"?"обязательный критерий":x.requirement==="PREFERENCE"?"предпочтение":"дополнительный сигнал")+' · '+esc(x.status==="MISSING"?"факт не передан":"факт не подтверждён")+'<br>'+esc(x.priorityReason)+'<br>'+esc(x.question)+'</li>').join("")+'</ul>':"")+'<p class="photo-feedback">Семантика: покрыто '+(semantic?.coveredTerms?.length??0)+' подтверждённых терминов · не раскрыто: '+esc((semantic?.missingGroundedTerms||[]).join(", ")||"нет")+'</p>'+((semantic?.clusterSummary||[]).length?'<p class="photo-feedback">Кластеры: '+semantic.clusterSummary.map(x=>esc(x.cluster)+': '+x.coveredGroundedTerms+'/'+x.groundedTerms+' раскрыто'+(x.termsNeedingVerification?' · '+x.termsNeedingVerification+' требуют проверки':"")).join(" · ")+'</p>':"")+((semantic?.unsupportedTerms||[]).length?'<p class="photo-feedback">Нужна проверка неподтверждённых слов: '+esc(semantic.unsupportedTerms.join(", "))+'</p>':"")+((semantic?.competitorObservations||[]).length?'<p class="photo-feedback">Конкурентные формулировки (только частота, не эффективность): '+semantic.competitorObservations.map(x=>esc(x.phrase)+" — "+Math.round(x.prevalence*100)+"% выборки").join(" · ")+'</p>':"")+(quality?.leadMagnet?.issues?.length?'<p class="photo-feedback">Лид-магнит: '+esc(quality.leadMagnet.issues.join(" "))+'</p>':"")+(intel.scoreDisclaimer?'<p class="photo-feedback">'+esc(intel.scoreDisclaimer)+'</p>':"")+'</div>':"";return '<article class="result" data-version-id="'+esc(v.id||"") +'"><div class="result-top"><span class="angle">'+esc(labels[v.angle]||v.angle)+'</span><span class="verdict '+cls+'">'+esc(statusLabels[status]||status)+'</span></div><p class="photo-feedback"><strong>Для кого:</strong> '+esc(v.audience||"Аудитория не указана")+'.</p><p class="photo-feedback">'+esc(statusExplanations[status]||"Статус проверки требует внимания сотрудника.")+'</p><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea>'+(issues?'<ul class="issues">'+issues+'</ul>':'')+intelHtml+'<div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button>'+(result.saved&&v.id&&data.propertyId?'<button class="copy" type="button" data-select-primary>Выбрать основным</button>':"")+'</div><div class="facts">Факты: '+esc(facts||"не указаны")+'</div></article>'}).join("");
const checklist=result.preparationChecklist;
const blockerLabels={property_availability_not_confirmed:"не подтверждена доступность",price_missing:"не указана цена",text_not_passed:"текст не прошёл проверку",photos_missing:"не загружены фотографии"};
meta.textContent=result.variants.length+" варианта · модель "+result.model+(result.saved?" · история сохранена":" · без БД")+(checklist?" · комплект: "+(checklist.readyForEmployeeReview?"готов к финальной проверке":checklist.blockers.map(code=>blockerLabels[code]||code).join("; ")):"");
wireCardActions();
wireGeneratedPrimarySelection(data.propertyId||"");
readinessState.text=null;renderReadiness();
await refreshObjects();
if(result.variants.length<3){notice.textContent="Модель вернула меньше трёх вариантов. Проверьте данные и повторите запрос при необходимости.";notice.style.display="block"}
}catch(err){if(isCurrentPropertyContext(requestPropertyId,requestContextSequence)){notice.textContent=err.message;notice.style.display="block";empty.style.display="block";empty.innerHTML="<strong>Не удалось подготовить варианты</strong>Исправьте данные или проверьте подключение API." ;meta.textContent="Ошибка"}}
finally{button.disabled=false;button.textContent="Создать 3 варианта объявления"}});
</script>
<script>
(function(){
  let authUser = null;
  let accessibleProperties = [];
  const byId = function(id){ return document.getElementById(id); };
  const setText = function(id, value){ byId(id).textContent = value; };
  function applySelectedPropertyToForm(propertyId){
    const property=accessibleProperties.find(item=>item.propertyId===propertyId);
    const propertyForm=byId("property-form");
    if(!propertyForm)return;
    const values={
      address:property?.address??"",
      complex:property?.complex_name??"",
      rooms:property?.rooms??"",
      area:property?.area_m2??"",
      price:property?.price_kopecks!=null?Math.round(Number(property.price_kopecks)/100):""
    };
    for(const [name,value] of Object.entries(values)){
      const field=propertyForm.elements.namedItem(name);
      if(field)field.value=String(value);
    }
  }
  async function request(url, options){
    const response = await fetch(url, Object.assign({credentials:"same-origin"}, options || {}));
    let body = {};
    try { body = await response.json(); } catch {}
    if (!response.ok) throw new Error(body.error || ("HTTP " + response.status));
    return body;
  }
  async function loadAccessibleProperties(){
    const select=byId("passport-property-select");
    if(!select)return;
    const previous=byId("property-form").elements.namedItem("propertyId").value;
    select.innerHTML='<option value="">Выберите объект…</option>';
    if(!authUser)return;
    try{
      const response=await fetch("/api/properties/accessible");
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Не удалось загрузить доступные объекты");
      accessibleProperties=result.properties||[];
      for(const property of accessibleProperties){
        const option=document.createElement("option");
        option.value=property.propertyId;
        const details=[property.label,property.rooms!==null&&property.rooms!==undefined?property.rooms+" комн.":null,property.area_m2?property.area_m2+" м²":null].filter(Boolean);
        option.textContent=details.join(" · ");
        select.append(option);
      }
      if(previous&&Array.from(select.options).some(option=>option.value===previous))select.value=previous;
      byId("property-form").elements.namedItem("propertyId").value=select.value;
      byId("pkp-property-id").value=select.value;
      applySelectedPropertyToForm(select.value);
      if(select.value){
        await loadFacts();
        byId("load-photo-library")?.click();
      }
      if(!accessibleProperties.length)select.innerHTML='<option value="">Нет доступных объектов — обратитесь к администратору</option>';
    }catch(error){select.innerHTML='<option value="">Ошибка загрузки объектов</option>';setText("auth-message",error.message);}
  }
  byId("passport-property-select")?.addEventListener("change",function(){
    document.dispatchEvent(new CustomEvent("content-studio:property-changing"));
    readinessState.passport="NOT_USED";readinessState.facts=null;readinessState.text=null;readinessState.photos=null;renderReadiness();
    byId("property-form").elements.namedItem("propertyId").value=this.value;
    byId("property-form").elements.namedItem("passportId").value="";
    byId("pkp-property-id").value=this.value;
    applySelectedPropertyToForm(this.value);
    passportSuggestedKeys=[];
    passportFile.value="";
    passportText.value="";
    passportReviewList.replaceChildren();
    byId("passport-review-fields").style.display="none";
    setText("passport-review-summary","");
    byId("photo-library").replaceChildren();
    byId("photo-results").replaceChildren();
    byId("photo-files").value="";
    byId("photo-notice").style.display="none";
    byId("save-photo-order").disabled=true;
    cards.replaceChildren();
    activeHistory=[];
    savedObjects.value="";
    comparePanel.style.display="none";
    compareOutput.replaceChildren();
    assignmentPanel.style.display="none";
    assignmentListing.innerHTML='<option value="">Сначала выберите объект и загрузите историю</option>';
    assignmentPerformance.replaceChildren();
    assignmentStatus.textContent="Выберите сохранённый объект, чтобы посмотреть связанные объявления.";
    empty.style.display="block";
    empty.innerHTML="<strong>"+(this.value?"Объект выбран":"Выберите объект")+"</strong>Создайте новые варианты или отдельно откройте историю нужного объекта.";
    meta.textContent="Варианты предыдущего объекта очищены";
    notice.style.display="none";
    setText("photo-library-status",this.value?"Загружаем галерею выбранного объекта…":"Сначала выберите объект.");
    if(this.value){
      loadFacts();
      byId("load-photo-library")?.click();
    }else{
      byId("pkp-facts-list").replaceChildren();
      setText("pkp-facts-status","Выберите объект, чтобы проверить его факты.");
    }
    setText("passport-notice",this.value?"Паспорт будет привязан к выбранному объекту. Предыдущий паспорт очищен.":"Сначала выберите объект.");
  });
  async function refreshAuth(){
    try {
      const state = await request("/api/auth/session");
      authUser = state.authenticated ? state.user : null;
      authCsrf = state.csrfToken || "";
      byId("auth-login-form").hidden = !!authUser;
      byId("auth-current").hidden = !authUser;
      byId("pkp-review-panel").hidden = !authUser;
      byId("admin-users-panel").hidden = !authUser || authUser.role !== "admin";
      setText("auth-message", authUser ? "Вход выполнен. Роль: " + authUser.role : "Войдите, чтобы проверять факты объектов и работать с доступами.");
      setText("auth-user-label", authUser ? authUser.displayName + " · " + authUser.login : "");
      if (authUser && authUser.role === "admin") await loadUsers();
      await loadAccessibleProperties();
      if (typeof refreshObjects === "function") await refreshObjects();
      await refreshBulkBatches();
    } catch (error) {
      setText("auth-message", "Авторизация недоступна: " + error.message + ". Проверьте DATABASE_URL и миграции.");
    }
  }
  byId("auth-login-form").addEventListener("submit", async function(event){
    event.preventDefault();
    try {
      const result = await request("/api/auth/login", {
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({login:byId("auth-login").value,password:byId("auth-password").value})
      });
      authCsrf = result.csrfToken || "";
      byId("auth-password").value = "";
      await refreshAuth();
    } catch(error) { setText("auth-message", error.message); }
  });
  byId("auth-logout").addEventListener("click", async function(){
    try {
      await request("/api/auth/logout", {method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},body:"{}"});
      authCsrf = ""; authUser = null; byId("pkp-facts-list").replaceChildren(); await refreshAuth();
    } catch(error) { setText("auth-message", error.message); }
  });
  let factsLoadSequence = 0;
  async function loadFacts(){
    const propertyId = byId("pkp-property-id").value.trim();
    const requestSequence = ++factsLoadSequence;
    if (!/^[0-9a-f-]{36}$/i.test(propertyId)) { setText("pkp-facts-status","Введите корректный UUID объекта."); return; }
    try {
      const result = await request("/api/pkp/properties/" + propertyId + "/facts");
      if (requestSequence !== factsLoadSequence || byId("pkp-property-id").value.trim() !== propertyId) return;
      const list = byId("pkp-facts-list"); list.replaceChildren();
      setText("pkp-facts-status", "Фактов: " + result.facts.length);
      const factCounts={total:result.facts.length,confirmed:result.facts.filter(f=>f.status==="confirmed").length,pending:result.facts.filter(f=>f.status==="pending_review").length,rejected:result.facts.filter(f=>f.status==="rejected").length,other:result.facts.filter(f=>["conflict","stale","unknown"].includes(f.status)).length};
      document.dispatchEvent(new CustomEvent("content-studio:pkp-facts-loaded",{detail:factCounts}));
      result.facts.forEach(function(fact){
        const card = document.createElement("article"); card.className = "photo-card";
        const title = document.createElement("strong");
        title.textContent = fact.fieldKey + " · " + fact.scope + " · " + fact.status;
        card.appendChild(title);
        const value = document.createElement("p"); value.textContent = typeof fact.value === "string" ? fact.value : JSON.stringify(fact.value); card.appendChild(value);
        const evidenceTitle = document.createElement("p"); evidenceTitle.className = "muted"; evidenceTitle.textContent = "Доказательства: " + fact.evidence.length; card.appendChild(evidenceTitle);
        fact.evidence.forEach(function(evidence){
          const excerpt = document.createElement("p"); excerpt.className = "photo-feedback";
          excerpt.textContent = (evidence.sourceName || evidence.sourceUrl || "Источник") + " · " + evidence.evidenceRole + " · " + evidence.observedAt + (evidence.excerpt ? " — " + evidence.excerpt : "");
          card.appendChild(excerpt);
        });
        if (authUser && (authUser.role === "admin" || authUser.role === "reviewer") && ["pending_review","conflict","stale"].includes(fact.status)) {
          const note = document.createElement("textarea"); note.placeholder = "Причина решения (обязательно)"; note.rows = 2; note.style.width = "100%"; note.style.marginTop = "8px"; card.appendChild(note);
          const actions = document.createElement("div"); actions.className = "photo-upload";
          ["confirm","reject"].forEach(function(decision){
            const button = document.createElement("button"); button.type = "button"; button.className = decision === "confirm" ? "primary" : "copy";
            button.textContent = decision === "confirm" ? "Подтвердить" : "Отклонить";
            button.addEventListener("click", async function(){
              if (!note.value.trim()) { setText("pkp-facts-status","Укажите причину решения."); return; }
              const requestPropertyId=String(form.elements.namedItem("propertyId")?.value||"");
              const requestContextSequence=propertyContextSequence;
              button.disabled = true;
              try {
                await request("/api/pkp/facts/" + fact.id + "/review", {
                  method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},
                  body:JSON.stringify({decision:decision,note:note.value.trim()})
                });
                if(!isCurrentPropertyContext(requestPropertyId,requestContextSequence))return;
                await loadFacts();
              } catch(error) { if(isCurrentPropertyContext(requestPropertyId,requestContextSequence)){setText("pkp-facts-status",error.message);button.disabled=false;} }
            });
            actions.appendChild(button);
          });
          card.appendChild(actions);
        }
        const historyButton = document.createElement("button"); historyButton.type = "button"; historyButton.className = "copy"; historyButton.style.marginTop = "8px"; historyButton.textContent = "История решений";
        historyButton.addEventListener("click", async function(){
          try {
            const history = await request("/api/pkp/facts/" + fact.id + "/reviews");
            const block = document.createElement("div"); block.className = "photo-feedback";
            block.textContent = history.reviews.length ? history.reviews.map(function(item){return item.createdAt + " · " + item.reviewerName + " · " + item.decision + " · " + item.note;}).join("\n") : "Решений пока нет.";
            card.appendChild(block);
          } catch(error) { setText("pkp-facts-status",error.message); }
        });
        card.appendChild(historyButton);
        list.appendChild(card);
      });
    } catch(error) {
      if (requestSequence === factsLoadSequence && byId("pkp-property-id").value.trim() === propertyId) {
        setText("pkp-facts-status",error.message);
      }
    }
  }
  byId("pkp-load-facts").addEventListener("click",loadFacts);
  document.addEventListener("content-studio:passport-reviewed",function(){loadFacts();setText("pkp-facts-status","Паспорт проверен. Импортированные факты ожидают отдельного подтверждения.");});
  async function loadUsers(){
    try {
      const result = await request("/api/auth/users");
      const select = byId("admin-grant-user"); select.replaceChildren();
      const placeholder = document.createElement("option"); placeholder.value = ""; placeholder.textContent = "Выберите сотрудника"; select.appendChild(placeholder);
      const list = byId("admin-user-list"); list.replaceChildren();
      result.users.forEach(function(user){
        const option = document.createElement("option"); option.value = user.id; option.textContent = user.displayName + " · " + user.role; select.appendChild(option);
        const item = document.createElement("article"); item.className = "photo-card";
        const label = document.createElement("strong"); label.textContent = user.displayName + " · " + user.role; item.appendChild(label);
        const id = document.createElement("p"); id.className = "muted"; id.textContent = user.login + " · " + user.id; item.appendChild(id);
        const state = document.createElement("p"); state.className = "muted"; state.textContent = user.isActive ? "Активен" : "Отключён"; item.appendChild(state);
        if (user.isActive && user.id !== authUser.id) {
          const deactivate = document.createElement("button"); deactivate.type = "button"; deactivate.className = "copy"; deactivate.textContent = "Отключить сотрудника";
          deactivate.addEventListener("click", async function(){
            if (!confirm("Отключить учётную запись и отозвать все её сессии?")) return;
            try {
              await request("/api/auth/users/" + user.id + "/deactivate", {
                method:"POST",headers:{"X-CSRF-Token":authCsrf,"Content-Type":"application/json"},body:"{}"
              });
              setText("admin-users-status","Учётная запись отключена; её сессии отозваны.");
              await loadUsers();
            } catch(error) { setText("admin-users-status",error.message); }
          });
          item.appendChild(deactivate);
        }
        list.appendChild(item);
      });
    } catch(error) { setText("admin-users-status",error.message); }
  }
  byId("admin-create-user").addEventListener("click",async function(){
    try {
      const result = await request("/api/auth/users",{
        method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},
        body:JSON.stringify({login:byId("admin-new-login").value,displayName:byId("admin-new-name").value,password:byId("admin-new-password").value,role:byId("admin-new-role").value})
      });
      byId("admin-new-password").value = "";
      setText("admin-users-status","Создан сотрудник " + result.user.login);
      await loadUsers();
    } catch(error) { setText("admin-users-status",error.message); }
  });
  byId("admin-grant-property").addEventListener("click",async function(){
    const propertyId = byId("pkp-property-id").value.trim();
    const userId = byId("admin-grant-user").value;
    if (!/^[0-9a-f-]{36}$/i.test(propertyId) || !userId) { setText("admin-users-status","Укажите UUID объекта и сотрудника."); return; }
    try {
      await request("/api/pkp/properties/" + propertyId + "/grants",{
        method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},
        body:JSON.stringify({userId:userId})
      });
      setText("admin-users-status","Доступ к объекту выдан.");
    } catch(error) { setText("admin-users-status",error.message); }
  });
  let selectedBulkBatchId=null;
  let selectedBulkAfterSequence=0;
  function bulkMappingStatusLabel(status){
    const labels={NOT_QUEUED:"не настроено",QUEUED:"в очереди",RUNNING:"выполняется",COMPLETED:"завершено",FAILED:"ошибка"};
    return labels[status]||status||"неизвестно";
  }
  function bulkMappingItemStatusLabel(status){
    const labels={PENDING:"ожидает",APPLIED:"сопоставлено",BLOCKED:"заблокировано",SKIPPED:"пропущено"};
    return labels[status]||status||"—";
  }
  async function refreshBulkBatches(){
    const panel=byId("bulk-publication-panel");
    if(!panel)return;
    panel.hidden=!authUser;
    byId("bulk-import-form").hidden=!authUser||!(authUser.role==="admin"||authUser.role==="reviewer");
    if(!authUser){selectedBulkBatchId=null;selectedBulkAfterSequence=0;byId("bulk-batch-list").replaceChildren();byId("bulk-batch-detail").replaceChildren();byId("bulk-mapping-editor").replaceChildren();return;}
    const list=byId("bulk-batch-list");
    list.replaceChildren();
    byId("bulk-batch-detail").replaceChildren();
    byId("bulk-mapping-editor").replaceChildren();
    try{
      const data=await request("/api/bulk-publication/batches");
      if(!data.batches.length){const empty=document.createElement("p");empty.className="muted";empty.textContent="Пакетов пока нет.";list.append(empty);return;}
      data.batches.forEach(function(batch){
        const card=document.createElement("article");card.className="photo-card";
        const title=document.createElement("strong");title.textContent=batch.sourceFileName+" · "+batch.sourceFormat;card.append(title);
        const meta=document.createElement("p");meta.className="muted";meta.textContent=batch.status+" · "+batch.totalItems+" строк · сопоставление: "+bulkMappingStatusLabel(batch.mappingStatus||"NOT_QUEUED")+" · "+new Date(batch.createdAt).toLocaleString();card.append(meta);
        const open=document.createElement("button");open.type="button";open.className="copy";open.textContent="Открыть строки";
        open.addEventListener("click",function(){loadBulkBatchDetail(batch.id,0);});card.append(open);
        list.append(card);
      });
    }catch(error){const message=document.createElement("p");message.className="muted";message.textContent=error.message;list.append(message);}
  }
  async function loadBulkMappingEditor(batchId){
    const target=byId("bulk-mapping-editor");
    if(!target)return;
    target.replaceChildren();
    if(!authUser||!(authUser.role==="admin"||authUser.role==="reviewer"))return;
    try{
      const context=await request("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"/mapping-context");
      const heading=document.createElement("h3");heading.style.fontSize="14px";heading.textContent="Сопоставление колонок";target.append(heading);
      const note=document.createElement("p");note.className="muted";note.textContent="Выберите соответствие исходных колонок полям системы. Значения останутся непроверенными и не создадут объявления.";target.append(note);
      if(context.snapshot){
        const saved=document.createElement("p");saved.className="muted";saved.textContent="К пакету уже прикреплён неизменяемый снимок сопоставления: "+context.snapshot.templateKey+" · версия "+context.snapshot.templateVersion+". Для изменения создайте новую версию в отдельной операции.";target.append(saved);
        return;
      }
      if(context.batchStatus!=="IMPORTED"){
        const blocked=document.createElement("p");blocked.className="muted";blocked.textContent="Сопоставление можно прикрепить только к импортированному пакету до постановки в очередь.";target.append(blocked);return;
      }
      const name=document.createElement("input");name.placeholder="Название шаблона, например Экспорт агентства";name.maxLength=120;name.style.cssText="width:100%;padding:10px;border:1px solid #dfe3da;border-radius:9px;margin:6px 0";target.append(name);
      const namespace=document.createElement("input");namespace.placeholder="Namespace из реестра, например agency_inventory_v1";namespace.maxLength=160;namespace.value="agency-export";namespace.style.cssText=name.style.cssText;target.append(namespace);
      const notionModeLabel=document.createElement("label");notionModeLabel.style.cssText="display:flex;gap:8px;align-items:flex-start;font-size:12px;color:#596057;margin:10px 0";
      const notionMode=document.createElement("input");notionMode.type="checkbox";notionMode.style.marginTop="2px";
      const notionModeText=document.createElement("span");notionModeText.textContent="Экспорт реестра Notion: один batch = один namespace; сверять namespace из CSV со снимком; требовать подтверждение, совпадение версии и точные ID. Это снимок на момент выгрузки — после изменений в Notion экспортируйте заново.";notionModeLabel.append(notionMode,notionModeText);target.append(notionModeLabel);
      const rows=document.createElement("div");rows.className="photo-grid";rows.style.marginTop="10px";target.append(rows);
      const fields=[["sourceId","Стабильный ID"],["address","Адрес"],["complex","ЖК"],["propertyType","Тип объекта"],["rooms","Комнатность"],["areaM2","Площадь, м²"],["kitchenAreaM2","Площадь кухни, м²"],["floor","Этаж"],["floorsTotal","Этажность"],["priceKopecks","Цена (копейки)"],["verifiedPropertyId","Подтверждённый ID объекта"],["verifiedPassportId","Подтверждённый ID паспорта"],["operatorReviewStatus","Статус проверки оператором"],["identityStatus","Статус сопоставления"],["sourceRevision","Версия исходной записи"],["reviewedSourceRevision","Проверенная версия записи"],["operatorReviewedAt","Дата проверки оператором"],["operatorReviewer","Проверивший сотрудник"],["agencyRelationship","Отношение агентства к объекту"],["city","Город"],["district","Район"]];
      const selects=[];
      context.headers.forEach(function(header){
        const row=document.createElement("div");row.className="photo-card";
        const label=document.createElement("label");label.textContent=header;label.style.cssText="display:block;font-weight:650;margin-bottom:7px;overflow-wrap:anywhere";row.append(label);
        const select=document.createElement("select");select.style.cssText="width:100%;padding:10px;border:1px solid #dfe3da;border-radius:9px";
        const empty=document.createElement("option");empty.value="";empty.textContent="Не сопоставлять";select.append(empty);
        fields.forEach(function(field){const option=document.createElement("option");option.value=field[0];option.textContent=field[1];select.append(option);});
        select.dataset.sourceColumn=header;row.append(select);rows.append(row);selects.push(select);
      });
      const save=document.createElement("button");save.type="button";save.className="copy";save.textContent="Сохранить сопоставление и прикрепить к пакету";save.style.marginTop="12px";target.append(save);
      const status=document.createElement("p");status.className="muted";status.setAttribute("aria-live","polite");target.append(status);
      save.addEventListener("click",async function(){
        const rules=selects.filter(function(select){return !!select.value;}).map(function(select){
          const field=select.value;
          let transformation={type:"trim"};
          if(["rooms","floor","floorsTotal"].includes(field))transformation={type:"integer"};
          if(["areaM2","kitchenAreaM2"].includes(field))transformation=notionMode.checked?{type:"decimal",decimalSeparator:".",scale:2}:{type:"decimal",decimalSeparator:",",scale:2};
          if(field==="priceKopecks")transformation=notionMode.checked?{type:"money_kopecks",decimalSeparator:"."}:{type:"money_kopecks",decimalSeparator:",",groupSeparator:" "};
          if(field==="propertyType"&&notionMode.checked)transformation={type:"enum_map",values:{"Квартира":"apartment"}};
          return {targetField:field,sourceColumn:select.dataset.sourceColumn,transformation:transformation};
        });
        if(!name.value.trim()||!namespace.value.trim()){status.textContent="Укажите название шаблона и источник.";return;}
        if(!rules.some(function(rule){return rule.targetField==="sourceId";})){status.textContent="Обязательно сопоставьте стабильный ID объекта.";return;}
        save.disabled=true;status.textContent="Проверяем сопоставление и сохраняем неизменяемую версию…";
        try{
          const result=await request("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"/mapping-template",{
            method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},
            body:JSON.stringify({name:name.value,sourceNamespace:namespace.value,rules:rules,requiredFields:notionMode.checked?["sourceId","propertyType","areaM2","verifiedPropertyId","verifiedPassportId","operatorReviewStatus","identityStatus","sourceRevision","reviewedSourceRevision","operatorReviewedAt","operatorReviewer","agencyRelationship"]:["sourceId"]})
          });
          status.textContent="Сохранено и прикреплено: версия "+result.template.version+". Значения по-прежнему требуют проверки.";
          await loadBulkMappingEditor(batchId);
        }catch(error){status.textContent=error.message;save.disabled=false;}
      });
    }catch(error){const message=document.createElement("p");message.className="muted";message.textContent=error.message;target.append(message);}
  }
  async function loadBulkBatchDetail(batchId,afterSequence){
    selectedBulkBatchId=batchId;selectedBulkAfterSequence=afterSequence;
    const target=byId("bulk-batch-detail");target.replaceChildren();
    const loading=document.createElement("p");loading.className="muted";loading.textContent="Загружаем строки…";target.append(loading);
    try{
      const data=await request("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"?afterSequence="+afterSequence+"&limit=100");
      target.replaceChildren();
      const heading=document.createElement("h3");heading.style.fontSize="14px";heading.textContent=data.batch.sourceFileName+" · "+data.batch.status;target.append(heading);
      const summary=document.createElement("p");summary.className="muted";
      const statuses=data.batch.statusCounts||{};
      summary.textContent="Всего строк: "+data.batch.totalItems+" · CREATE-кандидаты: "+(data.batch.actionCounts.CREATE||0)+" · UPDATE-кандидаты: "+(data.batch.actionCounts.UPDATE_CANDIDATE||0)+" · NOOP: "+(data.batch.actionCounts.NOOP||0)+" · конфликты: "+(data.batch.actionCounts.CONFLICT||0)+" · на проверке: "+(statuses.NEEDS_REVIEW||0)+" · заблокировано: "+(statuses.BLOCKED||0)+" · ожидают: "+(statuses.PENDING||0);
      target.append(summary);
      const mappingCounts=data.batch.mappingCounts||{};
      const mappingSummary=document.createElement("p");mappingSummary.className="muted";
      const mappingStatus=data.batch.mappingStatus||"NOT_QUEUED";
      mappingSummary.textContent=mappingStatus==="NOT_QUEUED"
        ?"Сопоставление: ещё не настроено."
        :"Сопоставление: "+bulkMappingStatusLabel(mappingStatus)+" · применено: "+(mappingCounts.APPLIED||0)+" · заблокировано: "+(mappingCounts.BLOCKED||0)+" · ожидают: "+(mappingCounts.PENDING||0)+" · пропущено: "+(mappingCounts.SKIPPED||0)+" · позиция: "+(data.batch.mappingNextSequence||1)+"/"+(data.batch.totalItems+1);
      target.append(mappingSummary);
      try {
        const preparationData=await request("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"/preparation?afterSequence="+afterSequence+"&limit=100");
        const progress=preparationData.progress||{};
        const counts=progress.counts||{};
        const preparation=document.createElement("p");preparation.className="muted";
        preparation.textContent="Подготовка черновиков: "+(progress.status||"NOT_QUEUED")
          +" · создано на проверку: "+(counts.GENERATED_NEEDS_REVIEW||0)
          +" · заблокировано: "+(counts.BLOCKED||0)
          +" · ошибок: "+(counts.FAILED||0)
          +" · ожидают: "+(counts.PENDING||0)
          +" · обработка: "+(counts.PROCESSING||0)
          +" · позиция: "+(progress.nextSequence||1)+"/"+(progress.totalItems+1);
        target.append(preparation);
        const preparedItems=preparationData.items||[];
        if(preparedItems.length){
          const details=document.createElement("details");details.style.marginTop="10px";
          const summary=document.createElement("summary");summary.textContent="Результаты подготовки · показано "+preparedItems.length+" строк";details.append(summary);
          preparedItems.forEach(function(item){
            const row=document.createElement("article");row.className="photo-card";row.style.marginTop="8px";
            const heading=document.createElement("strong");
            heading.textContent="#"+item.rowNumber+" · "+(item.sourceId||"без ID")+" · "+item.status;
            row.append(heading);
            (item.issues||[]).forEach(function(issue){
              const message=document.createElement("p");message.className="photo-feedback";
              message.textContent=issue.code+": "+issue.message;row.append(message);
            });
            const variants=item.result&&Array.isArray(item.result.variants)?item.result.variants:[];
            variants.slice(0,3).forEach(function(variant,index){
              const editor=document.createElement("div");editor.className="photo-card";editor.style.marginTop="8px";
              const draftHeading=document.createElement("strong");
              draftHeading.textContent="Вариант "+(index+1)+" · "+(variant.complianceStatus||"требует проверки");
              editor.append(draftHeading);
              const titleLabel=document.createElement("label");titleLabel.textContent="Заголовок";titleLabel.style.display="block";titleLabel.style.marginTop="8px";
              const titleInput=document.createElement("input");titleInput.type="text";titleInput.maxLength=200;titleInput.value=String(variant.title||"");titleInput.style.cssText="width:100%;padding:10px;border:1px solid #dfe3da;border-radius:9px;margin-top:4px";
              titleLabel.append(titleInput);editor.append(titleLabel);
              const descriptionLabel=document.createElement("label");descriptionLabel.textContent="Описание";descriptionLabel.style.display="block";descriptionLabel.style.marginTop="8px";
              const descriptionInput=document.createElement("textarea");descriptionInput.maxLength=20000;descriptionInput.rows=8;descriptionInput.value=String(variant.description||"");descriptionInput.style.cssText="width:100%;padding:10px;border:1px solid #dfe3da;border-radius:9px;margin-top:4px";
              descriptionLabel.append(descriptionInput);editor.append(descriptionLabel);
              const actions=document.createElement("div");actions.className="photo-upload";actions.style.marginTop="8px";
              const save=document.createElement("button");save.type="button";save.className="copy";save.textContent="Сохранить правки новой версией";save.disabled=typeof variant.id!=="string"||!variant.id;
              const status=document.createElement("span");status.className="muted";status.setAttribute("aria-live","polite");
              save.addEventListener("click",async function(){
                const title=titleInput.value.trim(),description=descriptionInput.value.trim();
                if(!title||!description){status.textContent="Заполните заголовок и описание.";return;}
                save.disabled=true;status.textContent="Сохраняем новую версию…";
                try{
                  const response=await fetch("/api/versions/"+encodeURIComponent(variant.id),{
                    method:"PUT",credentials:"same-origin",
                    headers:{"Content-Type":"application/json","X-CSRF-Token":authCsrf},
                    body:JSON.stringify({title,description})
                  });
                  let result={};try{result=await response.json();}catch{}
                  if(!response.ok)throw new Error(result.error||("HTTP "+response.status));
                  variant.id=result.versionId;variant.title=title;variant.description=description;variant.complianceStatus=result.complianceStatus||"REVIEW";
                  draftHeading.textContent="Вариант "+(index+1)+" · "+variant.complianceStatus;
                  status.textContent="Сохранено отдельной версией. Требуется повторная проверка.";
                }catch(error){status.textContent=error.message;}
                finally{save.disabled=typeof variant.id!=="string"||!variant.id;}
              });
              actions.append(save,status);editor.append(actions);row.append(editor);
            });
            details.append(row);
          });
          target.append(details);
        }
        if(authUser&&(authUser.role==="admin"||authUser.role==="reviewer")){
          const prepStatus=String(progress.status||"NOT_QUEUED");
          const preparationEligible=data.batch.status==="COMPLETED"&&mappingStatus==="COMPLETED";
          const prepAction=preparationEligible?(prepStatus==="NOT_QUEUED"||prepStatus==="PAUSED"?"queue":(prepStatus==="QUEUED"||prepStatus==="RUNNING")?"pause":null):null;
          if(prepAction){
            const prepButton=document.createElement("button");prepButton.type="button";prepButton.className="copy";prepButton.style.marginTop="10px";
            prepButton.textContent=prepAction==="queue"?"Запустить подготовку черновиков":"Приостановить подготовку черновиков";
            prepButton.addEventListener("click",async function(){
              prepButton.disabled=true;
              try{
                const response=await fetch("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"/preparation/"+prepAction,{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":authCsrf}});
                let result={};try{result=await response.json();}catch{}
                if(!response.ok)throw new Error(result.error||("HTTP "+response.status));
                await refreshBulkBatches();await loadBulkBatchDetail(batchId,afterSequence);
              }catch(error){prepButton.disabled=false;const message=document.createElement("p");message.className="muted";message.textContent=error.message;target.append(message);}
            });
            target.append(prepButton);
            const prepNote=document.createElement("p");prepNote.className="muted";prepNote.textContent="Генерация создаёт только черновики для проверки сотрудником. Публикация на Avito не выполняется.";target.append(prepNote);
          }
        }
      } catch(error) {
        const preparation=document.createElement("p");preparation.className="muted";
        preparation.textContent="Статус подготовки пока недоступен: "+error.message;
        target.append(preparation);
      }
      await loadBulkMappingEditor(batchId);
      const warning=document.createElement("p");warning.className="muted";warning.textContent="Важно: сравнение с существующим каталогом не выполнено. CREATE/UPDATE — предварительные действия. Фоновая проверка не создаёт объявления и не подтверждает факты: без сопоставления полей, проверенного паспорта и сверки каталога запись останется на ручной проверке.";target.append(warning);
      if(authUser&&(authUser.role==="admin"||authUser.role==="reviewer")){
        const action=document.createElement("button");action.type="button";action.className="copy";
        const hasMappingSnapshot=mappingStatus!=="NOT_QUEUED";
        const actionName=(data.batch.status==="IMPORTED"||data.batch.status==="PAUSED")
          ?(hasMappingSnapshot?"queue":null)
          :(data.batch.status==="QUEUED"||data.batch.status==="RUNNING")?"pause":null;
        if(actionName){
          action.textContent=actionName==="queue"?"Поставить в очередь офлайн-проверки":"Приостановить пакет";
          action.addEventListener("click",async function(){
            action.disabled=true;
            try{
              const response=await fetch("/api/bulk-publication/batches/"+encodeURIComponent(batchId)+"/"+actionName,{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":authCsrf}});
              let result={};try{result=await response.json();}catch{}
              if(!response.ok)throw new Error(result.error||("HTTP "+response.status));
              await refreshBulkBatches();await loadBulkBatchDetail(batchId,afterSequence);
            }catch(error){action.disabled=false;const message=document.createElement("p");message.className="muted";message.textContent=error.message;target.append(message);}
          });
          target.append(action);
        }else if((data.batch.status==="IMPORTED"||data.batch.status==="PAUSED")&&!hasMappingSnapshot){
          const mappingRequired=document.createElement("p");mappingRequired.className="muted";
          mappingRequired.textContent="Сначала настройте и прикрепите сопоставление колонок. Без него пакет нельзя запускать в обработку.";
          target.append(mappingRequired);
        }
      }
      const table=document.createElement("div");table.className="photo-grid";
      data.items.forEach(function(item){
        const row=document.createElement("article");row.className="photo-card";
        const label=document.createElement("strong");label.textContent="#"+item.rowNumber+" · "+(item.sourceId||"без ID")+" · "+item.action;row.append(label);
        const state=document.createElement("p");state.className="muted";state.textContent="Статус: "+item.status+" · сопоставление: "+(mappingStatus==="NOT_QUEUED"?"не настроено":bulkMappingItemStatusLabel(item.mappingStatus||"PENDING"));row.append(state);
        const fields=Object.entries(item.values||{}).slice(0,8).map(([key,value])=>key+": "+value).join(" · ");
        const values=document.createElement("p");values.className="photo-feedback";values.textContent="Исходные значения: "+fields;row.append(values);
        const mappedEntries=Object.entries(item.mappedFields||{});
        if(mappedEntries.length){
          const mapped=document.createElement("p");mapped.className="photo-feedback";
          mapped.textContent="После сопоставления (значения ещё не проверены): "+mappedEntries.slice(0,10).map(([key,value])=>key+": "+(value==null?"—":String(value))).join(" · ");
          row.append(mapped);
        }
        (item.mappingIssues||[]).forEach(function(issue){
          const problem=document.createElement("p");problem.className="photo-feedback";problem.textContent="Ошибка сопоставления · "+issue.code+": "+issue.message;row.append(problem);
        });
        (item.issues||[]).forEach(function(issue){const problem=document.createElement("p");problem.className="photo-feedback";problem.textContent=issue.code+": "+issue.message;row.append(problem);});
        const provenanceEntries=Object.entries(item.fieldProvenance||{});
        if(provenanceEntries.length){
          const details=document.createElement("details");
          const summary=document.createElement("summary");summary.textContent="Происхождение сопоставленных полей";details.append(summary);
          provenanceEntries.slice(0,10).forEach(function([field,provenance]){
            const detail=provenance||{};
            const line=document.createElement("p");line.className="photo-feedback";
            line.textContent=field+" · колонка: "+(detail.sourceColumn||"—")+" · исходное значение: "+(detail.rawValue==null?"—":String(detail.rawValue))+" · преобразование: "+(detail.transformation||"—")+" · версия шаблона: "+(detail.templateVersion||"—");
            details.append(line);
          });
          row.append(details);
        }
        table.append(row);
      });
      target.append(table);
      if(data.items.length===100){
        const more=document.createElement("button");more.type="button";more.className="copy";more.textContent="Следующие 100 строк";
        more.addEventListener("click",function(){loadBulkBatchDetail(batchId,data.nextAfterSequence);});target.append(more);
      }
    }catch(error){target.replaceChildren();const message=document.createElement("p");message.className="muted";message.textContent=error.message;target.append(message);}
  }
  let bulkImportIdempotencyKey=null;
  byId("bulk-import-file")?.addEventListener("change",function(){bulkImportIdempotencyKey=null;});
  byId("bulk-refresh")?.addEventListener("click",async function(){
    await refreshBulkBatches();
    if(selectedBulkBatchId)await loadBulkBatchDetail(selectedBulkBatchId,selectedBulkAfterSequence);
  });
  byId("bulk-import-form")?.addEventListener("submit",async function(event){
    event.preventDefault();
    const file=byId("bulk-import-file").files[0];
    const sourceIdColumn=byId("bulk-source-id-column").value.trim();
    if(!file||!sourceIdColumn){setText("bulk-import-status","Выберите файл и укажите столбец ID.");return;}
    if(authUser.role!=="admin"&&authUser.role!=="reviewer"){setText("bulk-import-status","Для загрузки требуется роль reviewer или admin.");return;}
    const button=byId("bulk-import-submit");button.disabled=true;setText("bulk-import-status","Читаем файл и сохраняем пакет…");
    try{
      if(!bulkImportIdempotencyKey)bulkImportIdempotencyKey=crypto.randomUUID();
      const response=await fetch("/api/bulk-publication/batches/import",{method:"POST",credentials:"same-origin",headers:{
        "Content-Type":file.type||"application/octet-stream","X-CSRF-Token":authCsrf,
        "X-File-Name":encodeURIComponent(file.name),"X-Source-ID-Column":sourceIdColumn,
        "Idempotency-Key":bulkImportIdempotencyKey
      },body:file});
      let result={};try{result=await response.json();}catch{}
      if(!response.ok)throw new Error(result.error||("HTTP "+response.status));
      setText("bulk-import-status","Пакет сохранён: "+result.totalItems+" строк. Существующий каталог не сверялся; публикации не было.");
      byId("bulk-import-file").value="";
      bulkImportIdempotencyKey=null;
      await refreshBulkBatches();
      await loadBulkBatchDetail(result.batchId,0);
    }catch(error){setText("bulk-import-status",error.message);}
    finally{button.disabled=false;}
  });
  refreshAuth();
})();
</script></body></html>`;

function sendJson(
  res: import("node:http").ServerResponse,
  status: number,
  value: unknown,
  headers: Record<string, string | string[]> = {},
): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
  res.end(JSON.stringify(value));
}
function readRawBody(req: import("node:http").IncomingMessage, maxBytes = 10 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks:Buffer[]=[];let total=0,tooLarge=false;
    req.on("data",(chunk:Buffer)=>{total+=chunk.length;if(total>maxBytes){tooLarge=true;chunks.length=0;return;}if(!tooLarge)chunks.push(chunk);});
    req.on("end",()=>tooLarge?reject(new Error("Request body exceeds the configured byte limit")):resolve(Buffer.concat(chunks,total)));
    req.on("error",reject);
  });
}
function readBody(req: import("node:http").IncomingMessage, maxBytes = 32_000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf8");
      if (body.length > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try { resolve(JSON.parse(body)); } catch { reject(new Error("Invalid JSON request")); }
    });
    req.on("error", reject);
  });
}
function readCookie(req: import("node:http").IncomingMessage, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return undefined;
}
function isSameOrigin(req: import("node:http").IncomingMessage): boolean {
  const origin = req.headers.origin;
  const hostHeader = req.headers.host;
  if (typeof origin !== "string" || typeof hostHeader !== "string") return false;
  try {
    const parsed = new URL(origin);
    const expectedProtocol = req.socket instanceof TLSSocket ? "https:" : "http:";
    return parsed.protocol === expectedProtocol && parsed.host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}
function authCookieHeaders(req: import("node:http").IncomingMessage, sessionToken: string, csrfToken: string): Record<string, string[]> {
  const secure = req.socket instanceof TLSSocket ? "; Secure" : "";
  return {
    "set-cookie": [
      "cs_session=" + sessionToken + "; Path=/api; HttpOnly; SameSite=Strict; Max-Age=28800" + secure,
      "cs_csrf=" + csrfToken + "; Path=/api; SameSite=Strict; Max-Age=28800" + secure,
    ],
  };
}
function clearAuthCookieHeaders(req: import("node:http").IncomingMessage): Record<string, string[]> {
  const secure = req.socket instanceof TLSSocket ? "; Secure" : "";
  return {
    "set-cookie": [
      "cs_session=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0" + secure,
      "cs_csrf=; Path=/api; SameSite=Strict; Max-Age=0" + secure,
    ],
  };
}
function allowLoginAttempt(key: string): boolean {
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
    if (loginAttempts.size > 1000) {
      for (const [candidate, value] of loginAttempts) if (value.resetAt <= now) loginAttempts.delete(candidate);
      while (loginAttempts.size > 1000) loginAttempts.delete(loginAttempts.keys().next().value as string);
    }
    return true;
  }
  if (current.count >= 5) return false;
  current.count += 1;
  return true;
}

async function resolveEmployeeSession(req: import("node:http").IncomingMessage) {
  if (!employeeAuthStore) return undefined;
  const token = readCookie(req, "cs_session");
  return token ? employeeAuthStore.resolveSession(sha256Hex(token)) : undefined;
}
function hasValidCsrf(req: import("node:http").IncomingMessage, csrfHash: string): boolean {
  if (!isSameOrigin(req)) return false;
  const header = req.headers["x-csrf-token"];
  const cookie = readCookie(req, "cs_csrf");
  return typeof header === "string" && !!cookie && header === cookie &&
    verifyTokenAgainstHash(header, csrfHash);
}

async function requirePhotoEmployee(
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
  write = false,
) {
  const session = await resolveEmployeeSession(req);
  if (!session) {
    sendJson(res, 401, { error: "Требуется авторизация сотрудника с доступом к фотографиям" });
    return undefined;
  }
  if (write && session.user.role !== "admin" && session.user.role !== "reviewer") {
    sendJson(res, 403, { error: "Для изменения фотографий нужна роль администратора или проверяющего сотрудника" });
    return undefined;
  }
  if (write && !hasValidCsrf(req, session.csrfTokenHash)) {
    sendJson(res, 403, { error: "CSRF validation failed." });
    return undefined;
  }
  return session;
}

async function requirePhotoPropertyAccess(
  res: import("node:http").ServerResponse,
  session: NonNullable<Awaited<ReturnType<typeof resolveEmployeeSession>>>,
  propertyId: string,
): Promise<boolean> {
  const property = await pool!.query("SELECT id FROM properties WHERE id=$1::uuid", [propertyId]);
  if (!property.rows.length) {
    sendJson(res, 404, { error: "Объект не найден" });
    return false;
  }
  if (session.user.role !== "admin" && !await employeeAuthStore!.hasPropertyGrant(session.user.id, propertyId)) {
    sendJson(res, 404, { error: "Объект не найден или доступ не выдан" });
    return false;
  }
  return true;
}

/** Recheck photo-write identity and property grant inside the final DB transaction. */
async function lockPhotoWriteAuthorization(
  client: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
  session: NonNullable<Awaited<ReturnType<typeof resolveEmployeeSession>>>,
  propertyId: string,
): Promise<boolean> {
  const actor = await client.query(
    `SELECT id,role FROM content_studio_users
     WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')
     FOR SHARE`,
    [session.user.id],
  );
  if (!actor.rows.length) return false;
  const role = String(actor.rows[0]!.role);
  if (role === "reviewer") {
    const grant = await client.query(
      `SELECT user_id FROM content_studio_property_grants
       WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE`,
      [session.user.id, propertyId],
    );
    if (!grant.rows.length) return false;
  } else if (role !== "admin") {
    return false;
  }
  const property = await client.query(
    "SELECT id FROM properties WHERE id=$1::uuid FOR UPDATE",
    [propertyId],
  );
  return property.rows.length > 0;
}
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/demo") {
      const page = await readFile(demoPagePath, "utf8");
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      });
      res.end(page);
      return;
    }
    if (req.method === "GET" && req.url === "/api/demo/catalog") {
      res.writeHead(200, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow",
      });
      res.end(JSON.stringify(demoCatalog));
      return;
    }
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
    }
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { status: "ok", openaiConfigured: !!apiKey, databaseConfigured: !!contentStore, model: modelName });
      return;
    }
    if (req.method === "GET" && req.url === "/api/auth/session") {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      const rawSession = readCookie(req, "cs_session");
      const session = rawSession ? await employeeAuthStore.resolveSession(sha256Hex(rawSession)) : undefined;
      if (!session) {
        sendJson(res, 200, { authenticated: false });
        return;
      }
      let csrfToken = readCookie(req, "cs_csrf");
      if (!csrfToken || !verifyTokenAgainstHash(csrfToken, session.csrfTokenHash)) {
        csrfToken = createOpaqueSessionToken();
        await employeeAuthStore.rotateCsrfToken(session.sessionId, sha256Hex(csrfToken));
      }
      const secure = req.socket instanceof TLSSocket ? "; Secure" : "";
      sendJson(res, 200, {
        authenticated: true,
        user: { id: session.user.id, login: session.user.login, displayName: session.user.displayName, role: session.user.role },
        csrfToken,
      }, { "set-cookie": ["cs_csrf=" + csrfToken + "; Path=/api; SameSite=Strict; Max-Age=28800" + secure] });
      return;
    }

    if (req.method === "POST" && req.url === "/api/auth/login") {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      if (!isSameOrigin(req)) { sendJson(res, 403, { error: "Origin check failed." }); return; }
      const remoteKey = req.socket.remoteAddress ?? "unknown";
      if (!allowLoginAttempt(remoteKey)) { sendJson(res, 429, { error: "Too many login attempts. Try again later." }); return; }
      const raw = await readBody(req, 4096);
      if (!isObject(raw) || typeof raw.login !== "string" || typeof raw.password !== "string" || raw.password.length > 1024) {
        sendJson(res, 400, { error: "Invalid login request." }); return;
      }
      let account;
      try {
        account = await employeeAuthStore.findActiveUserByLogin(normalizeEmployeeLogin(raw.login));
      } catch {
        account = undefined;
      }
      const passwordHash = account?.passwordHash ?? await dummyPasswordHashPromise;
      const passwordOk = await verifyEmployeePassword(raw.password, passwordHash);
      if (!account || !passwordOk) {
        sendJson(res, 401, { error: "Invalid login or password." });
        return;
      }
      loginAttempts.delete(remoteKey);
      const previousSessionToken = readCookie(req, "cs_session");
      if (previousSessionToken) await employeeAuthStore.revokeSession(sha256Hex(previousSessionToken));
      const sessionToken = createOpaqueSessionToken();
      const csrfToken = createOpaqueSessionToken();
      await employeeAuthStore.createSession({
        userId: account.id,
        tokenHash: sha256Hex(sessionToken),
        csrfTokenHash: sha256Hex(csrfToken),
        expiresAt: new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      });
      sendJson(res, 200, {
        authenticated: true,
        user: { id: account.id, login: account.login, displayName: account.displayName, role: account.role },
        csrfToken,
      }, authCookieHeaders(req, sessionToken, csrfToken));
      return;
    }

    if (req.method === "POST" && req.url === "/api/auth/logout") {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      if (!isSameOrigin(req)) { sendJson(res, 403, { error: "Origin check failed." }); return; }
      const rawSession = readCookie(req, "cs_session");
      if (!rawSession) { sendJson(res, 401, { error: "Authentication required." }, clearAuthCookieHeaders(req)); return; }
      const session = await employeeAuthStore.resolveSession(sha256Hex(rawSession));
      if (!session) { sendJson(res, 401, { error: "Authentication required." }, clearAuthCookieHeaders(req)); return; }
      const csrfHeader = req.headers["x-csrf-token"];
      const csrfCookie = readCookie(req, "cs_csrf");
      if (typeof csrfHeader !== "string" || !csrfCookie || csrfHeader !== csrfCookie ||
          !verifyTokenAgainstHash(csrfHeader, session.csrfTokenHash)) {
        sendJson(res, 403, { error: "CSRF validation failed." }); return;
      }
      await employeeAuthStore.revokeSession(sha256Hex(rawSession));
      sendJson(res, 200, { authenticated: false }, clearAuthCookieHeaders(req));
      return;
    }

    const bulkMappingContextMatch = req.method === "GET"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/mapping-context$/i.exec(req.url ?? "")
      : null;
    if (bulkMappingContextMatch) {
      if (!pool || !bulkBatchStore || !bulkMappingTemplateStore) { sendJson(res,503,{error:"Bulk mapping requires DATABASE_URL and migrations 0068–0070."}); return; }
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      const batchId=bulkMappingContextMatch[1]!;
      const batch=await bulkBatchStore.getBatch(batchId,session.user.id);
      if(!batch){sendJson(res,404,{error:"Batch not found."});return;}
      const source=await pool.query("SELECT source_headers FROM bulk_publication_batches WHERE id=$1::uuid AND created_by_user_id=$2::uuid",[batchId,session.user.id]);
      const headers=source.rows[0]?.source_headers;
      if(!Array.isArray(headers)){sendJson(res,409,{error:"This batch has no saved source headers; re-import it before mapping."});return;}
      const snapshot=await pool.query("SELECT t.template_key,s.template_version,s.snapshot_sha256 FROM bulk_publication_batch_mapping_snapshots s JOIN bulk_publication_mapping_templates t ON t.id=s.template_id WHERE s.batch_id=$1::uuid AND s.owner_user_id=$2::uuid",[batchId,session.user.id]);
      sendJson(res,200,{batchStatus:batch.status,headers,templates:await bulkMappingTemplateStore.listLatest(session.user.id,50),
        snapshot:snapshot.rows[0]?{templateKey:String(snapshot.rows[0].template_key??""),templateVersion:Number(snapshot.rows[0].template_version),snapshotSha256:String(snapshot.rows[0].snapshot_sha256)}:null});
      return;
    }

    const bulkMappingCreateMatch = req.method === "POST"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/mapping-template$/i.exec(req.url ?? "")
      : null;
    if (bulkMappingCreateMatch) {
      if(!pool||!bulkBatchStore||!bulkMappingTemplateStore){sendJson(res,503,{error:"Bulk mapping requires DATABASE_URL and migrations 0068–0070."});return;}
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      if(session.user.role!=="admin"&&session.user.role!=="reviewer"){sendJson(res,403,{error:"Reviewer or administrator role required."});return;}
      if(!hasValidCsrf(req,session.csrfTokenHash)){sendJson(res,403,{error:"CSRF validation failed."});return;}
      const batchId=bulkMappingCreateMatch[1]!;
      const batch=await bulkBatchStore.getBatch(batchId,session.user.id);
      if(!batch){sendJson(res,404,{error:"Batch not found."});return;}
      if(batch.status!=="IMPORTED"){sendJson(res,409,{error:"A mapping can only be attached to an imported batch."});return;}
      const source=await pool.query("SELECT source_headers FROM bulk_publication_batches WHERE id=$1::uuid AND created_by_user_id=$2::uuid",[batchId,session.user.id]);
      const headers=source.rows[0]?.source_headers;
      if(!Array.isArray(headers)){sendJson(res,409,{error:"This batch has no saved source headers; re-import it before mapping."});return;}
      const raw=await readBody(req,128_000);
      if(!isObject(raw)||typeof raw.name!=="string"||typeof raw.sourceNamespace!=="string"||!Array.isArray(raw.rules)||raw.rules.length<1||raw.rules.length>128
        ||!Array.isArray(raw.requiredFields)||!raw.requiredFields.every(x=>typeof x==="string"&&BULK_CANONICAL_FIELDS.includes(x as BulkCanonicalField))){
        sendJson(res,400,{error:"Invalid mapping template payload."});return;
      }
      const rules=raw.rules as BulkFieldMappingRule[];
      const templateKey=randomUUID();
      const definition={templateId:templateKey,templateVersion:1,sourceNamespace:raw.sourceNamespace.trim(),
        headerFingerprint:fingerprintBulkHeaders(headers as string[]),rules,requiredFields:raw.requiredFields as BulkCanonicalField[]};
      try{
        const template=await bulkMappingTemplateStore.createVersion({ownerUserId:session.user.id,createdByUserId:session.user.id,
          templateKey,expectedLatestVersion:0,name:raw.name,sourceHeaders:headers as string[],definition});
        const snapshot=await bulkMappingTemplateStore.applyToBatch({ownerUserId:session.user.id,createdByUserId:session.user.id,
          batchId,templateKey,version:template.version});
        sendJson(res,201,{template:{templateKey:template.templateKey,version:template.version,name:template.name},snapshotSha256:snapshot.snapshotSha256});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Mapping could not be saved."});}
      return;
    }

    const bulkBatchImport = req.method === "POST" && req.url === "/api/bulk-publication/batches/import";
    if (bulkBatchImport) {
      if (!bulkBatchStore || !employeeAuthStore) {
        sendJson(res, 503, { error: "Bulk Publication requires DATABASE_URL and migrations 0068–0070." }); return;
      }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin" && session.user.role !== "reviewer") {
        sendJson(res, 403, { error: "Reviewer or administrator role required." }); return;
      }
      if (!hasValidCsrf(req, session.csrfTokenHash)) {
        sendJson(res, 403, { error: "CSRF validation failed." }); return;
      }
      const idempotencyKey = req.headers["idempotency-key"];
      const sourceIdColumn = req.headers["x-source-id-column"];
      const rawName = req.headers["x-file-name"];
      if (typeof idempotencyKey !== "string" || idempotencyKey.trim().length < 8 || idempotencyKey.length > 160 ||
          typeof sourceIdColumn !== "string" || !sourceIdColumn.trim() || sourceIdColumn.length > 128 ||
          typeof rawName !== "string") {
        sendJson(res, 400, { error: "Idempotency-Key, X-Source-ID-Column and X-File-Name headers are required." }); return;
      }
      let sourceFileName = rawName;
      try { sourceFileName = decodeURIComponent(rawName); } catch { /* use the original header value */ }
      const extension = sourceFileName.toLowerCase().split(".").pop();
      if (extension !== "csv" && extension !== "xlsx") {
        sendJson(res, 415, { error: "Поддерживаются только CSV и XLSX." }); return;
      }
      try {
        const bytes = await readRawBody(req, 32 * 1024 * 1024);
        const sourceSha256 = createHash("sha256").update(bytes).digest("hex");
        let parsed: ReturnType<typeof parseBulkCsv>;
        if (extension === "csv") {
          const csvText = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          parsed = parseBulkCsv(csvText);
        } else {
          const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
          const { tmpdir } = await import("node:os");
          const { join } = await import("node:path");
          const temporaryDirectory = await mkdtemp(join(tmpdir(), "avito-bulk-xlsx-"));
          const temporaryFile = join(temporaryDirectory, "inventory.xlsx");
          try {
            await writeFile(temporaryFile, bytes, { flag: "wx" });
            parsed = await parseBulkXlsx(temporaryFile);
          } finally {
            await rm(temporaryDirectory, { recursive: true, force: true });
          }
        }
        const plan = buildBulkImportPlan(parsed, sourceIdColumn.trim());
        const result = await bulkBatchStore.createBatch({
          createdByUserId: session.user.id,
          idempotencyKey: idempotencyKey.trim(),
          sourceFileName,
          sourceFormat: extension === "csv" ? "CSV" : "XLSX",
          sourceSha256,
          batchFingerprint: plan.batchFingerprint,
          sourceHeaders: parsed.headers,
          items: plan.items,
        });
        sendJson(res, result.created ? 201 : 200, {
          ...result,
          counts: plan.counts,
          headers: parsed.headers,
          comparison: "NOT_PERFORMED",
          note: "Это предварительный импорт. Существующий каталог объектов и объявлений ещё не сверялся; CREATE означает только кандидата на создание. Никакие объекты, объявления или данные Avito не изменены.",
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Bulk import failed.";
        const status = /exceeds|between|limit|too large/i.test(message) ? 413
          : /Idempotency key was already used/i.test(message) ? 409
          : /CSV syntax|CSV is empty|XLSX|worksheet|source ID column|duplicate column|empty column|UTF-8|row limit|column limit/i.test(message) ? 400
          : 500;
        sendJson(res, status, { error: status === 500 ? "Bulk batch could not be persisted." : message });
      }
      return;
    }

    if (req.method === "GET" && req.url === "/api/bulk-publication/batches") {
      if (!bulkBatchStore) { sendJson(res, 503, { error: "Bulk Publication requires DATABASE_URL and migrations 0068–0070." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      sendJson(res, 200, { batches: await bulkBatchStore.listBatches(session.user.id, 50) });
      return;
    }

    const bulkBatchDetailMatch = req.method === "GET"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\?.*)?$/i.exec(req.url ?? "")
      : null;
    if (bulkBatchDetailMatch) {
      if (!bulkBatchStore) { sendJson(res, 503, { error: "Bulk Publication requires DATABASE_URL and migrations 0068–0070." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const url = new URL(req.url ?? "/", "http://localhost");
      const batchId = bulkBatchDetailMatch[1]!;
      const batch = await bulkBatchStore.getBatch(batchId, session.user.id);
      if (!batch) { sendJson(res, 404, { error: "Batch not found." }); return; }
      const afterSequence = Number(url.searchParams.get("afterSequence") ?? "0");
      const limit = Number(url.searchParams.get("limit") ?? "100");
      try {
        const items = await bulkBatchStore.listItems({ batchId, userId: session.user.id, afterSequence, limit });
        sendJson(res, 200, { batch, items, nextAfterSequence: items.length ? items[items.length - 1]!.sequenceNo : afterSequence });
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : "Invalid pagination." });
      }
      return;
    }

    const bulkPreparationActionMatch = req.method === "POST"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/preparation\/(queue|pause)$/i.exec(req.url ?? "")
      : null;
    if(bulkPreparationActionMatch){
      if(!bulkPreparationStore){
        sendJson(res,503,{error:"Bulk preparation requires DATABASE_URL and migration 0071."});return;
      }
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      if(session.user.role!=="admin"&&session.user.role!=="reviewer"){
        sendJson(res,403,{error:"Reviewer or administrator role required."});return;
      }
      if(!hasValidCsrf(req,session.csrfTokenHash)){
        sendJson(res,403,{error:"CSRF validation failed."});return;
      }
      const batchId=bulkPreparationActionMatch[1]!;
      const action=bulkPreparationActionMatch[2]!;
      if(action==="queue"&&!bulkPreparationProcessor){
        sendJson(res,503,{error:"Starting preparation requires OPENAI_API_KEY."});return;
      }
      const changed=action==="queue"
        ? await bulkPreparationStore.queuePreparation(batchId,session.user.id)
        : await bulkPreparationStore.pausePreparation(batchId,session.user.id);
      if(!changed){sendJson(res,409,{error:"Preparation cannot perform this action in its current state."});return;}
      if(action==="queue")ensureBulkPreparationWorker();
      const progress=await bulkPreparationStore.getProgress(batchId,session.user.id);
      sendJson(res,200,{action,progress});
      return;
    }

    const bulkPreparationProgressMatch = req.method === "GET"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/preparation(?:\?.*)?$/i.exec(req.url ?? "")
      : null;
    if (bulkPreparationProgressMatch) {
      if (!bulkPreparationStore) { sendJson(res, 503, { error: "Bulk preparation requires DATABASE_URL and migration 0071." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const batchId = bulkPreparationProgressMatch[1]!;
      const url = new URL(req.url ?? "/", "http://localhost");
      const afterSequence = Number(url.searchParams.get("afterSequence") ?? "0");
      const limit = Number(url.searchParams.get("limit") ?? "100");
      try {
        const progress = await bulkPreparationStore.getProgress(batchId, session.user.id);
        if (!progress) { sendJson(res, 404, { error: "Batch not found." }); return; }
        const items = await bulkPreparationStore.listPreparationItems({
          batchId,userId:session.user.id,afterSequence,limit,
        });
        sendJson(res, 200, {
          progress,items,
          nextAfterSequence:items.length ? items[items.length - 1]!.sequenceNo : afterSequence,
        });
      } catch (error) {
        sendJson(res, 400, { error:error instanceof Error ? error.message : "Invalid preparation pagination." });
      }
      return;
    }

    const bulkBatchActionMatch = req.method === "POST"
      ? /^\/api\/bulk-publication\/batches\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/(queue|pause)$/i.exec(req.url ?? "")
      : null;
    if (bulkBatchActionMatch) {
      if (!bulkBatchStore) { sendJson(res, 503, { error: "Bulk Publication requires DATABASE_URL and migrations 0068–0070." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin" && session.user.role !== "reviewer") {
        sendJson(res, 403, { error: "Reviewer or administrator role required." }); return;
      }
      if (!hasValidCsrf(req, session.csrfTokenHash)) {
        sendJson(res, 403, { error: "CSRF validation failed." }); return;
      }
      const batchId = bulkBatchActionMatch[1]!;
      const action = bulkBatchActionMatch[2]!;
      if(action==="queue"){
        const snapshot=await pool!.query(
          "SELECT 1 FROM bulk_publication_batch_mapping_snapshots WHERE batch_id=$1::uuid AND owner_user_id=$2::uuid",
          [batchId,session.user.id],
        );
        if(!snapshot.rows.length){
          sendJson(res,409,{error:"Сначала настройте и прикрепите неизменяемое сопоставление колонок. Только после этого можно запускать офлайн-проверку."});
          return;
        }
      }
      const changed = action === "queue"
        ? await bulkBatchStore.queueBatch(batchId, session.user.id)
        : await bulkBatchStore.pauseBatch(batchId, session.user.id);
      if (!changed) { sendJson(res, 409, { error: "Batch cannot perform this action in its current state." }); return; }
      const batch = await bulkBatchStore.getBatch(batchId, session.user.id);
      if (!batch) { sendJson(res, 404, { error: "Batch not found." }); return; }
      if(action==="queue")ensureBulkIntakePipeline();
      sendJson(res, 200, { batch, action });
      return;
    }

    if (req.method === "GET" && req.url === "/api/auth/users") {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin") { sendJson(res, 403, { error: "Administrator role required." }); return; }
      sendJson(res, 200, { users: await employeeAuthStore.listUsers() });
      return;
    }

    if (req.method === "POST" && req.url === "/api/auth/users") {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin") { sendJson(res, 403, { error: "Administrator role required." }); return; }
      if (!hasValidCsrf(req, session.csrfTokenHash)) { sendJson(res, 403, { error: "CSRF validation failed." }); return; }
      const raw = await readBody(req, 8192);
      if (!isObject(raw) || Object.keys(raw).some(key => !["login", "displayName", "password", "role"].includes(key)) ||
          typeof raw.login !== "string" || typeof raw.displayName !== "string" ||
          typeof raw.password !== "string" || !["admin", "reviewer", "reader"].includes(String(raw.role))) {
        sendJson(res, 400, { error: "Invalid employee account request." }); return;
      }
      try {
        const passwordHash = await hashEmployeePassword(raw.password);
        const user = await employeeAuthStore.createUser({
          login: raw.login,
          displayName: raw.displayName,
          passwordHash,
          role: raw.role as "admin" | "reviewer" | "reader",
        });
        sendJson(res, 201, { user });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Employee creation failed.";
        sendJson(res, /duplicate key|already exists/i.test(message) ? 409 : 400, { error: message });
      }
      return;
    }

    const employeeDeactivateMatch = req.method === "POST"
      ? /^\/api\/auth\/users\/([0-9a-f-]{36})\/deactivate$/i.exec(req.url ?? "")
      : null;
    if (employeeDeactivateMatch) {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL and migration 0063." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin") { sendJson(res, 403, { error: "Administrator role required." }); return; }
      if (!hasValidCsrf(req, session.csrfTokenHash)) { sendJson(res, 403, { error: "CSRF validation failed." }); return; }
      const targetUserId = employeeDeactivateMatch[1]!;
      if (targetUserId === session.user.id) { sendJson(res, 409, { error: "An administrator cannot deactivate their own active session account." }); return; }
      const deactivated = await employeeAuthStore.deactivateUser(targetUserId);
      sendJson(res, deactivated ? 200 : 409, {
        deactivated,
        error: deactivated ? undefined : "User not found or this is the last active administrator.",
      });
      return;
    }

    const propertyGrantMatch = req.method === "POST"
      ? /^\/api\/pkp\/properties\/([0-9a-f-]{36})\/grants$/i.exec(req.url ?? "")
      : null;
    if (propertyGrantMatch) {
      if (!pool || !employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin") { sendJson(res, 403, { error: "Administrator role required." }); return; }
      if (!hasValidCsrf(req, session.csrfTokenHash)) { sendJson(res, 403, { error: "CSRF validation failed." }); return; }
      const raw = await readBody(req, 2048);
      if (!isObject(raw) || Object.keys(raw).some(key => key !== "userId") ||
          typeof raw.userId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(raw.userId)) {
        sendJson(res, 400, { error: "A valid userId is required." }); return;
      }
      const propertyId = propertyGrantMatch[1]!;
      const target = await pool.query(
        "SELECT id FROM content_studio_users WHERE id=$1::uuid AND is_active=true",
        [raw.userId],
      );
      const property = await pool.query("SELECT id FROM properties WHERE id=$1::uuid", [propertyId]);
      if (!target.rows[0] || !property.rows[0]) { sendJson(res, 404, { error: "User or property not found." }); return; }
      await employeeAuthStore.grantProperty({ userId: raw.userId, propertyId, grantedBy: session.user.id });
      sendJson(res, 200, { granted: true, userId: raw.userId, propertyId });
      return;
    }

    const propertyGrantRevokeMatch = req.method === "DELETE"
      ? /^\/api\/pkp\/properties\/([0-9a-f-]{36})\/grants\/([0-9a-f-]{36})$/i.exec(req.url ?? "")
      : null;
    if (propertyGrantRevokeMatch) {
      if (!employeeAuthStore) { sendJson(res, 503, { error: "Employee authentication requires DATABASE_URL." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin") { sendJson(res, 403, { error: "Administrator role required." }); return; }
      if (!hasValidCsrf(req, session.csrfTokenHash)) { sendJson(res, 403, { error: "CSRF validation failed." }); return; }
      const revoked = await employeeAuthStore.revokeProperty({
        propertyId: propertyGrantRevokeMatch[1]!,
        userId: propertyGrantRevokeMatch[2]!,
      });
      sendJson(res, revoked ? 200 : 404, { revoked });
      return;
    }

    const pkpFactsMatch = req.method === "GET"
      ? /^\/api\/pkp\/properties\/([0-9a-f-]{36})\/facts$/i.exec(req.url ?? "")
      : null;
    if (pkpFactsMatch) {
      if (!pool) { sendJson(res, 503, { error: "PKP requires DATABASE_URL." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const propertyId = pkpFactsMatch[1]!;
      const property = await pool.query("SELECT id FROM properties WHERE id=$1::uuid", [propertyId]);
      const allowed = property.rows.length > 0 && (session.user.role === "admin" ||
        await employeeAuthStore!.hasPropertyGrant(session.user.id, propertyId));
      if (!allowed) { sendJson(res, 404, { error: "Property not found." }); return; }
      const facts = await new PostgresPropertyKnowledgeStore(pool).listFactsWithEvidence(propertyId);
      sendJson(res, 200, { propertyId, facts });
      return;
    }

    const pkpReviewMatch = req.method === "POST"
      ? /^\/api\/pkp\/facts\/([0-9a-f-]{36})\/review$/i.exec(req.url ?? "")
      : null;
    if (pkpReviewMatch) {
      if (!pool) { sendJson(res, 503, { error: "PKP requires DATABASE_URL." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role !== "admin" && session.user.role !== "reviewer") {
        sendJson(res, 403, { error: "Reviewer role required." }); return;
      }
      if (!hasValidCsrf(req, session.csrfTokenHash)) {
        sendJson(res, 403, { error: "CSRF validation failed." }); return;
      }
      const raw = await readBody(req, 4096);
      if (!isObject(raw) || Object.keys(raw).some(key => key !== "decision" && key !== "note") ||
          (raw.decision !== "confirm" && raw.decision !== "reject") ||
          typeof raw.note !== "string" || !raw.note.trim() || raw.note.length > 2000) {
        sendJson(res, 400, { error: "Body must contain only a valid decision and review note." }); return;
      }
      const factId = pkpReviewMatch[1]!;
      const knowledge = new PostgresPropertyKnowledgeStore(pool);
      const propertyId = await knowledge.getFactPropertyId(factId);
      if (!propertyId || (session.user.role !== "admin" &&
          !await employeeAuthStore!.hasPropertyGrant(session.user.id, propertyId))) {
        sendJson(res, 404, { error: "Fact not found." }); return;
      }
      try {
        const result = await knowledge.reviewFact({
          factId,
          reviewerId: session.user.id,
          reviewerUserId: session.user.id,
          decision: raw.decision,
          note: raw.note,
        });
        sendJson(res, 200, result);
      } catch (error) {
        sendJson(res, 409, { error: error instanceof Error ? error.message : "Fact review failed." });
      }
      return;
    }

    const pkpHistoryMatch = req.method === "GET"
      ? /^\/api\/pkp\/facts\/([0-9a-f-]{36})\/reviews$/i.exec(req.url ?? "")
      : null;
    if (pkpHistoryMatch) {
      if (!pool) { sendJson(res, 503, { error: "PKP requires DATABASE_URL." }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const factId = pkpHistoryMatch[1]!;
      const propertyId = await new PostgresPropertyKnowledgeStore(pool).getFactPropertyId(factId);
      if (!propertyId || (session.user.role !== "admin" &&
          !await employeeAuthStore!.hasPropertyGrant(session.user.id, propertyId))) {
        sendJson(res, 404, { error: "Fact not found." }); return;
      }
      const history = await pool.query(
        `SELECT r.id::text, r.decision, r.resulting_status AS "resultingStatus",
                r.review_note AS note, r.created_at AS "createdAt",
                COALESCE(u.display_name, r.reviewer_id) AS "reviewerName"
         FROM property_fact_reviews r
         LEFT JOIN content_studio_users u ON u.id=r.reviewer_user_id
         WHERE r.fact_id=$1::uuid
         ORDER BY r.created_at DESC`,
        [factId],
      );
      sendJson(res, 200, { factId, reviews: history.rows });
      return;
    }

    if (req.method === "GET" && req.url === "/api/properties/accessible") {
      if (!pool || !employeeAuthStore) { sendJson(res,503,{error:"Employee authentication and database are required."}); return; }
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      const result=await pool.query(
        session.user.role==="admin"
          ? `SELECT p.id::text AS "propertyId",
                    COALESCE(NULLIF(trim(p.address),''),NULLIF(trim(p.complex_name),''),'Объект '||left(p.id::text,8)) AS label,
                    p.address,p.complex_name,p.rooms,p.area_m2,p.price_kopecks
             FROM properties p ORDER BY p.updated_at DESC,p.created_at DESC LIMIT 500`
          : `SELECT p.id::text AS "propertyId",
                    COALESCE(NULLIF(trim(p.address),''),NULLIF(trim(p.complex_name),''),'Объект '||left(p.id::text,8)) AS label,
                    p.address,p.complex_name,p.rooms,p.area_m2,p.price_kopecks
             FROM properties p JOIN content_studio_property_grants g ON g.property_id=p.id
             WHERE g.user_id=$1::uuid ORDER BY p.updated_at DESC,p.created_at DESC LIMIT 500`,
        session.user.role==="admin"?[]:[session.user.id],
      );
      sendJson(res,200,{properties:result.rows});
      return;
    }

    const propertyPassportsMatch=req.method==="GET"
      ? /^\/api\/properties\/([0-9a-f-]{36})\/passports$/i.exec(req.url??"")
      : null;
    if(propertyPassportsMatch){
      if(!pool||!employeeAuthStore){sendJson(res,503,{error:"Passport storage is unavailable."});return;}
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      const propertyId=propertyPassportsMatch[1]!;
      const property=await pool.query("SELECT id FROM properties WHERE id=$1::uuid",[propertyId]);
      if(!property.rows.length||(session.user.role!=="admin"&&!await employeeAuthStore.hasPropertyGrant(session.user.id,propertyId))){
        sendJson(res,404,{error:"Property not found."});return;
      }
      const documents=await pool.query(
        `SELECT id::text AS "passportId",original_name AS "originalName",mime_type AS "mimeType",
                byte_size AS "byteSize",status,created_at AS "createdAt",reviewed_at AS "reviewedAt"
         FROM passport_documents WHERE property_id=$1::uuid ORDER BY created_at DESC`,
        [propertyId],
      );
      sendJson(res,200,{propertyId,passports:documents.rows});
      return;
    }

    const passportDetailMatch=req.method==="GET"
      ? /^\/api\/passports\/([0-9a-f-]{36})$/i.exec(req.url??"")
      : null;
    if(passportDetailMatch){
      if(!pool||!employeeAuthStore){sendJson(res,503,{error:"Passport storage is unavailable."});return;}
      const session=await resolveEmployeeSession(req);
      if(!session){sendJson(res,401,{error:"Authentication required."});return;}
      const document=await pool.query(
        `SELECT id::text AS "passportId",property_id::text AS "propertyId",original_name AS "originalName",
                mime_type AS "mimeType",byte_size AS "byteSize",status,created_at AS "createdAt",
                reviewed_at AS "reviewedAt",extracted_fields AS "extractedFields",reviewed_fields AS "reviewedFields"
         FROM passport_documents WHERE id=$1::uuid`,
        [passportDetailMatch[1]],
      );
      const row=document.rows[0];
      if(!row||!row.propertyId||(session.user.role!=="admin"&&!await employeeAuthStore.hasPropertyGrant(session.user.id,row.propertyId))){
        sendJson(res,404,{error:"Passport not found."});return;
      }
      sendJson(res,200,{passport:row});
      return;
    }

    // Passport upload/review are explicitly scoped mutations. They may be
    // performed by reviewers, but each handler must resolve the property from
    // persisted records and enforce the employee's explicit property grant.
    const passportScopedMutation = req.method === "POST" &&
      (req.url === "/api/passport/import" || req.url === "/api/passport/review");
    const photoScopedMutation = req.method === "POST" &&
      ["/api/photo-assess", "/api/photo-cover", "/api/photo-delete", "/api/photo-reorder"].includes(req.url ?? "");
    const draftScopedMutation = req.method === "POST" && req.url === "/api/draft";
    const versionUpdateMatch = req.method === "PUT" ? /^\/api\/versions\/([0-9a-f-]{36})$/i.exec(req.url ?? "") : null;
    const versionSelectMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]{36})\/versions\/([0-9a-f-]{36})\/select$/i.exec(req.url ?? "") : null;
    const assignmentScopedMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]{36})\/listings\/([0-9a-f-]{36})\/versions\/([0-9a-f-]{36})\/assign$/i.exec(req.url ?? "") : null;
    const contentScopedMutation = draftScopedMutation || !!versionUpdateMatch || !!versionSelectMatch || !!assignmentScopedMatch;
    const propertyScopedMutation = passportScopedMutation || photoScopedMutation || contentScopedMutation;

    // Legacy Content Studio APIs require a session. Non-admin access is limited
    // to read-only routes with an explicit property grant, plus narrowly-scoped
    // passport and photo mutations whose handlers enforce property-level grants.
    if (req.url?.startsWith("/api/")) {
      const session = await resolveEmployeeSession(req);
      if (!session) {
        sendJson(res, 401, { error: "Authentication required." });
        return;
      }
      if (propertyScopedMutation) {
        if (session.user.role !== "admin" && session.user.role !== "reviewer") {
          sendJson(res, 403, { error: "Reviewer or administrator role required." });
          return;
        }
        if (!hasValidCsrf(req, session.csrfTokenHash)) {
          sendJson(res, 403, { error: "CSRF validation failed." });
          return;
        }
        if (contentScopedMutation && session.user.role !== "admin") {
          let propertyId: string | null = null;
          if (draftScopedMutation) {
            const header = req.headers["x-property-id"];
            propertyId = typeof header === "string" ? header : null;
          } else if (versionUpdateMatch && pool) {
            const version = await pool.query(
              "SELECT property_id::text FROM content_versions WHERE id=$1::uuid",
              [versionUpdateMatch[1]],
            );
            propertyId = version.rows[0]?.property_id ? String(version.rows[0].property_id) : null;
          } else if (versionSelectMatch) {
            propertyId = versionSelectMatch[1]!;
          } else if (assignmentScopedMatch) {
            propertyId = assignmentScopedMatch[1]!;
          }
          if (!propertyId || !/^[0-9a-f-]{36}$/i.test(propertyId) ||
              !await employeeAuthStore!.hasPropertyGrant(session.user.id, propertyId)) {
            sendJson(res, 404, { error: "Resource not found or property access is not granted." });
            return;
          }
        }
      }
      if (session.user.role !== "admin" && !propertyScopedMutation &&
          !(req.method === "GET" && req.url === "/api/objects")) {
        // Only allow legacy GET handlers whose resource can be resolved to one
        // property before the handler runs. Everything else stays denied.
        let scopedPropertyId: string | null = null;
        if (req.method === "GET" && pool) {
          const objectRoute = /^\/api\/objects\/([0-9a-f-]{36})(?:\/(?:listings|versions))?$/.exec(req.url ?? "");
          const photoLibraryUrl = req.url?.startsWith("/api/photo-library?")
            ? new URL(req.url, "http://localhost") : null;
          const photoId = /^\/api\/photo-file\/([0-9a-f-]{36})(?:\?.*)?$/.exec(req.url ?? "");
          const listingId = /^\/api\/listings\/([0-9a-f-]{36})\/content-performance$/.exec(req.url ?? "");
          const trendId = /^\/api\/financial-center\/trends\/([0-9a-f-]{36})(?:\?.*)?$/.exec(req.url ?? "");
          if (objectRoute) {
            scopedPropertyId = objectRoute[1]!;
          } else if (photoLibraryUrl) {
            scopedPropertyId = photoLibraryUrl.searchParams.get("propertyId");
          } else if (photoId) {
            const result = await pool.query("SELECT property_id::text FROM listing_media WHERE id=$1::uuid", [photoId[1]]);
            scopedPropertyId = result.rows[0]?.property_id ? String(result.rows[0].property_id) : null;
          } else if (listingId || trendId) {
            const id = listingId?.[1] ?? trendId?.[1];
            const result = await pool.query("SELECT property_id::text FROM listings WHERE id=$1::uuid", [id]);
            scopedPropertyId = result.rows[0]?.property_id ? String(result.rows[0].property_id) : null;
          }
        }
        if (!scopedPropertyId || !await employeeAuthStore!.hasPropertyGrant(session.user.id, scopedPropertyId)) {
          sendJson(res, 404, { error: "Resource not found or property access is not granted." });
          return;
        }
      }
      if (req.method !== "GET" && !propertyScopedMutation) {
        if (!hasValidCsrf(req, session.csrfTokenHash)) {
          sendJson(res, 403, { error: "CSRF validation failed." });
          return;
        }
        if (session.user.role !== "admin") {
          sendJson(res, 403, { error: "Administrator role required for this legacy mutation." });
          return;
        }
      }
    }

    if (req.method === "GET" && req.url === "/api/financial-center/latest") {
      if (!pool) { sendJson(res, 503, { error: "Для финансового центра настройте DATABASE_URL" }); return; }
      const latest = await pool.query<{
        id: string; started_at: Date | string; finished_at: Date | string | null; status: string;
        agency_financial_center: unknown; daily_listing_trend: unknown; promotion_spend_reconciliation: unknown; promotion_budget_forecast: unknown; promotion_portfolio: unknown; data_reconciliation: unknown; accounting_reconciliation: unknown;
      }>(`
        SELECT id,started_at,finished_at,status,
          summary->'agencyFinancialCenter' AS agency_financial_center,
          summary->'dailyListingTrend' AS daily_listing_trend,
          summary->'promotionSpendReconciliation' AS promotion_spend_reconciliation,
          summary->'promotionBudgetForecast' AS promotion_budget_forecast,
          summary->'promotionPortfolio' AS promotion_portfolio,
          summary->'dataReconciliation' AS data_reconciliation,
          summary->'accountingReconciliation' AS accounting_reconciliation
        FROM agent_run_history
        WHERE summary ? 'agencyFinancialCenter'
        ORDER BY started_at DESC
        LIMIT 1
      `);
      const row = latest.rows[0];
      if (!row) { sendJson(res, 404, { error: "Ежедневный финансовый отчёт ещё не сформирован" }); return; }
      sendJson(res, 200, {
        runId: row.id,
        startedAt: new Date(row.started_at).toISOString(),
        ...(row.finished_at ? { finishedAt: new Date(row.finished_at).toISOString() } : {}),
        runStatus: row.status,
        agencyFinancialCenter: row.agency_financial_center,
        dailyListingTrend: row.daily_listing_trend,
        promotionSpendReconciliation: row.promotion_spend_reconciliation,
        promotionBudgetForecast: row.promotion_budget_forecast,
        promotionPortfolio: row.promotion_portfolio,
        dataReconciliation: row.data_reconciliation,
        accountingReconciliation: row.accounting_reconciliation,
      });
      return;
    }

    const dailyTrendHistoryMatch = req.method === "GET"
      ? /^\/api\/financial-center\/trends\/([0-9a-f-]{36})(?:\?days=(\d{1,3}))?$/.exec(req.url ?? "")
      : null;
    if (dailyTrendHistoryMatch) {
      if (!pool) { sendJson(res,503,{error:"Для истории динамики настройте DATABASE_URL"}); return; }
      try {
        const days=dailyTrendHistoryMatch[2] ? Number(dailyTrendHistoryMatch[2]) : 30;
        const observations=await new PostgresDailyListingTrendStore(pool).listHistory({
          listingId:dailyTrendHistoryMatch[1]!,
          days,
        });
        sendJson(res,200,{listingId:dailyTrendHistoryMatch[1],days,observations});
      } catch(error) {
        sendJson(res,400,{error:error instanceof Error?error.message:"Некорректный запрос истории"});
      }
      return;
    }

    if(req.method==="GET"&&req.url==="/api/description-experiments"){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      sendJson(res,200,{experiments:await descriptionExperimentStore.list()});return;
    }
    const descriptionExperimentMatch=req.method==="GET"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})$/.exec(req.url??""):null;
    if(descriptionExperimentMatch){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const experiment=await descriptionExperimentStore.get(descriptionExperimentMatch[1]!);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const [activations,events]=await Promise.all([descriptionExperimentStore.activations(experiment.id),descriptionExperimentStore.events(experiment.id)]);
      sendJson(res,200,{experiment,activations,events});return;
    }
    if(req.method==="POST"&&req.url==="/api/description-experiments/plan"){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для сохранения экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,512_000);
      if(!isObject(raw)||typeof raw.experimentId!=="string"||typeof raw.seed!=="string"||!Array.isArray(raw.candidates)){
        sendJson(res,400,{error:"Передайте experimentId, seed и массив candidates"});return;
      }
      try{
        const plan=planDescriptionExperiment(raw.experimentId,raw.seed,raw.candidates as DescriptionExperimentCandidate[]);
        if(plan.status!=="READY"){sendJson(res,422,{plan,error:"Недостаточно сопоставимых пар: требуется минимум 10"});return;}
        const experiment=await descriptionExperimentStore.create(plan);
        sendJson(res,201,{experiment});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить план эксперимента"});}
      return;
    }
    const descriptionExperimentStart=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/start$/.exec(req.url??""):null;
    if(descriptionExperimentStart){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{const experiment=await descriptionExperimentStore.start(descriptionExperimentStart[1]!);
       if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
       sendJson(res,200,{experiment,activations:await descriptionExperimentStore.activations(experiment.id)});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось запустить эксперимент"});}
      return;
    }
    const descriptionConfounder=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/confounders$/.exec(req.url??""):null;
    if(descriptionConfounder){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req);
      if(!isObject(raw)||typeof raw.listingId!=="string"||typeof raw.type!=="string"||typeof raw.details!=="string"){
       sendJson(res,400,{error:"Передайте listingId, type и details"});return;
      }
      try{await descriptionExperimentStore.recordConfounderChange(descriptionConfounder[1]!,raw.listingId,raw.type as DescriptionConfounder,raw.details);
       sendJson(res,200,{status:"CONTAMINATED"});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось записать смешивающий фактор"});}
      return;
    }
    const descriptionExperimentClose=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/close$/.exec(req.url??""):null;
    if(descriptionExperimentClose){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{const experiment=await descriptionExperimentStore.close(descriptionExperimentClose[1]!);
       if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
       sendJson(res,200,{experiment});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось закрыть эксперимент"});}
      return;
    }

    if(req.method==="POST"&&req.url==="/api/description-metric-artifacts"){
      if(!metricSourceArtifactStore){sendJson(res,503,{error:"Для загрузки исходных файлов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const rawName=req.headers["x-file-name"];
        if(typeof rawName!=="string"){sendJson(res,400,{error:"Передайте имя CSV-файла в заголовке X-File-Name"});return;}
        let fileName:string;try{fileName=decodeURIComponent(rawName);}catch{fileName=rawName;}
        const bytes=await readRawBody(req);
        const artifact=await metricSourceArtifactStore.create(fileName,req.headers["content-type"]??"",bytes);
        sendJson(res,201,{artifact,usage:{artifactReference:artifact.id,artifactSha256:artifact.sha256}});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить CSV-файл"});}
      return;
    }

    const descriptionExperimentEvaluateMatch=req.method==="POST"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluate$/.exec(req.url??""):null;
    if(descriptionExperimentEvaluateMatch){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для оценки экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,512_000);
      if(!isObject(raw)||!Array.isArray(raw.snapshots)){sendJson(res,400,{error:"Передайте массив snapshots"});return;}
      const id=descriptionExperimentEvaluateMatch[1]!,experiment=await descriptionExperimentStore.get(id);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      if(experiment.status!=="CLOSED"){sendJson(res,409,{error:"Оценивать можно только закрытый эксперимент"});return;}
      if(raw.snapshots.some((x:unknown)=>!isObject(x)||!isDescriptionMetricSource(x.source))){sendJson(res,400,{error:"У каждого снимка должен быть допустимый источник: SYNTHETIC, MANUAL_VERIFIED или AVITO_API"});return;}
      const [storedActivations,events]=await Promise.all([descriptionExperimentStore.activations(id),descriptionExperimentStore.events(id)]);
      for(const snapshot of raw.snapshots){
        if(isObject(snapshot)&&isObject(snapshot.sourceEvidence)){
          delete snapshot.sourceEvidence.artifactVerificationStatus;
          const verification=metricSourceArtifactStore?await metricSourceArtifactStore.verify(String(snapshot.sourceEvidence.artifactReference??""),String(snapshot.sourceEvidence.artifactSha256??"")):{status:"MISSING" as const};
          snapshot.sourceEvidence.artifactVerificationStatus=verification.status;
        }
      }
      const activations=storedActivations.map(x=>({listingId:x.listingId,arm:x.arm,contentVersionId:x.contentVersionId,assignedAt:x.assignedAt??"",endsAt:x.endsAt}));
      const snapshots=raw.snapshots as DescriptionExperimentMetricSnapshot[];
      const evaluation=evaluateDescriptionExperiment(experiment.plan,activations,snapshots,experiment.status,events);
      const auditRecord=await descriptionExperimentStore.recordEvaluation(id,snapshots,evaluation);
      sendJson(res,200,{experimentId:id,evaluation,auditRecord});return;
    }
    const descriptionExperimentEvaluationHistory=req.method==="GET"?/^\/api\/description-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluations$/.exec(req.url??""):null;
    if(descriptionExperimentEvaluationHistory){
      if(!descriptionExperimentStore){sendJson(res,503,{error:"Для истории оценок настройте DATABASE_URL и примените миграции"});return;}
      const id=descriptionExperimentEvaluationHistory[1]!,experiment=await descriptionExperimentStore.get(id);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const history=await descriptionExperimentStore.evaluationHistory(id);
      sendJson(res,200,{experimentId:id,history});return;
    }

    if(req.method==="GET"&&req.url==="/api/title-experiments"){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      sendJson(res,200,{experiments:await titleExperimentStore.list()});return;
    }
    const titleExperimentMatch=req.method==="GET"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})$/.exec(req.url??""):null;
    if(titleExperimentMatch){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const experiment=await titleExperimentStore.get(titleExperimentMatch[1]!);
      if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
      const [activations,events]=await Promise.all([titleExperimentStore.activationAssignments(experiment.id),titleExperimentStore.events(experiment.id)]);
      sendJson(res,200,{experiment,activations,events});return;
    }
    if(req.method==="POST"&&req.url==="/api/title-experiments/plan"){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для сохранения экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req,256_000);
      if(!isObject(raw)||typeof raw.experimentId!=="string"||typeof raw.seed!=="string"||!Array.isArray(raw.candidates)){
        sendJson(res,400,{error:"Передайте experimentId, seed и массив candidates"});return;
      }
      try{
        const plan=planTitleExperiment(raw.experimentId,raw.seed,raw.candidates as any[]);
        if(plan.status!=="READY"){sendJson(res,422,{plan,error:"Недостаточно сопоставимых пар для запуска"});return;}
        const experiment=await titleExperimentStore.create(plan);
        sendJson(res,201,{experiment});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось сохранить план эксперимента"});}
      return;
    }
    const titleExperimentStart=req.method==="POST"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})\/start$/.exec(req.url??""):null;
    if(titleExperimentStart){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const experiment=await titleExperimentStore.start(titleExperimentStart[1]!);
        if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
        sendJson(res,200,{experiment,activations:await titleExperimentStore.activationAssignments(experiment.id)});
      }catch(error){sendJson(res,409,{error:error instanceof Error?error.message:"Не удалось запустить эксперимент"});}
      return;
    }
    const titleExperimentEvaluate=req.method==="POST"?/^\/api\/title-experiments\/([a-zA-Z0-9._-]{1,100})\/evaluate$/.exec(req.url??""):null;
    if(titleExperimentEvaluate){
      if(!titleExperimentStore){sendJson(res,503,{error:"Для центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      const raw=await readBody(req);
      if(!isObject(raw)||!Array.isArray(raw.metrics)){sendJson(res,400,{error:"Передайте массив metrics"});return;}
      try{
        const id=titleExperimentEvaluate[1]!,experiment=await titleExperimentStore.get(id);
        if(!experiment){sendJson(res,404,{error:"Эксперимент не найден"});return;}
        if(experiment.status!=="RUNNING"||!experiment.startedAt){sendJson(res,409,{error:"Эксперимент должен быть запущен и иметь подтверждённые назначения"});return;}
        const activations=await titleExperimentStore.activationAssignments(id);
        const byListing=new Map(activations.map(x=>[x.listingId,x]));
        for(const metric of raw.metrics as any[]){
          const activation=byListing.get(metric?.listingId);
          if(!activation?.assignedAt||typeof metric.assignedAt!=="string"||Date.parse(metric.assignedAt)!==Date.parse(activation.assignedAt)){
            sendJson(res,400,{error:"assignedAt каждого объявления должен совпадать с подтверждённым временем активной версии"});return;
          }
          const windowFrom=Date.parse(metric.windowFrom),windowTo=Date.parse(metric.windowTo);
          if(!Number.isFinite(windowFrom)||!Number.isFinite(windowTo)||windowFrom<Date.parse(experiment.startedAt)||windowTo<=windowFrom||(activation.endsAt&&windowTo>Date.parse(activation.endsAt))){
            sendJson(res,400,{error:"Окно статистики должно полностью находиться внутри периода эксперимента и активной версии объявления"});return;
          }
        }
        const evaluation=evaluateTitleExperiment(experiment.plan,raw.metrics as any[]);
        const saved=await titleExperimentStore.saveEvaluation(id,evaluation);
        sendJson(res,200,{experiment:saved,evaluation});
      }catch(error){sendJson(res,400,{error:error instanceof Error?error.message:"Не удалось оценить эксперимент"});}
      return;
    }

    if (req.method === "GET" && req.url === "/api/objects") {
      if (!contentStore) { sendJson(res, 200, { enabled: false, objects: [] }); return; }
      const session = await resolveEmployeeSession(req);
      if (!session) { sendJson(res, 401, { error: "Authentication required." }); return; }
      if (session.user.role === "admin") {
        sendJson(res, 200, { enabled: true, objects: await contentStore.listObjects() }); return;
      }
      const result = await pool!.query(
        `SELECT p.id,p.complex_name,p.address,p.rooms,p.area_m2,
                COUNT(cv.id)::int AS versions_count, MAX(cv.created_at) AS updated_at
         FROM properties p
         JOIN content_versions cv ON cv.property_id=p.id
         JOIN content_studio_property_grants g ON g.property_id=p.id
         WHERE g.user_id=$1::uuid
         GROUP BY p.id ORDER BY MAX(cv.created_at) DESC LIMIT 100`,
        [session.user.id],
      );
      const objects = result.rows.map(row => ({
        id: String(row.id),
        label: [row.complex_name,row.address,[row.rooms == null ? null : row.rooms + " комн.",row.area_m2 == null ? null : row.area_m2 + " м²"].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Объект",
        versionsCount: Number(row.versions_count ?? 0),
        updatedAt: new Date(String(row.updated_at)).toISOString(),
      }));
      sendJson(res, 200, { enabled: true, objects }); return;
    }
    const objectMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)$/.exec(req.url ?? "") : null;
    if (objectMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для истории настройте DATABASE_URL" }); return; }
      const object = await contentStore.getObject(objectMatch[1]!);
      if (!object) { sendJson(res, 404, { error: "Объект не найден" }); return; }
      sendJson(res, 200, { object }); return;
    }
    const objectListingsMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)\/listings$/.exec(req.url ?? "") : null;
    if (objectListingsMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для связи с объявлениями настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { listings: await assignmentStore.listListings(objectListingsMatch[1]!) }); return;
    }
    const historyMatch = req.method === "GET" ? /^\/api\/objects\/([0-9a-f-]+)\/versions$/.exec(req.url ?? "") : null;
    if (historyMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для истории настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { versions: await contentStore.listVersions(historyMatch[1]!) }); return;
    }

    const assignmentMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]+)\/listings\/([0-9a-f-]+)\/versions\/([0-9a-f-]+)\/assign$/.exec(req.url ?? "") : null;
    if (assignmentMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для связи с объявлениями настройте DATABASE_URL" }); return; }
      const actorSession = await resolveEmployeeSession(req);
      if (!actorSession) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const result = await assignmentStore.assignVersion({
        propertyId: assignmentMatch[1]!, listingId: assignmentMatch[2]!,
        contentVersionId: assignmentMatch[3]!, assignedAt: new Date().toISOString(),
        actorUserId: actorSession.user.id,
      });
      sendJson(res, 200, result); return;
    }
    const performanceMatch = req.method === "GET" ? /^\/api\/listings\/([0-9a-f-]+)\/content-performance$/.exec(req.url ?? "") : null;
    if (performanceMatch) {
      if (!assignmentStore) { sendJson(res, 503, { error: "Для аналитики настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { assignments: await assignmentStore.listPerformance(performanceMatch[1]!) }); return;
    }
    const selectMatch = req.method === "POST" ? /^\/api\/objects\/([0-9a-f-]+)\/versions\/([0-9a-f-]+)\/select$/.exec(req.url ?? "") : null;
    if (selectMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для выбора варианта настройте DATABASE_URL" }); return; }
      const actorSession = await resolveEmployeeSession(req);
      if (!actorSession) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const selected = await contentStore.selectVersion(selectMatch[1]!,selectMatch[2]!,actorSession.user.id);
      if (!selected) { sendJson(res, 404, { error: "Версия не найдена у этого объекта или доступ к объекту отозван." }); return; }
      sendJson(res, 200, { selected: true }); return;
    }

    const updateMatch = req.method === "PUT" ? /^\/api\/versions\/([0-9a-f-]+)$/.exec(req.url ?? "") : null;
    if (updateMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для сохранения настройте DATABASE_URL" }); return; }
      const raw = await readBody(req);
      if (!isObject(raw) || typeof raw.title !== "string" || typeof raw.description !== "string" || !raw.title.trim() || !raw.description.trim() || raw.title.length > 200 || raw.description.length > 20000) {
        sendJson(res, 400, { error: "Проверьте заголовок и описание (не более 200 и 20 000 символов)" }); return;
      }
      const actorSession = await resolveEmployeeSession(req);
      if (!actorSession) { sendJson(res, 401, { error: "Authentication required." }); return; }
      const versionId = await contentStore.updateVersion(
        updateMatch[1]!,raw.title.trim(),raw.description.trim(),actorSession.user.id,
      );
      if (!versionId) { sendJson(res, 404, { error: "Версия не найдена или доступ к объекту отозван." }); return; }
      sendJson(res, 200, { saved: true, versionId, complianceStatus: "REVIEW", historyPreserved: true }); return;
    }

    if (req.method === "GET" && req.url === "/api/promotion-intelligence/listings") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      sendJson(res,200,{items:await promotionRankStore.listEligibleListings()}); return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/cpx-probe") {
      if (!promotionRankStore || !cpxSnapshotStore) { sendJson(res,503,{status:"DEPENDENCY_MISSING",error:"Для проверки настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if (!isObject(raw)) { sendJson(res,400,{status:"ERROR",error:"Некорректный запрос"}); return; }
      const listingId=String(raw.listingId??"");
      const listings=await promotionRankStore.listEligibleListings();
      const listing=listings.find(x=>x.id===listingId);
      if (!listing) { sendJson(res,404,{status:"ERROR",error:"Выбранное объявление не найдено среди собственных активных объявлений"}); return; }
      const itemId=Number(listing.externalItemId);
      if (!Number.isSafeInteger(itemId)||itemId<=0) { sendJson(res,400,{status:"ERROR",error:"У объявления некорректный Avito ID"}); return; }
      if (!avitoReadOnlyApi) { sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере"}); return; }
      try {
        const result=await avitoReadOnlyApi.cpxBids(itemId);
        if(!result.manual&&!result.auto){sendJson(res,200,{status:"NO_DATA",actionTypeId:result.actionTypeId,selectedType:result.selectedType});return;}
        const fetchedAt=new Date().toISOString();
        const manual=result.manual?{recommendedBidKopecks:result.manual.recBidPenny,minBidKopecks:result.manual.minBidPenny,maxBidKopecks:result.manual.maxBidPenny}:null;
        const auto=result.auto?{minBudgetKopecks:result.auto.minBudgetPenny,maxBudgetKopecks:result.auto.maxBudgetPenny}:null;
        const snapshotId=await cpxSnapshotStore.record({listingId,externalItemId:String(itemId),actionTypeId:result.actionTypeId,selectedType:result.selectedType,fetchedAt,manual,auto});
        sendJson(res,200,{status:"AVAILABLE",snapshotId,fetchedAt,actionTypeId:result.actionTypeId,selectedType:result.selectedType,manual,auto});
      } catch(error) {
        if(error instanceof AvitoIntegrationError&&(error.status===401||error.status===403||error.status===404)){
          sendJson(res,200,{status:"UNAVAILABLE",httpStatus:error.status}); return;
        }
        sendJson(res,502,{status:"ERROR",error:"Avito CPX probe failed: "+(error instanceof Error?error.message:"unknown error")}); return;
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/vas-prices") {
      if (!promotionRankStore || !vasPriceStore) { sendJson(res,503,{status:"DEPENDENCY_MISSING",error:"Настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if(!isObject(raw)){sendJson(res,400,{status:"ERROR",error:"Некорректный запрос"});return;}
      const listingId=String(raw.listingId??"");
      const listing=(await promotionRankStore.listEligibleListings()).find(x=>x.id===listingId);
      if(!listing){sendJson(res,404,{status:"ERROR",error:"Выбранное объявление не найдено среди собственных активных объявлений"});return;}
      const itemId=Number(listing.externalItemId);
      if(!Number.isSafeInteger(itemId)||itemId<=0){sendJson(res,400,{status:"ERROR",error:"У объявления некорректный Avito ID"});return;}
      if(!avitoReadOnlyApi){sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере"});return;}
      try{
        const result=await avitoReadOnlyApi.vasPrices([itemId]);
        const item=result.items.find(x=>x.itemId===itemId);
        if(!item){sendJson(res,200,{status:"UNAVAILABLE",httpStatus:404});return;}
        const fetchedAt=new Date().toISOString();
        const saved=await vasPriceStore.record({listingId,externalItemId:String(itemId),avitoUserId:result.userId,fetchedAt,services:item.services});
        sendJson(res,200,{status:"AVAILABLE",fetchedAt,snapshotId:saved.snapshotId,serviceCount:saved.serviceCount,services:item.services,stickers:item.stickers});return;
      }catch(error){
        if(error instanceof AvitoIntegrationError&&(error.status===401||error.status===403||error.status===404)){
          sendJson(res,200,{status:"UNAVAILABLE",httpStatus:error.status});return;
        }
        sendJson(res,502,{status:"ERROR",error:"Avito VAS price lookup failed: "+(error instanceof Error?error.message:"unknown error")});return;
      }
    }
    if (req.method === "GET" && req.url === "/api/promotion-intelligence/report") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      const observations=await promotionRankStore.listObservations();
      const reports=buildPromotionCostReports(observations as PromotionRankObservation[]);
      const integrated=await promotionRankStore.listIntegratedObservations();
      const queryPerformance=buildSearchQueryPerformanceReports(integrated.map((x:any)=>({id:x.id,listingId:x.listingId,city:x.city,searchQuery:x.searchQuery,propertyType:x.propertyType,rooms:x.rooms,areaSqm:x.areaSqm,priceRub:x.priceRub,windowFrom:x.spendWindowFrom,windowTo:x.spendWindowTo,impressions:x.avitoStats?.impressions??null,views:x.avitoStats?.views??null,contacts:x.avitoStats?.contacts??null,crmContacts:x.crm?.contacts??null,qualifiedLeads:x.crm?.qualifiedLeads??null,crmObserved:!!x.crm,placementType:x.placementType,deviceType:x.deviceType,sortOrder:x.sortOrder})));
      const queryContentComparisons=buildQueryContentComparisons(integrated.map((x:any)=>({id:x.id,listingId:x.listingId,city:x.city,searchQuery:x.searchQuery,propertyType:x.propertyType,rooms:x.rooms,areaSqm:x.areaSqm,priceRub:x.priceRub,placementType:x.placementType,deviceType:x.deviceType,sortOrder:x.sortOrder,windowFrom:x.spendWindowFrom,windowTo:x.spendWindowTo,impressions:x.avitoStats?.impressions??null,views:x.avitoStats?.views??null,contacts:x.avitoStats?.contacts??null,crmContacts:x.crm?.contacts??null,qualifiedLeads:x.crm?.qualifiedLeads??null,crmObserved:!!x.crm,contentVersionId:x.liveContent?.versionId??null,title:x.liveContent?.title??null,description:x.liveContent?.description??null,assignmentCoversWindow:x.liveContent?.assignmentCoversWindow===true})));
      const decisions=buildPromotionDecisions(integrated as unknown as PromotionDecisionInput[]);
      const eligibleListings=await promotionRankStore.listEligibleListings();
      const economicSnapshot=economicSnapshotStore
        ? await economicSnapshotStore.build(eligibleListings.map(x=>String(x.id)))
        : undefined;
      const economics=eligibleListings.map(listing=>{
        const item=economicSnapshot?.listings.get(String(listing.id));
        if(!item)return {listingId:String(listing.id),externalItemId:String(listing.externalItemId),evidence:"INCOMPLETE_COHORT",status:"INSUFFICIENT_DATA",romi:null,marginRub:null,marginKopecks:null,spendKopecks:null,qualifiedLeads:null,costPerQualifiedLeadKopecks:null,costPerDealKopecks:null,deals:null,spendRub:null,cohortMaturesAt:null,limitations:["Расчёт экономики недоступен."]};
        return {listingId:item.listingId,externalItemId:String(listing.externalItemId),evidence:item.financialEvidence,status:item.unitEconomics.status,
          romi:item.unitEconomics.romi??null,marginRub:item.unitEconomics.marginKopecks===undefined?null:item.unitEconomics.marginKopecks/100,
          marginKopecks:item.unitEconomics.marginKopecks??null,spendKopecks:item.unitEconomics.spendKopecks??null,
          qualifiedLeads:item.unitEconomics.qualifiedLeads??null,costPerQualifiedLeadKopecks:item.unitEconomics.costPerQualifiedLeadKopecks??null,
          costPerDealKopecks:item.unitEconomics.costPerDealKopecks??null,
          deals:item.financialDealCount??null,spendRub:item.unitEconomics.spendKopecks===undefined?null:item.unitEconomics.spendKopecks/100,
          cohortMaturesAt:item.cohortMaturesAt??null,limitations:item.unitEconomics.limitations};
      });
      const economicsByListing=new Map(economics.map(x=>[x.listingId,x]));
      const financiallyGatedDecisions=decisions.map(decision=>{
        const financial=economicsByListing.get(decision.listingId);
        if(decision.action!=="SCALE_CANDIDATE")return {...decision,financial};
        if(financial?.status==="FULL_ROMI"&&typeof financial.romi==="number"&&financial.romi>0)
          return {...decision,financial};
        if(financial?.status==="FULL_ROMI")
          return {...decision,action:"REVIEW_REDUCTION" as const,label:"Проверить сокращение по ROMI",
            reason:"Зрелая финансовая когорта показывает ROMI не выше нуля. Проверьте маржу, расходы и качество атрибуции до любых изменений бюджета.",financial};
        return {...decision,action:"COLLECT_DATA" as const,label:"Сначала подтвердить окупаемость",
          reason:"Стоимость квалифицированного лида выглядит конкурентной, но зрелая прямая финансовая когорта пока не подтверждает положительный ROMI. Масштабирование преждевременно.",financial};
      });
      const doseLearning=learningStore?buildPromotionDoseLearningReport({
        experiments:await learningStore.listPromotionDoseExperiments(),
        history:await learningStore.listPromotionDoseEvaluationHistory(),
        now:new Date().toISOString(),
      }):null;
      sendJson(res,200,{generatedAt:new Date().toISOString(),observations:observations.length,reports,integrated,queryPerformance,queryContentComparisons,
        decisions:financiallyGatedDecisions,economics,
        profitabilityRanking:buildProfitabilityRanking(economics.map(item=>({
          listingId:item.listingId,status:item.status,spendKopecks:item.spendKopecks??null,marginKopecks:item.marginKopecks??null,
          romi:item.romi,qualifiedLeads:item.qualifiedLeads??null,costPerQualifiedLeadKopecks:item.costPerQualifiedLeadKopecks??null,
          deals:item.deals,costPerDealKopecks:item.costPerDealKopecks??null,
        }))),
        portfolioReadiness:economicSnapshot?buildPortfolioBudgetReadiness([...economicSnapshot.listings.values()]):null,
        doseLearning,financialAttribution:economicSnapshot?.financialAttribution.coverage??null}); return;
    }
    if (req.method === "POST" && req.url === "/api/promotion-intelligence/observations") {
      if (!promotionRankStore) { sendJson(res,503,{error:"Для аналитики продвижения настройте DATABASE_URL и примените миграции"}); return; }
      const raw=await readBody(req);
      if (!isObject(raw)) { sendJson(res,400,{error:"Некорректные данные замера"}); return; }
      const spendRub=raw.spendRub===undefined||raw.spendRub===null||raw.spendRub===""?undefined:Number(raw.spendRub);
      const observation=await promotionRankStore.record({
        listingId:String(raw.listingId??""),searchQuery:String(raw.searchQuery??""),city:String(raw.city??""),
        searchPosition:Number(raw.searchPosition),windowFrom:String(raw.windowFrom??""),windowTo:String(raw.windowTo??""),
        placementType:raw.placementType==="ORGANIC"||raw.placementType==="PROMOTED"?raw.placementType:"UNKNOWN",
        deviceType:raw.deviceType==="MOBILE"||raw.deviceType==="DESKTOP"?raw.deviceType:"UNKNOWN",
        sortOrder:["RELEVANCE","PRICE_ASC","PRICE_DESC","DATE_DESC"].includes(String(raw.sortOrder))?raw.sortOrder as "RELEVANCE"|"PRICE_ASC"|"PRICE_DESC"|"DATE_DESC":"OTHER",
        searchFilters:String(raw.searchFilters??""),
        ...(spendRub===undefined?{}:{spendRub}),
        ...(raw.avitoQuoteRub===undefined||raw.avitoQuoteRub===null||raw.avitoQuoteRub===""?{}:{avitoQuoteRub:Number(raw.avitoQuoteRub)})
      });
      sendJson(res,200,{observation}); return;
    }
    if (req.method === "POST" && req.url === "/api/competitor-gallery/upload") {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для хранения галерей конкурентов настройте DATABASE_URL и примените миграции"}); return; }
      const raw = await readBody(req,48_000_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.competitorListingId !== "string" || !uuid.test(raw.competitorListingId) ||
          !Array.isArray(raw.photos) || raw.photos.length < 1 || raw.photos.length > 8) {
        sendJson(res,400,{error:"Передайте ID объявления конкурента и от 1 до 8 фотографий"}); return;
      }
      const { resolve, join } = await import("node:path");
      const mediaRoot = resolve(process.env.CONTENT_STUDIO_MEDIA_DIR ?? "data/content-studio-media");
      const batchId = randomUUID();
      const destination = resolve(mediaRoot,"competitors",raw.competitorListingId,batchId);
      const { mkdir, writeFile, unlink } = await import("node:fs/promises");
      const writtenFiles: string[] = [];
      const photos = [];
      const fingerprints = new Set<string>();
      try {
        await mkdir(destination,{recursive:true});
        for (let index=0;index<raw.photos.length;index++) {
          const item = raw.photos[index];
          if (!isObject(item) || typeof item.name !== "string" || typeof item.dataUrl !== "string") {
            throw new Error("Некорректный файл фотографии конкурента");
          }
          const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl);
          if (!match) throw new Error("Поддерживаются только JPEG, PNG и WEBP");
          const extension = match[1] === "jpeg" ? "jpg" : match[1]!;
          const mimeType: "image/jpeg" | "image/png" | "image/webp" =
            match[1] === "jpeg" ? "image/jpeg" : match[1] === "png" ? "image/png" : "image/webp";
          const base64 = match[2]!;
          const bytes = Buffer.from(base64,"base64");
          if (!bytes.length || bytes.length > 4_194_304 ||
              bytes.toString("base64").replace(/=+$/,"") !== base64.replace(/=+$/,"")) {
            throw new Error("Каждая фотография должна весить не более 4 МБ и иметь корректный формат");
          }
          const validSignature = mimeType === "image/jpeg"
            ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
            : mimeType === "image/png"
              ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))
              : bytes.length >= 12 && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP";
          if (!validSignature) throw new Error("Содержимое файла не соответствует указанному типу изображения");
          const sha256 = createHash("sha256").update(bytes).digest("hex");
          if (fingerprints.has(sha256)) throw new Error("В выбранной галерее обнаружены одинаковые файлы");
          fingerprints.add(sha256);
          const mediaId = randomUUID();
          const storageKey = join("competitors",raw.competitorListingId,batchId,mediaId+"."+extension);
          const filePath = resolve(mediaRoot,storageKey);
          const originalName = item.name.replace(/[\/\\\u0000-\u001f]/g,"_").trim().slice(-180) || ("photo."+extension);
          await writeFile(filePath,bytes,{flag:"wx"});
          writtenFiles.push(filePath);
          photos.push({
            id:mediaId, position:index+1, originalName, mimeType,
            byteSize:bytes.length, sha256, storageKey,
          });
        }
        const gallery = await competitorMediaStore.saveGallery(raw.competitorListingId,photos);
        sendJson(res,200,{saved:true,galleryId:gallery.id,observedAt:gallery.observedAt,count:gallery.count});
      } catch (error) {
        await Promise.all(writtenFiles.map(filePath=>unlink(filePath).catch(()=>undefined)));
        throw error;
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/competitor-gallery/analyze") {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для анализа конкурентных фотографий настройте DATABASE_URL"}); return; }
      if (!apiKey) { sendJson(res,503,{error:"Для AI-анализа настройте OPENAI_API_KEY"}); return; }
      const raw = await readBody(req,16_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.galleryId !== "string" || !uuid.test(raw.galleryId)) {
        sendJson(res,400,{error:"Некорректный ID галереи"}); return;
      }
      const photos = await competitorMediaStore.getGalleryPhotosForAnalysis(raw.galleryId);
      if (!photos.length) { sendJson(res,404,{error:"В галерее нет фотографий"}); return; }
      const { readFile } = await import("node:fs/promises");
      const { resolve, sep } = await import("node:path");
      const root = resolve(process.env.CONTENT_STUDIO_MEDIA_DIR ?? "data/content-studio-media");
      const analyzer = new OpenAICompetitorPhotoAnalyzer({
        responses: { create: async (input: Record<string, unknown>) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 35_000);
          try {
            const response = await fetch(openAiApiBaseUrl + "/v1/responses", {
              method:"POST", signal:controller.signal,
              headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},
              body:JSON.stringify(input),
            });
            if (!response.ok) throw new Error("OpenAI Vision HTTP "+response.status);
            return await response.json() as { output_text?: string };
          } finally { clearTimeout(timer); }
        } },
      },modelName);
      const results = [];
      for (const photo of photos) {
        try {
          const path = resolve(root,photo.storageKey);
          if (!path.startsWith(root+sep)) throw new Error("Некорректный путь хранения фотографии");
          const bytes = await readFile(path);
          const dataUrl = "data:"+photo.mimeType+";base64,"+bytes.toString("base64");
          const assessment = await analyzer.analyze({photoId:photo.id,dataUrl});
          await competitorMediaStore.savePhotoAssessment(photo.id,{...assessment,model:modelName});
          results.push({photoId:photo.id,status:"COMPLETED",roomType:assessment.roomType,scene:assessment.scene});
        } catch (error) {
          const message = error instanceof Error ? error.message : "Не удалось проанализировать фотографию";
          await competitorMediaStore.markPhotoAnalysisFailed(photo.id,message);
          results.push({photoId:photo.id,status:"FAILED",error:message});
        }
      }
      sendJson(res,200,{
        galleryId:raw.galleryId,
        analyzed:results.filter(item=>item.status==="COMPLETED").length,
        failed:results.filter(item=>item.status==="FAILED").length,
        results,
      });
      return;
    }

    if (req.method === "GET" && req.url?.startsWith("/api/competitor-gallery?")) {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для конкурентной разведки настройте DATABASE_URL"}); return; }
      const url = new URL(req.url,"http://localhost");
      const listingId = url.searchParams.get("listingId") ?? "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(listingId)) {
        sendJson(res,400,{error:"Некорректный ID объявления конкурента"}); return;
      }
      const gallery = await competitorMediaStore.getLatestGallery(listingId);
      sendJson(res,200,{gallery});
      return;
    }

    if (req.method === "GET" && req.url?.startsWith("/api/competitor-photo-file/")) {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для конкурентной разведки настройте DATABASE_URL"}); return; }
      const id = req.url.slice("/api/competitor-photo-file/".length).split("?")[0] ?? "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        sendJson(res,400,{error:"Некорректный ID фотографии"}); return;
      }
      const photo = await competitorMediaStore.getPhotoFile(id);
      if (!photo) { sendJson(res,404,{error:"Фотография конкурента не найдена"}); return; }
      const { readFile } = await import("node:fs/promises");
      const { resolve, sep } = await import("node:path");
      const root = resolve(process.env.CONTENT_STUDIO_MEDIA_DIR ?? "data/content-studio-media");
      const path = resolve(root,photo.storageKey);
      if (!path.startsWith(root + sep)) { sendJson(res,400,{error:"Некорректный путь хранения"}); return; }
      const bytes = await readFile(path);
      res.writeHead(200,{"Content-Type":photo.mimeType,"Content-Length":bytes.length,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
      res.end(bytes);
      return;
    }

    if (req.method === "POST" && req.url === "/api/competitor-gallery/reorder") {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для конкурентной разведки настройте DATABASE_URL"}); return; }
      const raw = await readBody(req,128_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.galleryId !== "string" || !uuid.test(raw.galleryId) ||
          !Array.isArray(raw.photoIds) || raw.photoIds.length < 1 || raw.photoIds.length > 100 ||
          !raw.photoIds.every(id=>typeof id==="string" && uuid.test(id)) || new Set(raw.photoIds).size!==raw.photoIds.length) {
        sendJson(res,400,{error:"Некорректный порядок фотографий конкурента"}); return;
      }
      const saved = await competitorMediaStore.reorderGallery(raw.galleryId,raw.photoIds);
      if (!saved) { sendJson(res,400,{error:"Галерея не найдена или список фотографий неполный"}); return; }
      sendJson(res,200,{saved:true,count:raw.photoIds.length});
      return;
    }

    if (req.method === "POST" && req.url === "/api/competitor-gallery/cover") {
      if (!competitorMediaStore) { sendJson(res,503,{error:"Для конкурентной разведки настройте DATABASE_URL"}); return; }
      const raw = await readBody(req,16_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.galleryId !== "string" || !uuid.test(raw.galleryId) ||
          typeof raw.photoId !== "string" || !uuid.test(raw.photoId)) {
        sendJson(res,400,{error:"Некорректные ID галереи или фотографии"}); return;
      }
      const saved = await competitorMediaStore.selectCover(raw.galleryId,raw.photoId);
      if (!saved) { sendJson(res,404,{error:"Фотография не найдена в выбранной галерее"}); return; }
      sendJson(res,200,{saved:true,photoId:raw.photoId});
      return;
    }

    if (req.method === "GET" && req.url === "/api/competitors/report") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      const items = await competitorStore.listLatest(200);
      const cohorts = analyzeCompetitorCohorts(items as unknown as CompetitorObservation[]);
      const marketContent = analyzeMarketContentPatterns(items.map((item: any) => ({
        ...item,
        observedAt: item.observedAt ?? item.lastObservedAt ?? null,
      })) as unknown as import("../src/application/competitive-intelligence/market-content-patterns.js").MarketContentRow[]);
      const titlePerformance = analyzeTitlePerformance(items.map((item: any) => ({ ...item, impressions: null, metricsWindowDays: null, metricsSourceVerified: false })));
      const visualRows = competitorMediaStore ? await competitorMediaStore.getLatestVisualObservations(5000) : [];
      const visualPatterns = analyzeCompetitorVisualPatterns(visualRows as unknown as CompetitorVisualObservation[]);
      sendJson(res, 200, { generatedAt: new Date().toISOString(), observations: items.length, cohorts, marketContent, titlePerformance, visualPatterns, visualRowsLimit: 5000, visualRowsTruncated: visualRows.length >= 5000 });
      return;
    }
    if (req.method === "GET" && req.url === "/api/competitors") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      sendJson(res, 200, { items: await competitorStore.listLatest() }); return;
    }
    const competitorHistoryMatch = req.method === "GET" ? /^\/api\/competitors\/([0-9a-f-]+)\/history$/.exec(req.url ?? "") : null;
    if (competitorHistoryMatch) {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL" }); return; }
      sendJson(res, 200, { items: await competitorStore.listHistory(competitorHistoryMatch[1]!) }); return;
    }
    if (req.method === "POST" && req.url === "/api/competitors/import") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      const raw = await readBody(req);
      if (!isObject(raw)) { sendJson(res, 400, { error: "Некорректные данные наблюдения" }); return; }
      const snapshot = buildCompetitorSnapshot(raw);
      const result = await competitorStore.recordObservation(snapshot);
      sendJson(res, 200, { ...result, note: "Метрики просмотров и контактов не получены и не предполагаются." }); return;
    }

    if (req.method === "POST" && req.url === "/api/passport/import") {
      if (!pool) { sendJson(res,503,{error:"Для сохранения паспорта настройте DATABASE_URL"}); return; }
      const session=await resolveEmployeeSession(req);
      if(!session||(session.user.role!=="admin"&&session.user.role!=="reviewer")){sendJson(res,401,{error:"Требуется авторизация сотрудника с ролью reviewer или admin"});return;}
      if(!hasValidCsrf(req,session.csrfTokenHash)){sendJson(res,403,{error:"CSRF validation failed."});return;}
      const requestedPropertyId=req.headers["x-property-id"];
      const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if(typeof requestedPropertyId!=="string"||!uuidPattern.test(requestedPropertyId)){sendJson(res,400,{error:"Выберите существующий объект для паспорта"});return;}
      const property=await pool.query("SELECT id FROM properties WHERE id=$1::uuid",[requestedPropertyId]);
      if(!property.rows.length){sendJson(res,404,{error:"Объект не найден"});return;}
      if(session.user.role!=="admin"&&!await employeeAuthStore!.hasPropertyGrant(session.user.id,requestedPropertyId)){
        sendJson(res,404,{error:"Объект не найден или доступ не выдан"});return;
      }
      const propertyId=requestedPropertyId;
      const rawName=req.headers["x-file-name"];
      if(typeof rawName!=="string"){sendJson(res,400,{error:"Не передано имя файла паспорта"});return;}
      let fileName:string;try{fileName=decodeURIComponent(rawName);}catch{fileName=rawName;}
      const extension=fileName.toLowerCase().split(".").pop();
      if(extension!=="docx"&&extension!=="pdf"){sendJson(res,415,{error:"Поддерживаются только DOCX и PDF"});return;}
      const bytes=await readRawBody(req,10*1024*1024);
      const mimeType=extension==="pdf"?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const extractedText=await extractPassportText(fileName,mimeType,bytes);
      const suggestedFields=extractPassportSuggestions(extractedText);
      const fieldCandidates=extractPassportFieldCandidates(extractedText);
      for(const [key,values] of Object.entries(fieldCandidates)){if(values.length>1)delete suggestedFields[key];}
      const passportId=randomUUID();
      const {mkdir,writeFile,unlink}=await import("node:fs/promises");
      const {join}=await import("node:path");
      const {createHash}=await import("node:crypto");
      const root=process.env.CONTENT_STUDIO_MEDIA_DIR??"data/content-studio-media";
      const directory=join(root,"passports");await mkdir(directory,{recursive:true});
      const storageKey="passports/"+passportId+"."+extension;
      const filePath=join(directory,passportId+"."+extension);
      await writeFile(filePath,bytes,{flag:"wx"});
      try{
        const inserted=await pool.query(
          `WITH reviewer AS MATERIALIZED (
             SELECT id,role FROM content_studio_users
             WHERE id=$11::uuid AND is_active=true AND role IN ('admin','reviewer')
             FOR SHARE
           ), grant_lock AS MATERIALIZED (
             SELECT g.user_id
             FROM content_studio_property_grants g
             JOIN reviewer r ON r.role='reviewer' AND g.user_id=r.id
             WHERE g.property_id=$2::uuid
             FOR SHARE OF g
           ), authorized AS MATERIALIZED (
             SELECT id FROM reviewer WHERE role='admin'
             UNION ALL
             SELECT user_id FROM grant_lock
           ), property_lock AS MATERIALIZED (
             SELECT p.id FROM properties p
             JOIN authorized a ON true
             WHERE p.id=$2::uuid
             FOR KEY SHARE OF p
           )
           INSERT INTO passport_documents(id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status)
           SELECT $1,property_lock.id,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,'EXTRACTED'
           FROM property_lock
           RETURNING id`,
          [passportId,propertyId,fileName.slice(0,255),mimeType,bytes.length,createHash("sha256").update(bytes).digest("hex"),storageKey,extractedText,JSON.stringify(suggestedFields),PASSPORT_PARSER_VERSION,session.user.id],
        );
        if(!inserted.rows.length){
          await unlink(filePath).catch(()=>undefined);
          sendJson(res,404,{error:"Объект не найден или доступ сотрудника был отозван до сохранения паспорта"});
          return;
        }
      }catch(error){await unlink(filePath).catch(()=>undefined);throw error;}
      sendJson(res,201,{passportId,propertyId,status:"EXTRACTED",extractedText,suggestedFields,fieldCandidates,verified:false,note:"Извлечённые значения требуют проверки сотрудником."});
      return;
    }
    if (req.method === "POST" && req.url === "/api/passport/review") {
      if (!pool) { sendJson(res,503,{error:"Для проверки паспорта настройте DATABASE_URL"}); return; }
      const raw=await readBody(req,16_000);
      const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if(!isObject(raw)||typeof raw.passportId!=="string"||!uuid.test(raw.passportId)){sendJson(res,400,{error:"Некорректный ID паспорта"});return;}
      const session=await resolveEmployeeSession(req);
      if(!session||(session.user.role!=="admin"&&session.user.role!=="reviewer")){sendJson(res,401,{error:"Требуется авторизация сотрудника с ролью reviewer или admin"});return;}
      if(!hasValidCsrf(req,session.csrfTokenHash)){sendJson(res,403,{error:"CSRF validation failed."});return;}
      const passport=await pool.query("SELECT property_id::text FROM passport_documents WHERE id=$1::uuid",[raw.passportId]);
      const propertyId=passport.rows[0]?.property_id as string|undefined;
      if(!propertyId){sendJson(res,404,{error:"Паспорт или его привязка к объекту не найдены"});return;}
      const property=await pool.query("SELECT id FROM properties WHERE id=$1::uuid",[propertyId]);
      if(!property.rows.length){sendJson(res,404,{error:"Объект паспорта не найден"});return;}
      if(session.user.role!=="admin"&&!await employeeAuthStore!.hasPropertyGrant(session.user.id,propertyId)){
        sendJson(res,404,{error:"Паспорт не найден или доступ к объекту не выдан"});return;
      }
      const client=await pool.connect();
      try {
        await client.query("BEGIN");
        // Keep the employee/grant/property/passport locks acquired by the review
        // statement until every PKP fact/evidence upsert has committed.
        const result = await reviewAndImportPassportDocument(client, new PostgresPropertyKnowledgeStore(client), raw.passportId, propertyId, raw.confirmedFields, session.user.id);
        await client.query("COMMIT");
        sendJson(res,200,{reviewed:true,passportId:raw.passportId,propertyId,confirmedFields:result.reviewedFields,knowledgeProfile:{status:result.status,importedFacts:result.importedFactIds.length}});
      } catch(error) {
        await client.query("ROLLBACK").catch(()=>undefined);
        const status = error instanceof PassportReviewError ? error.statusCode : 500;
        sendJson(res,status,{error:error instanceof Error?error.message:"Не удалось сохранить подтверждение паспорта"});
      } finally {
        client.release();
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/draft") {
      const session = await resolveEmployeeSession(req);
      if (!session || (session.user.role !== "admin" && session.user.role !== "reviewer")) {
        sendJson(res, 403, { error: "Reviewer or administrator role required." }); return;
      }
      const raw = await readBody(req);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!pool) { sendJson(res,503,{error:"Для генерации с проверенными фактами настройте DATABASE_URL"}); return; }
      if (!isObject(raw) || typeof raw.propertyId !== "string" || !uuid.test(raw.propertyId)) {
        sendJson(res,409,{error:"Генерация требует существующий объект с профилем проверенных знаний"});
        return;
      }
      if (session.user.role !== "admin") {
        const requestedPropertyId = req.headers["x-property-id"];
        if (requestedPropertyId !== raw.propertyId ||
            !await employeeAuthStore!.hasPropertyGrant(session.user.id, raw.propertyId)) {
          sendJson(res, 404, { error: "Property not found or property access is not granted." }); return;
        }
      }
      try {
        const result = await generateReviewedDraft({
          db: pool,
          contentStore,
          modelFactory: () => new OpenAICopywriterModel(apiKey ?? "", modelName, 30000, openAiApiBaseUrl),
          apiKeyConfigured: !!apiKey,
          modelName,
          generatedByUserId: session.user.id,
          raw,
        });
        if (result.status === "BLOCKED") { sendJson(res,409,{error:result.error,factVerification:result.factVerification}); return; }
        if (result.status === "UNAVAILABLE") { sendJson(res,503,{error:result.error}); return; }
        sendJson(res,200,result.response);
      } catch(error) {
        if (error instanceof PassportReviewError) {
          sendJson(res,error.statusCode,{error:error.message});
          return;
        }
        if (error instanceof Error && error.name === "BulkPreparationAuthorizationError") {
          sendJson(res,404,{error:"Объект не найден или доступ сотрудника отозван"});
          return;
        }
        throw error;
      }
      return;
    }

    if (req.method === "GET" && req.url?.startsWith("/api/photo-library?")) {
      if (!pool) { sendJson(res,503,{error:"DATABASE_URL не настроен"}); return; }
      const url = new URL(req.url,"http://localhost");
      const propertyId = url.searchParams.get("propertyId") ?? "";
      const propertyIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!propertyIdPattern.test(propertyId)) { sendJson(res,400,{error:"Некорректный ID объекта"}); return; }
      const photoSession = await requirePhotoEmployee(req, res);
      if (!photoSession || !await requirePhotoPropertyAccess(res, photoSession, propertyId)) return;
      const result = await pool.query(
        "SELECT id,position,original_name,mime_type,byte_size,quality_score,brightness_score,clutter_score,attractiveness_score,information_score,scene,has_text_overlay,has_watermark,visual_feedback,is_cover FROM listing_media WHERE property_id=$1 ORDER BY position ASC,captured_at ASC",
        [propertyId],
      );
      sendJson(res,200,{propertyId,photos:result.rows.map(row=>({...row,url:"/api/photo-file/"+row.id}))});
      return;
    }

    if (req.method === "GET" && req.url?.startsWith("/api/photo-file/")) {
      if (!pool) { sendJson(res,503,{error:"DATABASE_URL не настроен"}); return; }
      const photoSession = await requirePhotoEmployee(req, res);
      if (!photoSession) return;
      const id = req.url.slice("/api/photo-file/".length).split("?")[0] ?? "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) { sendJson(res,400,{error:"Некорректный ID фото"}); return; }
      const result = await pool.query("SELECT storage_key,mime_type,property_id FROM listing_media WHERE id=$1 AND storage_key IS NOT NULL",[id]);
      if (!result.rows.length) { sendJson(res,404,{error:"Фото не найдено"}); return; }
      if (!await requirePhotoPropertyAccess(res, photoSession, String(result.rows[0].property_id))) return;
      const bytes = await mediaStorage.read(String(result.rows[0].storage_key));
      res.writeHead(200,{"Content-Type":String(result.rows[0].mime_type ?? "application/octet-stream"),"Content-Length":bytes.length,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"});
      res.end(bytes);
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-cover") {
      if (!pool) { sendJson(res,503,{error:"DATABASE_URL не настроен"}); return; }
      const photoSession = await requirePhotoEmployee(req, res, true);
      if (!photoSession) return;
      const raw = await readBody(req,16_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.propertyId !== "string" || !uuid.test(raw.propertyId) || typeof raw.photoId !== "string" || !uuid.test(raw.photoId)) { sendJson(res,400,{error:"Некорректные ID объекта или фотографии"}); return; }
      if (!await requirePhotoPropertyAccess(res, photoSession, raw.propertyId)) return;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        if (!await lockPhotoWriteAuthorization(client, photoSession, raw.propertyId)) {
          await client.query("ROLLBACK");
          sendJson(res, 404, { error: "Объект не найден или доступ сотрудника отозван" });
          return;
        }
        const found = await client.query("SELECT id FROM listing_media WHERE id=$1 AND property_id=$2 FOR UPDATE",[raw.photoId,raw.propertyId]);
        if (!found.rows.length) { await client.query("ROLLBACK"); sendJson(res,404,{error:"Фотография не найдена в галерее этого объекта"}); return; }
        await client.query("UPDATE listing_media SET is_cover=FALSE WHERE property_id=$1",[raw.propertyId]);
        await client.query("UPDATE listing_media SET is_cover=TRUE WHERE id=$1 AND property_id=$2",[raw.photoId,raw.propertyId]);
        await client.query("COMMIT");
        sendJson(res,200,{saved:true,photoId:raw.photoId});
      } catch (error) { await client.query("ROLLBACK").catch(()=>undefined); throw error; }
      finally { client.release(); }
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-delete") {
      if (!pool) { sendJson(res,503,{error:"DATABASE_URL не настроен"}); return; }
      const photoSession = await requirePhotoEmployee(req, res, true);
      if (!photoSession) return;
      const raw = await readBody(req,16_000);
      const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (!isObject(raw) || typeof raw.propertyId !== "string" || !uuid.test(raw.propertyId) || typeof raw.photoId !== "string" || !uuid.test(raw.photoId)) { sendJson(res,400,{error:"Некорректные ID объекта или фотографии"}); return; }
      if (!await requirePhotoPropertyAccess(res, photoSession, raw.propertyId)) return;
      const client = await pool.connect();
      let storageKey = null;
      try {
        await client.query("BEGIN");
        if (!await lockPhotoWriteAuthorization(client, photoSession, raw.propertyId)) {
          await client.query("ROLLBACK");
          sendJson(res, 404, { error: "Объект не найден или доступ сотрудника отозван" });
          return;
        }
        const found = await client.query("SELECT storage_key FROM listing_media WHERE id=$1 AND property_id=$2 FOR UPDATE",[raw.photoId,raw.propertyId]);
        if (!found.rows.length) { await client.query("ROLLBACK"); sendJson(res,404,{error:"Фотография не найдена в галерее этого объекта"}); return; }
        storageKey = typeof found.rows[0].storage_key === "string" ? found.rows[0].storage_key : null;
        await client.query("DELETE FROM listing_media WHERE id=$1 AND property_id=$2",[raw.photoId,raw.propertyId]);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK").catch(()=>undefined); throw error; }
      finally { client.release(); }
      let cleanupPending = false;
      if (storageKey) {
        try { await mediaStorage.remove(storageKey); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") cleanupPending = true; }
      }
      sendJson(res,200,{deleted:true,photoId:raw.photoId,cleanupPending});
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-reorder") {
      if (!pool) { sendJson(res,503,{error:"DATABASE_URL не настроен"}); return; }
      const photoSession = await requirePhotoEmployee(req, res, true);
      if (!photoSession) return;
      const raw = await readBody(req,128_000);
      if (!isObject(raw) || typeof raw.propertyId !== "string" || !Array.isArray(raw.photoIds) || raw.photoIds.length < 1 || raw.photoIds.length > 100 || !raw.photoIds.every(id=>typeof id==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) || new Set(raw.photoIds).size!==raw.photoIds.length) { sendJson(res,400,{error:"Некорректный порядок фотографий"}); return; }
      if (!await requirePhotoPropertyAccess(res, photoSession, raw.propertyId)) return;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // Recheck employee + grant and serialize reorder with uploads under the parent property lock.
        if (!await lockPhotoWriteAuthorization(client, photoSession, raw.propertyId)) {
          await client.query("ROLLBACK");
          sendJson(res, 404, { error: "Объект не найден или доступ сотрудника отозван" });
          return;
        }
        // Lock and read the complete gallery; a reorder must never silently omit photos.
        const gallery = await client.query("SELECT id FROM listing_media WHERE property_id=$1 ORDER BY id FOR UPDATE",[raw.propertyId]);
        const requestedIds = new Set(raw.photoIds as string[]);
        if (gallery.rows.length !== raw.photoIds.length || gallery.rows.some(row=>!requestedIds.has(String(row.id)))) {
          await client.query("ROLLBACK");
          sendJson(res,400,{error:"Список должен содержать все фотографии галереи без пропусков"});
          return;
        }
        for (let i=0;i<raw.photoIds.length;i++) await client.query("UPDATE listing_media SET position=$2 WHERE id=$1 AND property_id=$3",[raw.photoIds[i],i+1,raw.propertyId]);
        await client.query("COMMIT");
        sendJson(res,200,{saved:true,count:raw.photoIds.length});
      } catch (error) { await client.query("ROLLBACK").catch(()=>undefined); throw error; }
      finally { client.release(); }
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-assess") {
      if (!pool) { sendJson(res, 503, { error: "Для постоянного хранения фотографий настройте DATABASE_URL" }); return; }
      const photoSession = await requirePhotoEmployee(req, res, true);
      if (!photoSession) return;
      const raw = await readBody(req, 48_000_000);
      if (!isObject(raw) || !Array.isArray(raw.photos) || raw.photos.length < 1 || raw.photos.length > 8) {
        sendJson(res, 400, { error: "Передайте от 1 до 8 фотографий" }); return;
      }
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
      if (typeof raw.propertyId !== "string" || !uuidPattern.test(raw.propertyId)) {
        sendJson(res, 400, { error: "Укажите корректный ID существующего объекта" }); return;
      }
      const propertyId = raw.propertyId;
      if (!await requirePhotoPropertyAccess(res, photoSession, propertyId)) return;
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }

      const analyzer = new OpenAIVisionMediaAnalyzer({
        responses: { create: async (input: Record<string, unknown>) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 45_000);
          try {
            const response = await fetch(openAiApiBaseUrl + "/v1/responses", {
              method: "POST", signal: controller.signal,
              headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
              body: JSON.stringify(input),
            });
            if (!response.ok) throw new Error("OpenAI vision HTTP " + response.status);
            return await response.json() as { output_text?: string };
          } finally { clearTimeout(timer); }
        } },
      }, modelName);

      // Validate and analyze before opening a database transaction. A slow external
      // model call must never hold a PostgreSQL connection or transaction open.
      const prepared: Array<{
        mediaId: string; name: string; mime: string; bytes: Buffer; storageKey: string;
        assessment: Awaited<ReturnType<typeof analyzer.analyze>>;
      }> = [];
      for (let i = 0; i < raw.photos.length; i++) {
        const item = raw.photos[i];
        if (!isObject(item) || typeof item.name !== "string" || typeof item.dataUrl !== "string") {
          throw new Error("Некорректный формат фотографии №" + (i + 1));
        }
        const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl);
        if (!match) throw new Error("Поддерживаются только JPEG, PNG и WEBP");
        const bytes = Buffer.from(match[2] ?? "", "base64");
        if (bytes.length === 0 || bytes.length > 4 * 1024 * 1024) throw new Error("Каждая фотография должна быть не более 4 МБ");
        const mime = "image/" + match[1];
        const signatureOk = (match[1] === "jpeg" && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
          || (match[1] === "png" && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
          || (match[1] === "webp" && bytes.toString("ascii",0,4) === "RIFF" && bytes.toString("ascii",8,12) === "WEBP");
        if (!signatureOk) throw new Error("Содержимое файла не соответствует заявленному формату изображения");
        const mediaId = randomUUID();
        const extension = match[1] === "jpeg" ? "jpg" : match[1];
        const storageKey = propertyId + "/" + mediaId + "." + extension;
        const assessment = await analyzer.analyze({ mediaId, sourceUrl: item.dataUrl });
        prepared.push({ mediaId, name: item.name.slice(0,160), mime, bytes, storageKey, assessment });
      }

      const writtenStorageKeys: string[] = [];
      try {
        for (const photo of prepared) {
          await mediaStorage.write(photo.storageKey, photo.bytes);
          writtenStorageKeys.push(photo.storageKey);
        }
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          // Recheck active employee + grant inside the short write transaction after the external model call.
          // The parent property lock serializes uploads and protects the gallery position allocation.
          if (!await lockPhotoWriteAuthorization(client, photoSession, propertyId)) {
            await client.query("ROLLBACK");
            await Promise.all(writtenStorageKeys.map(storageKey => mediaStorage.remove(storageKey).catch(() => undefined)));
            sendJson(res, 404, { error: "Объект не найден или доступ сотрудника отозван" });
            return;
          }
          const currentPosition = await client.query(
            "SELECT COALESCE(MAX(position),0)::int AS max_position FROM listing_media WHERE property_id=$1",
            [propertyId],
          );
          const firstPosition = Number(currentPosition.rows[0]?.max_position ?? 0) + 1;
          for (let i = 0; i < prepared.length; i++) {
            const photo = prepared[i]!;
            const assessment = photo.assessment;
            await client.query(
              "INSERT INTO listing_media (id,property_id,position,kind,source_url,captured_at,original_name,mime_type,byte_size,sha256,storage_key,width,height,quality_score,brightness_score,clutter_score,scene,has_text_overlay,has_watermark,attractiveness_score,information_score,visual_feedback,analysis_attempts,last_analysis_at) VALUES ($1,$2,$3,$4,NULL,NOW(),$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,1,NOW())",
              [photo.mediaId, propertyId, firstPosition + i, "OTHER", photo.name, photo.mime, photo.bytes.length, createHash("sha256").update(photo.bytes).digest("hex"), photo.storageKey, assessment.width ?? null, assessment.height ?? null, assessment.qualityScore, assessment.brightnessScore, assessment.clutterScore, assessment.scene ?? null, assessment.hasTextOverlay ?? null, assessment.hasWatermark ?? null, assessment.attractivenessScore ?? null, assessment.informationScore ?? null, assessment.visualFeedback ?? null],
            );
          }
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      } catch (error) {
        await Promise.all(writtenStorageKeys.map(storageKey => mediaStorage.remove(storageKey).catch(() => undefined)));
        throw error;
      }
      const assessments = prepared.map(photo => ({
        mediaId: photo.mediaId, name: photo.name,
        preview: "data:" + photo.mime + ";base64," + photo.bytes.toString("base64"),
        assessment: photo.assessment,
      }));
      sendJson(res, 200, { model: modelName, propertyId, assessments });
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : "Неизвестная ошибка" });
  }
});
server.listen(port, host, () => {
  ensureBulkIntakePipeline();
  ensureBulkPreparationWorker();
  process.stdout.write("Content Studio: http://" + host + ":" + port + "\n");
  if (!apiKey) process.stdout.write("Set OPENAI_API_KEY to enable generation.\n");
});
