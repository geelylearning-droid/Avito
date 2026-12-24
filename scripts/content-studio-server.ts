import { buildProfitabilityRanking } from "../src/application/analytics/profitability-ranking.js";
import { createServer } from "node:http";
import pg from "pg";
import { createHash, randomUUID } from "node:crypto";
import type { Property, Provenance } from "../src/domain/model.js";
import type { VerifiedPropertyFact } from "../src/application/content/content-engine.js";
import { analyzeDescriptionIntelligence, type BuyerBriefInput } from "../src/application/content/description-intelligence.js";
import { createReviewedVariants } from "../src/application/content/content-pipeline.js";
import { runSyntheticContentStudioDemo, reviewSyntheticContentStudioEdit } from "../src/application/content/synthetic-content-studio-demo.js";
import { generateNewBuildVariantsFromLatestPassport, preparePassportNewBuildCopywriterInput } from "../src/application/content/passport-newbuild-copywriter.js";
import { generateNewBuildBatch, newBuildBatchIdempotencyKey } from "../src/application/content/newbuild-batch-generation.js";
import { buildNewBuildBatchCsvExportFromPersisted } from "../src/application/content/newbuild-batch-csv-export.js";
import { PostgresNewBuildBatchStore } from "../src/infrastructure/db/postgres-newbuild-batch-store.js";
import type { CopyVariant, CopywriterInput, CopywriterModel } from "../src/application/content/ai-copywriter.js";
import { reviewEditedNewBuildContent } from "../src/application/content/review-edited-newbuild-content.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";
import { exactPhotoHash, findExactDuplicates } from "../src/application/media/photo-intelligence.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresAgentProfileStore } from "../src/infrastructure/db/postgres-agent-profile-store.js";
import { PostgresListingContentAssignmentStore } from "../src/infrastructure/db/postgres-listing-content-assignment-store.js";
import { buildCompetitorSnapshot } from "../src/application/competitive-intelligence/competitor-url.js";
import { PostgresCompetitorObservationStore } from "../src/infrastructure/db/postgres-competitor-observation-store.js";
import { analyzeCompetitorCohorts, type CompetitorObservation } from "../src/application/competitive-intelligence/analyze-competitors.js";
import { analyzeMarketContentPatterns } from "../src/application/competitive-intelligence/market-content-patterns.js";
import { buildCompetitorEditorialGuidance } from "../src/application/content/competitor-editorial-guidance.js";
import { analyzeTitlePerformance } from "../src/application/competitive-intelligence/title-performance-intelligence.js";
import { buildPromotionCostReports, type PromotionRankObservation } from "../src/application/promotion/promotion-cost-estimator.js";
import { buildSearchQueryPerformanceReports } from "../src/application/competitive-intelligence/search-query-performance.js";
import { buildQueryContentComparisons } from "../src/application/competitive-intelligence/query-content-performance.js";
import { planTitleExperiment, evaluateTitleExperiment } from "../src/application/competitive-intelligence/title-experiment.js";
import { PostgresTitleExperimentStore } from "../src/infrastructure/db/postgres-title-experiment-store.js";
import { buildCreativeExperimentReadModel } from "../src/application/experiments/creative-experiment-read-model.js";
import { planDescriptionExperiment, type DescriptionExperimentCandidate } from "../src/application/experiments/description-experiment.js";
import { evaluateDescriptionExperiment, isDescriptionMetricSource, type DescriptionExperimentMetricSnapshot } from "../src/application/experiments/description-experiment-evaluation.js";
import { PostgresDescriptionExperimentStore, type DescriptionConfounder } from "../src/infrastructure/db/postgres-description-experiment-store.js";
import { PostgresListingConversionIntelligenceStore } from "../src/infrastructure/db/postgres-listing-conversion-intelligence-store.js";
import { buildConversionHypotheses, buildListingPerformanceDiagnostics, compareConversionFeatures, compareConversionInteractions, filterListingConversionObservations, latestListingConversionObservations, type ListingConversionFilters } from "../src/application/content/listing-conversion-intelligence.js";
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
import { AvitoMcpVasPriceSource } from "../src/integrations/avito/mcp-vas-price-source.js";
import { AvitoMcpAutoloadSchemaSource } from "../src/integrations/avito/mcp-autoload-schema-source.js";
import { validateAvitoAutoloadXmlRecord } from "../src/application/ingestion/avito-autoload-validation.js";
import { buildAvitoAutoloadXmlFeed } from "../src/application/ingestion/avito-autoload-xml-feed.js";
import { buildAvitoNewBuildBatchXmlFeed } from "../src/application/ingestion/avito-newbuild-batch-feed.js";
import { mapNewBuildLotToAvitoAutoloadRecord } from "../src/application/ingestion/avito-newbuild-autoload-mapper.js";
import { buildNewBuildIntakeFromApprovedPassport } from "../src/application/content/newbuild-intake-from-passport.js";
import { startAvitoMcpReadRuntime, type AvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";
import { AvitoIntegrationError } from "../src/integrations/avito/types.js";
import { isValidBasicAuth, requiresContentStudioAuth } from "../src/integrations/content-studio/basic-auth.js";
import { buildNewBuildStudioReview } from "../src/application/content/newbuild-content-studio.js";
import { checkNewBuildClaimMedia } from "../src/application/content/newbuild-claim-media-check.js";
import { reviewNewBuildSeriesDifferentiation } from "../src/application/content/newbuild-series-differentiation.js";
import { reviewNewBuildBatchTextSimilarity, reviewNewBuildSeriesTextSimilarity, type NewBuildSeriesDraftText } from "../src/application/content/newbuild-series-text-similarity.js";
import { ingestDeveloperSiteIntoPassport } from "../src/application/property/ingest-developer-site.js";
import { resolveComplexSeedIdentity, isClearlyComplexScopedPage, isWithinComplexSeedPath } from "../src/application/property/resolve-complex-seed.js";
import { buildComplexMarketingProfile, deriveNearbyDestinationsFromPassportFacts } from "../src/application/property/build-complex-marketing-profile.js";
import { addPassportSubject } from "../src/application/property/add-passport-subject.js";
import { addPassportFact } from "../src/application/property/add-passport-fact.js";
import { ingestDocxIntoPassport } from "../src/application/property/ingest-docx-into-passport.js";
import { importApartmentInventoryCsv, importApartmentInventoryXlsx } from "../src/application/property/import-apartment-inventory-csv.js";
import { mapStoredDocxIntoPassport } from "../src/application/property/map-stored-docx-into-passport.js";
import { extractDocxDocument } from "../src/integrations/property-collector/docx-document-extractor.js";
import { extractRtfDocument } from "../src/integrations/property-collector/rtf-document-extractor.js";
import { buildDocxPassportMappingItems, buildDocxPassportSuggestedMappings, buildDocxPassportComplexAutoMappings } from "../src/integrations/property-collector/docx-passport-mapping.js";
import { reviewPassportFact, type PassportFactDecision } from "../src/application/property/review-passport-fact.js";
import { approvePropertyPassportVersion } from "../src/application/property/approve-property-passport-version.js";
import { updatePassportFactApplicability, type ApplicabilityDecision } from "../src/application/property/update-passport-fact-applicability.js";
import { persistPassportApplicabilityDecision } from "../src/application/property/persist-passport-applicability-decision.js";
import type { DocxPassportMapping } from "../src/integrations/property-collector/docx-passport-candidate-adapter.js";
import { validatePropertyPassportDraft, type PropertyPassportDraft, type PassportScope, type PassportMediaAsset } from "../src/domain/property-passport.js";
import { PostgresPropertyPassportStore } from "../src/infrastructure/db/postgres-property-passport-store.js";
import { PostgresPropertyResearchStore } from "../src/infrastructure/db/postgres-property-research-store.js";
import { HostRateLimiter } from "../src/integrations/property-collector/host-rate-limiter.js";
import { fetchPublicHtml } from "../src/integrations/property-collector/safe-http-fetcher.js";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";
import { buildListingDocx } from "../src/integrations/content-export/docx-listing-export.js";
import { PostgresAvitoWebhookInboxStore } from "../src/infrastructure/db/postgres-avito-webhook-inbox-store.js";
import { loadAvitoConversationCryptoConfig } from "../src/application/ingestion/avito-conversation-crypto-config.js";
import { readAvitoConversationPage } from "../src/application/ingestion/avito-conversation-query.js";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";
import { PostgresAvitoReadSyncStatusStore } from "../src/infrastructure/db/postgres-avito-read-sync-status-store.js";
import { handleAvitoWebhookIngress, type AvitoWebhookIngressConfig } from "../src/integrations/avito/webhook-ingress.js";

const host = process.env.CONTENT_STUDIO_HOST ?? "127.0.0.1";
const isLoopbackHost = host === "127.0.0.1" || host === "::1" || host === "localhost";
const port = Number(process.env.PORT ?? process.env.CONTENT_STUDIO_PORT ?? 4173);
const accessUsername = process.env.CONTENT_STUDIO_ACCESS_USER ?? "operator";
const accessPassword = process.env.CONTENT_STUDIO_ACCESS_PASSWORD;
const authConfigured = !!accessPassword;
if (requiresContentStudioAuth(host, process.env.NODE_ENV) && (!accessPassword || accessPassword.length < 16)) {
  throw new Error("Production или публичный Content Studio требует CONTENT_STUDIO_ACCESS_PASSWORD длиной не менее 16 символов");
}
const apiKey = process.env.OPENAI_API_KEY;
const modelName = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";
const databaseUrl = process.env.DATABASE_URL?.trim();
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 5 }) : undefined;
const avitoWebhookSecret = process.env.AVITO_WEBHOOK_SECRET?.trim();
const avitoWebhookPath = process.env.AVITO_WEBHOOK_PATH?.trim() || "/avito/webhook";
let avitoWebhookIngressConfig: AvitoWebhookIngressConfig | undefined;
const avitoWebhookInboxStore = pool ? new PostgresAvitoWebhookInboxStore(pool) : undefined;
const avitoConversationStore = pool ? new PostgresAvitoConversationStore(pool) : undefined;
const avitoReadSyncStatusStore = pool ? new PostgresAvitoReadSyncStatusStore(pool) : undefined;
if (avitoWebhookSecret) {
  const crypto = loadAvitoConversationCryptoConfig(process.env);
  if (!pool || !avitoWebhookInboxStore) {
    throw new Error("AVITO_WEBHOOK_SECRET requires DATABASE_URL; webhook deliveries must be durable before acknowledgement");
  }
  if (!/^\/[A-Za-z0-9/_-]+$/.test(avitoWebhookPath) || avitoWebhookPath.endsWith("/")) {
    throw new Error("AVITO_WEBHOOK_PATH must be an absolute path without a trailing slash");
  }
  avitoWebhookIngressConfig = {
    secret: avitoWebhookSecret,
    path: avitoWebhookPath,
    crypto: {
      referenceHmacKey: crypto.hmacKey,
      encryptionKey: crypto.encryptionKey,
      encryptionKeyVersion: crypto.encryptionKeyVersion,
    },
  };
}
const contentStore = pool ? new PostgresContentStudioStore(pool) : undefined;
const agentProfileStore = pool ? new PostgresAgentProfileStore(pool) : undefined;
const newBuildBatchStore = pool ? new PostgresNewBuildBatchStore(pool) : undefined;
const activeNewBuildBatches = new Set<string>();
const assignmentStore = pool ? new PostgresListingContentAssignmentStore(pool) : undefined;
const titleExperimentStore = pool ? new PostgresTitleExperimentStore(pool) : undefined;
const descriptionExperimentStore = pool ? new PostgresDescriptionExperimentStore(pool) : undefined;
const listingConversionIntelligenceStore = pool ? new PostgresListingConversionIntelligenceStore(pool) : undefined;
const metricSourceArtifactStore = pool ? new PostgresMetricSourceArtifactStore(pool) : undefined;
const competitorStore = pool ? new PostgresCompetitorObservationStore(pool) : undefined;
const promotionRankStore = pool ? new PostgresPromotionRankObservationStore(pool) : undefined;
const vasPriceStore = pool ? new PostgresVasPriceSnapshotStore(pool) : undefined;
const cpxSnapshotStore = pool ? new PostgresCpxSnapshotStore(pool) : undefined;
const economicSnapshotStore = pool ? new PostgresEconomicSnapshotStore(pool) : undefined;
const learningStore = pool ? new PostgresLearningStore(pool) : undefined;
const propertyResearchStore = pool ? new PostgresPropertyResearchStore(pool) : undefined;
let avitoReadOnlyApi: AvitoReadOnlyApi | undefined;
try { avitoReadOnlyApi = new AvitoReadOnlyApi(loadAvitoConfig()); } catch { /* Retained for CPX until that read path is migrated. */ }
let avitoMcpRuntime: AvitoMcpReadRuntime | undefined;
let avitoMcpVasPriceSource: AvitoMcpVasPriceSource | undefined;
let avitoMcpAutoloadSchemaSource: AvitoMcpAutoloadSchemaSource | undefined;
const avitoMcpRuntimeReady = startAvitoMcpReadRuntime()
  .then((runtime) => {
    avitoMcpRuntime = runtime;
    if (runtime) {
      if (runtime.availableTools.includes("user_get_user_info_self") && runtime.availableTools.includes("items_post_vas_prices")) {
        avitoMcpVasPriceSource = new AvitoMcpVasPriceSource(runtime.client);
      }
      if (runtime.availableTools.includes("autoload_user_docs_tree") && runtime.availableTools.includes("autoload_user_docs_node_fields")) {
        avitoMcpAutoloadSchemaSource = new AvitoMcpAutoloadSchemaSource(runtime.client);
      }
      process.stdout.write("Avito MCP read-only runtime: ready\n");
    }
  })
  .catch((error) => {
    console.error("Avito MCP read-only runtime unavailable:", error instanceof Error ? error.message : "unknown error");
  });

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
.result input,.result textarea{width:100%;border:1px solid #e5e8e1;border-radius:9px;padding:11px 12px;font:inherit;font-size:14px;margin-bottom:9px}.result input{font-weight:750;font-size:16px}.result textarea{min-height:155px;line-height:1.55;resize:vertical}.issues{font-size:12px;color:#866326;margin:2px 0 12px;padding-left:17px}.result-actions{display:flex;justify-content:space-between;align-items:center;gap:10px}.copy{background:#edf1e9;color:#344a35}.facts{font-size:11px;color:#899087;margin-top:12px}.notice{display:none;padding:12px 14px;background:#fff1dc;border-radius:10px;color:#805b1b;font-size:13px;margin-bottom:14px}.photo-panel{margin-top:18px;background:#fff;border:1px solid #e7e9e3;border-radius:18px;padding:20px}.advanced-tools{margin:0 0 20px}.advanced-tools>summary{cursor:pointer;font-size:15px;font-weight:750;color:#354634;list-style:none}.advanced-tools>summary::-webkit-details-marker{display:none}.advanced-tools>summary:after{content:"＋";float:right;color:#71816b}.advanced-tools[open]>summary:after{content:"−"}.advanced-tools-content>.photo-panel{margin:0 0 16px}.advanced-tools-content>.photo-panel:last-child{margin-bottom:0}.manual-fallback{margin:18px 0}.manual-fallback>summary{cursor:pointer;font-size:15px;font-weight:750;color:#354634;list-style:none}.manual-fallback>summary::-webkit-details-marker{display:none}.manual-fallback>summary:after{content:"＋";float:right;color:#71816b}.manual-fallback[open]>summary:after{content:"−"}.photo-panel h2{font-size:17px;margin:0 0 8px}.photo-panel p{font-size:12px;color:#737b70;line-height:1.5}.photo-upload{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px}.photo-upload input{max-width:100%;font-size:13px}.photo-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:16px}.photo-card{border:1px solid #e5e8e1;border-radius:12px;padding:12px;min-width:0}.photo-card img{width:100%;height:150px;object-fit:cover;border-radius:8px;background:#f1f2ef}.photo-card strong{display:block;font-size:13px;margin:10px 0 6px;overflow-wrap:anywhere}.photo-score{font-size:12px;color:#52694e;font-weight:700}.photo-feedback{font-size:12px;line-height:1.5;color:#5f665d}.analytics-panel{margin:22px 0;background:#fff;border:1px solid #e7e9e3;border-radius:18px;padding:20px}.analytics-panel>summary{cursor:pointer;font-weight:800;font-size:17px;color:#354634;list-style:none}.analytics-panel>summary::-webkit-details-marker{display:none}.analytics-panel>summary:after{content:"＋";float:right;color:#71816b}.analytics-panel[open]>summary:after{content:"−"}.analytics-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:18px 0}.analytics-kpi{border:1px solid #e7e9e3;border-radius:12px;padding:13px}.analytics-kpi strong{display:block;font-size:22px;letter-spacing:-.03em}.analytics-kpi span{font-size:11px;color:#737b70}.analytics-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.analytics-filters .field{margin:0}.analytics-actions{display:flex;gap:8px;align-items:center;margin-top:14px}.analytics-result{margin-top:16px;border-top:1px solid #edf0e9;padding-top:14px}.analytics-signal{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #edf0e9}.analytics-signal:last-child{border-bottom:0}.analytics-signal small{display:block;color:#737b70;font-size:11px;margin-top:4px}.analytics-delta{font-weight:800;font-variant-numeric:tabular-nums}.analytics-note{font-size:12px;color:#737b70;line-height:1.55;background:#f7f8f5;border-radius:10px;padding:12px;margin-top:14px}.analytics-error{color:#a33d35;font-size:13px;margin-top:12px}.analytics-listing{border:1px solid #e7e9e3;border-radius:12px;padding:13px;margin:10px 0}.analytics-listing-head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}.analytics-listing-head span{font-size:12px;font-weight:700;color:#66785f}.analytics-listing-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:12px 0;font-size:12px;color:#687066}.analytics-listing p{font-size:13px;margin:8px 0}.analytics-listing small{font-size:12px;color:#687066;line-height:1.5}@media(max-width:850px){.analytics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.analytics-filters{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:520px){.analytics-grid,.analytics-filters{grid-template-columns:1fr}}
@media(max-width:850px){.layout{grid-template-columns:1fr}.panel{position:static}.shell{padding:22px 14px 50px}h1{font-size:28px}header{margin-bottom:24px}}

/* UX refinement: clearer hierarchy, touch targets, keyboard focus and compact mobile flow. */
:root{color-scheme:light;--ink:#202820;--muted:#667064;--line:#dfe5da;--surface:#fff;--surface-soft:#f8faf6;--accent:#294532;--accent-soft:#e9f0e7;--focus:#315fba}
html{scroll-behavior:smooth;scroll-padding-top:18px}
body{color:var(--ink);-webkit-font-smoothing:antialiased}
button,a,input,select,textarea,summary{ -webkit-tap-highlight-color:transparent}
button,a{touch-action:manipulation}
button{min-height:42px;transition:background-color .16s ease,border-color .16s ease,transform .16s ease}
button:hover:not(:disabled){filter:brightness(.97)}
button:active:not(:disabled){transform:translateY(1px)}
button:disabled{cursor:not-allowed;opacity:.55}
a{color:#31583b;text-underline-offset:3px}
:focus-visible{outline:3px solid color-mix(in srgb,var(--focus) 72%,transparent);outline-offset:3px}
.field label{font-size:13px;color:#465244;line-height:1.4}
.field input,.field textarea,.field select,.result input,.result textarea{min-height:44px;border-color:var(--line);border-radius:11px;transition:border-color .15s ease,box-shadow .15s ease}
.field input:focus,.field textarea:focus,.field select:focus,.result input:focus,.result textarea:focus{border-color:#789176;outline:0;box-shadow:0 0 0 3px #78917624}
.field textarea,.result textarea{min-height:104px;line-height:1.55}
.field input::placeholder,.field textarea::placeholder,.result input::placeholder,.result textarea::placeholder{color:#9aa196}
.hint{font-size:12px;color:#6d7669;line-height:1.6}
.muted{color:#737d70}
.copy{border:1px solid #dce5d8;background:var(--accent-soft);min-height:42px}
.copy:hover:not(:disabled){background:#dfe9dc}
.primary{background:var(--accent);min-height:46px}
.primary:hover:not(:disabled){background:#203a28}
.panel,.result,.photo-panel,.analytics-panel{border-color:#e1e7de;box-shadow:0 3px 14px #25301a09}
.result{padding:clamp(16px,2.4vw,22px)}
.photo-panel,.analytics-panel{padding:clamp(15px,2.4vw,22px)}
details>summary{line-height:1.45}
details>summary:focus-visible{border-radius:6px}
#newbuild-workflow-intro{padding:clamp(16px,2.8vw,24px)}
#newbuild-workflow-intro nav{margin-top:14px}
#newbuild-workflow-intro nav a{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:9px 13px;border-radius:10px;text-decoration:none;font-size:13px}
#newbuild-workflow-intro nav a:hover{background:#dfe9dc}
#passport-workspace>.results-head{margin-bottom:12px}
#passport-workspace>.panel{padding:clamp(15px,2.5vw,24px)}
#passport-autointake{background:var(--surface-soft);border-color:#dfe7dc}
#passport-autointake .result-top strong{font-size:15px}
#passport-auto-seed-url{min-height:48px}
#passport-auto-intake-button{margin-top:2px}
#passport-copy-generation,#passport-fact-registry{scroll-margin-top:16px}
#passport-copy-generation{padding:clamp(15px,2.5vw,22px);border:1px solid #e4e9e1;border-radius:14px;background:#fcfdfb}
#passport-copy-results{gap:12px}
#passport-copy-results .result{box-shadow:none}
.result-actions{flex-wrap:wrap}
.result-actions>*{min-width:0}
.photo-upload{gap:10px}
.photo-upload button{flex:0 0 auto}
#avito-diagnostic-output{border:1px solid #e1e7de}
@media(max-width:850px){
 .shell{padding:18px 14px 42px}
 header{align-items:flex-start;gap:12px;margin-bottom:20px}
 .brand{font-size:18px}
 header>div:last-child{flex-wrap:wrap;justify-content:flex-end}
 h1{font-size:clamp(25px,6vw,30px);line-height:1.12}
 .sub{margin-bottom:18px}
 .twocol{grid-template-columns:1fr;gap:0}
 .results-head{align-items:flex-start;gap:8px;flex-wrap:wrap}
 .result-actions{align-items:stretch}
 .result-actions button,.result-actions a{flex:1 1 180px;text-align:center}
 #newbuild-workflow-intro nav{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))}
 #newbuild-workflow-intro nav a{width:100%;text-align:center}
}
@media(max-width:520px){
 .shell{padding:14px 10px 32px}
 header{align-items:center}
 .brand{font-size:16px}
 .status{font-size:11px;padding:7px 9px}
 #newbuild-workflow-intro nav{grid-template-columns:1fr}
 .result-top{align-items:flex-start;flex-wrap:wrap}
 .photo-upload{align-items:stretch}
 .photo-upload button{width:100%}
 .analytics-grid,.analytics-filters{grid-template-columns:1fr}
 .analytics-actions{align-items:stretch;flex-direction:column}
 .analytics-actions button{width:100%}
 .analytics-listing-metrics{grid-template-columns:1fr 1fr}
 .result input{font-size:15px}
}
@media(prefers-reduced-motion:reduce){
 html{scroll-behavior:auto}
 *,*::before,*::after{transition:none!important;animation:none!important}
}
</style></head><body><main class="shell">
<header><div class="brand">AVITO <span>AI</span> / CONTENT STUDIO</div><div style="display:flex;gap:14px;align-items:center"><a href="/conversations" style="color:#405a43;text-decoration:none;font-size:13px;font-weight:700">Переписки</a><div class="status">Черновики · без публикации</div></div></header>
<details id="agent-profile-panel" class="photo-panel" style="margin:0 0 16px"><summary style="cursor:pointer;font-weight:750;color:#354634">Профиль агента · заполнить один раз</summary><div style="padding-top:14px">
  <h2>Профиль ответственного агента</h2>
  <p>Заполните один раз. Имя и ответственность будут автоматически использоваться в объявлениях. Не указывайте телефон и личные контакты.</p>
  <div class="twocol"><div class="field"><label for="agent-profile-name">Имя и фамилия</label><input id="agent-profile-name" maxlength="120" autocomplete="name" placeholder="Например, Никита Иванов"></div><div class="field"><label for="agent-profile-role">Роль</label><input id="agent-profile-role" maxlength="120" placeholder="Например, специалист по новостройкам"></div></div>
  <div class="field"><label for="agent-profile-company">Агентство / компания (необязательно)</label><input id="agent-profile-company" maxlength="160" placeholder="Название агентства"></div>
  <div class="field"><label for="agent-profile-responsibility">За что отвечает агент в сделке</label><textarea id="agent-profile-responsibility" maxlength="240" placeholder="Например, подбор квартиры и сопровождение покупки"></textarea></div>
  <div class="result-actions"><button class="copy" id="agent-profile-save" type="button">Сохранить профиль</button><span class="muted" id="agent-profile-status" aria-live="polite">Загружаем профиль…</span></div>
</div></details>
<section id="newbuild-workflow-intro" class="photo-panel" style="margin:0 0 16px">
  <h1 style="margin:0 0 8px">Подготовка объявления о новостройке</h1>
  <p class="sub" style="margin:0 0 8px">Создайте или откройте паспорт ЖК, выберите квартиру и получите объявление. Система использует подтверждённые сведения и не добавляет неподтверждённые факты.</p>
  <p class="hint" style="margin:0 0 14px">Начните с паспорта по ссылке на сайт застройщика ниже. Документы и дополнительные настройки можно добавить позже — они не нужны для первого шага.</p>
  <p class="hint" style="margin:0 0 12px">Сбор с сайта застройщика, ручное добавление фактов и профиль покупателя — дополнительные инструменты. Основной путь состоит из пяти понятных этапов.</p>
  <nav aria-label="Этапы подготовки объявления" style="display:flex;flex-wrap:wrap;gap:8px">
    <a class="copy" href="#passport-workspace">1. Паспорт ЖК</a>
    <a class="copy" href="#passport-fact-registry-details">2. Проверка фактов</a>
    <a class="copy" href="#passport-copy-generation">3. Квартира и объявление</a>
    <a class="copy" href="#passport-copy-results">4. Редактура и экспорт</a>
    <a class="copy" href="#passport-version-history">5. История версий</a>
  </nav>
</section>

<section id="passport-workspace" style="margin:24px 0 0">
  <div class="results-head"><h2>1. Паспорт ЖК</h2><span class="muted">Создание и открытие объекта</span></div>
  <div class="panel" style="position:static;max-width:none">
    <p class="hint" style="margin-top:0">Основной сценарий — автоматический сбор по одной ссылке ниже. Документы можно добавить позже для обогащения паспорта. Ручное создание оставлено только как резервный вариант.</p>
    <details class="result" style="margin-bottom:16px;padding:12px 16px">
      <summary style="cursor:pointer;font-size:12px;color:#66705f">Открыть паспорт по ID — ручной способ</summary>
      <div class="twocol" style="margin-top:12px">
        <div class="field"><label for="passport-open-id">ID паспорта</label><input id="passport-open-id" maxlength="160" placeholder="ID паспорта"></div>
        <div class="field" style="display:flex;align-items:end"><button class="copy" id="passport-open" type="button" style="width:100%">Открыть паспорт</button></div>
      </div>
    </details><div class="twocol">
      <div class="field"><label for="passport-recent-list">Открыть сохранённый паспорт</label><select id="passport-recent-list" class="field"><option value="">Загружаем список паспортов…</option></select></div>
      <div class="field" style="display:flex;align-items:end"><button class="copy" id="passport-refresh-list" type="button" style="width:100%">Обновить список</button></div>
    </div>
    <section class="result" id="passport-autointake" style="margin:0 0 16px;padding:16px">
      <div class="result-top"><strong>Автоматический сбор паспорта</strong><span class="verdict">Один ввод</span></div>
      <p class="hint" style="margin:0 0 12px">Пока работает сбор по публичной ссылке. Поиск только по названию ЖК не подключён: мы не нашли бесплатный источник с подтверждённым правом коммерческого использования. Вставьте страницу проекта или ЖК; система сама определит идентичность, создаст паспорт и соберёт безопасно доступные страницы.</p>
      <div class="field"><label for="passport-auto-seed-url">Публичная ссылка на страницу ЖК или проекта</label><input id="passport-auto-seed-url" type="text" maxlength="2000" placeholder="https://застройщик.рф/project/..." autocomplete="url"></div>
      <button class="primary" id="passport-auto-intake-button" type="button">Создать паспорт по ссылке</button>
      <p class="hint" id="passport-auto-intake-status" aria-live="polite"></p>
    </section>
    <details class="result" style="margin:0 0 16px;padding:14px 18px"><summary style="cursor:pointer;font-weight:700">Ручное создание паспорта — резервный вариант</summary>
    <div id="passport-create-fields" style="margin-top:12px">
      <div class="twocol">
        <div class="field"><label>Название ЖК</label><input id="passport-complex-name" maxlength="200" placeholder="ЖК Северный парк" required></div>
        <div class="field"><label>Город</label><input id="passport-city" maxlength="120" placeholder="Воронеж" required></div>
      </div>
      <details class="result" style="margin:12px 0;padding:12px 16px">
        <summary style="cursor:pointer;font-size:12px;font-weight:700">Дополнительные сведения — необязательно</summary>
        <div style="padding-top:12px">
          <div class="field"><label>Название источника</label><input id="passport-source-title" maxlength="255" value="Документ, предоставленный менеджером"></div>
          <div class="field"><label for="passport-developer-website">Официальная страница ЖК на сайте застройщика — необязательно</label><input id="passport-developer-website" type="url" maxlength="2000" placeholder="https://developer.ru"><p class="hint">Укажите страницу именно этого ЖК, а не главную страницу компании. Она будет сохранена как официальный источник.</p></div>
          <div class="twocol">
            <div class="field"><label>Корпус (необязательно)</label><input id="passport-building-name" maxlength="200" placeholder="Корпус 1"></div>
            <div class="field"><label>Номер квартиры / лота (необязательно)</label><input id="passport-lot-reference" maxlength="80" placeholder="Квартира 1204"></div>
          </div>
        </div>
      </details>
      <button class="primary" id="passport-create" type="button">Создать паспорт вручную</button>
    </div>
    </details>
    <div id="passport-upload-fields" hidden style="margin-top:20px">
      <div class="field"><label>Материалы паспорта объекта (DOCX и RTF)</label><input id="passport-docx-file" type="file" multiple accept=".docx,.rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/rtf,text/rtf"><p class="hint">Можно выбрать до 10 документов за раз. Каждый файл — до 5 МБ; оригиналы сохраняются в паспорте, а сопоставление доступно отдельно для каждого документа. Система автоматически предлагает поля для однозначных подписей; остальные фрагменты можно сопоставить вручную.</p></div>
      <button class="primary" id="passport-upload" type="button">Загрузить документы</button>
      <div class="field" style="margin-top:16px"><label for="passport-inventory-csv-file">Квартирный реестр застройщика (CSV/XLSX)</label><input id="passport-inventory-csv-file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"><p class="hint">Один CSV или XLSX-файл до 5 МБ и 500 квартир. Для XLSX используется первый видимый лист. Нужны колонки «Корпус» и «Квартира»; цена, площадь, комнаты, этаж и другие поля распознаются по заголовкам. Импортированные значения подтверждаются владельцем загрузки; автор, дата и исходные ячейки сохраняются. Для цены и наличия фиксируется дата загрузки как дата проверки. Это не подтверждает право агентства на продажу.</p></div>
      <button class="copy" id="passport-inventory-csv-import" type="button">Импортировать квартиры</button>
      <div class="hint" id="passport-inventory-csv-report" aria-live="polite"></div>
    </div>
    <p class="hint" id="passport-workspace-status" aria-live="polite">Сначала создайте паспорт ЖК.</p>
    <div class="result-actions" id="passport-approval-actions" hidden>
      <button class="copy" id="passport-approve" type="button">Утвердить текущую версию паспорта</button>
      <span class="hint" id="passport-approval-status" aria-live="polite">Утверждение создаёт отдельную неизменяемую версию.</span>
    </div>
    <details class="result" id="passport-developer-collection-panel" style="margin-top:14px;padding:14px 18px" hidden>
      <summary style="cursor:pointer;font-weight:700">Собрать сведения с сайта застройщика — необязательно</summary>
      <p class="hint">Указанная страница ЖК будет отнесена к паспорту этого ЖК. Найденные внутренние страницы сохранятся как доказательства, но останутся без привязки к корпусу или квартире до отдельного сопоставления. Все найденные факты — кандидаты, не подтверждённые сведения.</p>
      <button class="copy" id="passport-developer-collect" type="button">Собрать сведения и сохранить новую версию</button>
      <p class="hint" id="passport-developer-collection-status" aria-live="polite"></p>
      <div id="passport-developer-page-mapping" hidden style="margin-top:14px"></div>
    </details>
    <div id="passport-review-fields" hidden style="margin-top:20px">
      <details class="result" id="passport-subject-addition" style="margin-bottom:18px;padding:14px 18px">
        <summary style="cursor:pointer;font-weight:700">Добавить корпус или квартиру</summary>
        <p class="hint">Паспорт ЖК может содержать несколько корпусов и квартир. Добавляйте квартиру в существующий корпус или создайте новый корпус. Новая структура сохранится отдельной версией паспорта; факты для неё нужно внести и проверить отдельно.</p>
        <div class="field"><label for="passport-subject-building">Корпус</label><select id="passport-subject-building" class="field"></select></div>
        <div class="field" id="passport-subject-new-building-field" hidden><label for="passport-subject-new-building">Название нового корпуса</label><input id="passport-subject-new-building" maxlength="200" placeholder="Корпус 2"></div>
        <div class="field"><label for="passport-subject-lot-reference">Номер квартиры / лота</label><input id="passport-subject-lot-reference" maxlength="80" placeholder="Квартира 1204"></div>
        <button class="copy" id="passport-subject-add" type="button">Добавить в паспорт</button>
        <p class="hint" id="passport-subject-status" aria-live="polite"></p>
      </details>
      <div class="results-head"><h2>Фрагменты документа</h2><span class="muted" id="passport-extraction-meta"></span></div>
      <div class="field"><label for="passport-docx-artifact">Документ для сопоставления</label><select id="passport-docx-artifact" class="field" disabled><option value="">Сначала загрузите документ</option></select></div>
      <p class="hint">Однозначные пары «подпись — значение» уже сопоставлены, если для их уровня найден ровно один объект. Проверьте предложения; для неоднозначных фрагментов выберите характеристику и точный корпус или квартиру вручную. Ненужные фрагменты оставьте без сопоставления.</p>
      <div class="field"><label for="passport-docx-target-subject">Для неоднозначных подсказок выберите точный объект</label><select id="passport-docx-target-subject" class="field" disabled><option value="">Выберите точный объект</option></select></div>
      <p class="hint">После выбора объекта система автоматически заполнит подходящие распознанные сопоставления. Ничего не нужно нажимать дополнительно; неоднозначные строки останутся без выбора.</p>
      <div id="passport-mapping-rows" class="cards"></div>
      <button class="primary" id="passport-map" type="button" style="margin-top:14px">Сохранить сопоставленные факты как кандидаты</button>
      <div id="passport-candidate-results" class="cards" style="margin-top:16px"></div>
      <details open class="result" style="margin-top:18px;padding:18px" id="passport-lead-magnet-panel">
        <summary style="cursor:pointer;font-weight:700">Основное предложение покупателю</summary>
        <p class="hint">Выберите основное предложение, которое вы действительно готовы предоставить покупателю. Это может быть презентация, видео, планировка, документ или другой подготовленный материал. Выбранное предложение попадёт в CTA объявления; генератор не заменяет его презентацией по умолчанию и не придумывает дополнительные услуги. Для квартиры более точный выбор перекрывает общий: предложение квартиры важнее предложения корпуса, а корпуса — предложения ЖК. Если на одном уровне выбрано несколько материалов, система не угадывает, какой использовать. Без выбранного материала черновик можно создавать, редактировать и экспортировать, но он не будет READY. Нажимая кнопку ниже, вы также подтверждаете, что вправе передавать этот материал покупателям и действительно готовы его предоставить. Система отметит права и предложение как подтверждённые.</p>
        <div class="field"><label for="passport-lead-magnet-kind">Тип материала</label><select id="passport-lead-magnet-kind"><option value="PRESENTATION">Презентация</option><option value="VIDEO">Видео</option><option value="UNIT_PLAN">Планировка квартиры</option><option value="MASTER_PLAN">Генплан</option><option value="DOCUMENT">Документ / расчёт</option><option value="OTHER">Другой материал</option></select></div>
        <div class="field"><label for="passport-lead-magnet-artifact">Существующий артефакт</label><select id="passport-lead-magnet-artifact"><option value="">Откройте паспорт</option></select></div>
        <div class="field"><label for="passport-lead-magnet-subject">К какому объекту относится</label><select id="passport-lead-magnet-subject"><option value="">Откройте паспорт</option></select></div>
        <div class="field"><label for="passport-lead-magnet-title">Название предложения</label><input id="passport-lead-magnet-title" maxlength="200" placeholder="Например: Расчёт платежа по выбранной программе"></div>
        <div class="field"><label for="passport-lead-magnet-summary">Что именно получит покупатель</label><textarea id="passport-lead-magnet-summary" maxlength="1000" placeholder="Что конкретно получит покупатель и какую задачу это поможет решить"></textarea></div>
        <button class="copy" id="passport-lead-magnet-save" type="button" disabled>Подтвердить права и выбрать предложение</button>
        <p class="hint" id="passport-lead-magnet-status" aria-live="polite">Откройте паспорт, чтобы выбрать артефакт.</p>
      </details>
      <details class="result" id="passport-marketing-profile-details" style="margin-top:18px;padding:14px 18px"><summary style="cursor:pointer;font-weight:700">Дополнительно: маркетинговый профиль ЖК</summary>
<section class="result" style="margin-top:12px;padding:18px" id="passport-marketing-profile">
        <div class="results-head"><h3>Маркетинговый профиль ЖК</h3><button class="copy" type="button" id="passport-marketing-profile-refresh">Обновить профиль</button></div>
        <p class="hint">Характеристики, практические преимущества и гипотезы позиционирования показаны отдельно. Гипотезы не являются доказанным превосходством над конкурентами.</p>
        <p class="hint" id="passport-marketing-profile-status" aria-live="polite">Откройте паспорт, чтобы построить профиль.</p>
        <div id="passport-marketing-profile-content"></div>
      </section>
            </details>
<details class="result" id="passport-fact-registry-details" style="margin-top:12px;padding:14px 18px"><summary style="cursor:pointer;font-weight:700">Проверка фактов и источников перед генерацией</summary>
<div class="result" style="margin-top:12px" id="passport-fact-registry">
        <div class="results-head"><h3>Реестр фактов и доказательств</h3><button class="copy" type="button" id="passport-facts-refresh">Обновить</button></div>
        <p class="hint">Перед генерацией проверьте источник, статус и применимость фактов к выбранной квартире. В объявление попадут только факты с подходящим подтверждённым статусом. Реестр показывает факты выбранной версии паспорта; исторические версии доступны только для чтения. Статус кандидата не означает подтверждение.</p>
        <div class="twocol">
          <div class="field"><label for="passport-facts-version">Версия паспорта</label><select id="passport-facts-version"><option value="">Последняя версия</option></select></div>
          <div class="field"><label for="passport-facts-scope">Уровень объекта</label><select id="passport-facts-scope"><option value="">Все уровни</option><option value="COMPLEX">ЖК</option><option value="BUILDING">Корпус</option><option value="LOT">Квартира</option></select></div>
          <div class="field"><label for="passport-facts-status">Статус</label><select id="passport-facts-status"><option value="">Все статусы</option><option value="CANDIDATE">Требует проверки</option><option value="VERIFIED">Проверен по источнику</option><option value="OPERATOR_CONFIRMED">Подтверждён менеджером</option><option value="CONFLICTED">Есть противоречие</option><option value="STALE">Устарел</option><option value="REJECTED">Отклонён</option><option value="UNKNOWN">Не подтверждён</option></select></div>
        </div>
        <details class="result" style="margin:12px 0;padding:14px" id="passport-manual-fact-panel">
          <summary style="cursor:pointer;font-weight:700">Добавить факт вручную</summary>
          <p class="hint">Внесите известное значение и укажите, откуда оно получено. Новый факт сохранится как кандидат и не попадёт в объявление до отдельной проверки. Ручной ввод не заменяет документ застройщика или актуальную выгрузку.</p>
          <p class="hint">Для XML новостройки можно добавить ID из справочника Avito на уровне ЖК или корпуса. Он останется кандидатом до проверки и попадёт в фид только при явной применимости к квартире и наличии соответствующего поля в выбранной категории.</p>
          <div class="field"><label for="passport-manual-fact-key">Характеристика</label><select id="passport-manual-fact-key" class="field"></select></div>
          <div class="field"><label for="passport-manual-fact-subject">К какому объекту относится</label><select id="passport-manual-fact-subject" class="field"></select></div>
          <div class="field"><label for="passport-manual-fact-value">Значение</label><input id="passport-manual-fact-value" maxlength="300" placeholder="Например, 42.6 или IV квартал 2027"></div>
          <div class="field"><label for="passport-manual-fact-unit">Единица измерения (если нужна)</label><input id="passport-manual-fact-unit" maxlength="40" placeholder="м², ₽, этаж"></div>
          <div class="field"><label for="passport-manual-fact-origin">Откуда известно значение</label><textarea id="passport-manual-fact-origin" maxlength="1000" placeholder="Например: сверено с актуальным прайсом отдела продаж от 19.12.2026"></textarea></div>
          <button class="copy" id="passport-manual-fact-save" type="button">Сохранить как кандидат</button>
          <p class="hint" id="passport-manual-fact-status" aria-live="polite"></p>
        </details>
        <p class="hint" id="passport-facts-meta" aria-live="polite">Реестр ещё не загружен.</p>
        <div id="passport-facts-list" class="facts"></div>
      </div>
            </details>
<details class="result" id="passport-applicability-tools" style="margin-top:18px;padding:18px">
        <summary style="cursor:pointer;font-weight:700">Применимость фактов — только если сведения ЖК или корпуса относятся к выбранной квартире</summary>
        <p class="hint">Явно укажите, на какие конкретные корпуса или квартиры распространяется подтверждённый факт. Связи можно отозвать; старые версии сохраняются.</p>
        <label for="passport-app-fact">Исходный факт</label><select id="passport-app-fact" class="field"></select><div class="photo-card" id="passport-app-fact-evidence" aria-live="polite"></div>
        <label for="passport-app-scope">Уровень объектов</label><select id="passport-app-scope" class="field"><option value="BUILDING">Корпуса</option><option value="LOT">Квартиры</option></select>
        <label for="passport-app-targets">Конкретные объекты (можно выбрать несколько)</label><select id="passport-app-targets" class="field" multiple size="4"></select><div class="result-actions"><button class="copy" type="button" id="passport-app-select-all">Выбрать все подходящие</button><button class="copy" type="button" id="passport-app-clear">Снять выбор</button></div><p class="hint">Кнопка выбирает только объекты текущего ЖК/корпуса. Связь сохранится после нажатия «Создать связь» с указанным основанием.</p><p class="hint" id="passport-app-target-status" aria-live="polite"></p>
        <label for="passport-app-rationale">Основание применимости</label><textarea id="passport-app-rationale" class="field" rows="2" maxlength="1000" placeholder="На каком основании факт распространяется на выбранные объекты?"></textarea>
        <div class="result-actions"><button class="copy" type="button" id="passport-app-create">Создать связь</button></div>
        <div id="passport-app-existing" class="facts"></div>
      </details>
      <div class="result" style="margin-top:18px" id="passport-copy-generation">
        <h3>Создать объявление из паспорта</h3>
        <p class="hint">Генератор использует последнюю версию паспорта и только подтверждённые факты выбранной квартиры. Факты ЖК/корпуса учитываются лишь при явной связи применимости.</p>
        <div class="twocol">
          <div class="field"><label for="passport-copy-lot">Квартира</label><select id="passport-copy-lot"><option value="">Сначала откройте паспорт</option></select></div>
          <div class="field"><label for="passport-copy-stage">Стадия строительства</label><select id="passport-copy-stage"><option value="" selected>Выберите стадию</option><option value="PLANNED">Планируется</option><option value="UNDER_CONSTRUCTION">Строится</option><option value="COMMISSIONED">Введён в эксплуатацию</option><option value="UNKNOWN">Не подтверждена</option></select></div>
        </div>
        <details class="field" id="passport-copy-buyer-brief" style="border:1px solid #e7e9e3;border-radius:10px;padding:12px">
          <summary style="cursor:pointer;font-size:13px;font-weight:700">Профиль конкретного покупателя — Buyer Brief (необязательно)</summary>
          <p class="hint">Система автоматически использует паспорт и загруженные исследования. Заполняйте эти поля только если есть конкретное уточнение, которого нет в материалах; профиль покупателя не обязателен.</p>
          <div class="field"><label for="passport-copy-audience">Дополнительный контекст аудитории (необязательно)</label><input id="passport-copy-audience" maxlength="500" placeholder="Уточнение к уже загруженным материалам, если оно есть"></div>
          <div class="field"><label for="passport-copy-buyer-context">Контекст покупателя</label><input id="passport-copy-buyer-context" maxlength="240" placeholder="Например: работает из дома"></div>
          <div class="field"><label for="passport-copy-buyer-goal">Главная задача</label><input id="passport-copy-buyer-goal" maxlength="240" placeholder="Например: найти квартиру с отдельным рабочим местом"></div>
          <div class="field"><label for="passport-copy-buyer-hard">Обязательные требования — по одному на строку</label><textarea id="passport-copy-buyer-hard" maxlength="2400" placeholder="Что обязательно должно быть"></textarea></div>
          <div class="field"><label for="passport-copy-buyer-preferences">Предпочтения — по одному на строку</label><textarea id="passport-copy-buyer-preferences" maxlength="2400" placeholder="Что желательно, но не обязательно"></textarea></div>
          <div class="field"><label for="passport-copy-buyer-concerns">Опасения и возражения — по одному на строку</label><textarea id="passport-copy-buyer-concerns" maxlength="2400" placeholder="Что нужно проверить или прояснить"></textarea></div>
          <details style="margin-top:10px"><summary style="cursor:pointer">Ситуация, критерии выбора и свидетельства (необязательно)</summary>
            <div class="field"><label for="passport-copy-buyer-situation">Текущая ситуация</label><textarea id="passport-copy-buyer-situation" maxlength="480" placeholder="Что происходит сейчас и что покупатель хочет изменить"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-trigger">Триггер и желаемый срок</label><textarea id="passport-copy-buyer-trigger" maxlength="480" placeholder="Что запустило поиск и когда нужен результат"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-financial">Финансовый сценарий (только необходимое)</label><textarea id="passport-copy-buyer-financial" maxlength="480" placeholder="Например: продажа текущей квартиры + доплата; ипотека — условия уточняются"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-progress">Что уже сделано при выборе</label><textarea id="passport-copy-buyer-progress" maxlength="480" placeholder="Какие ЖК изучены, были ли просмотры, запросы документов или предложения"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-criteria">Критерии выбора — по одному на строку</label><textarea id="passport-copy-buyer-criteria" maxlength="2400"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-alternatives">С чем сравнивает — по одному на строку</label><textarea id="passport-copy-buyer-alternatives" maxlength="2400"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-reported">Слова покупателя — по одному наблюдению на строку</label><textarea id="passport-copy-buyer-reported" maxlength="2400" placeholder="Дословные формулировки, без интерпретации"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-observed">Наблюдавшиеся действия — по одному на строку</label><textarea id="passport-copy-buyer-observed" maxlength="2400" placeholder="Например: запросил планировки, сравнил два ЖК"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-inferences">Выводы менеджера — по одному на строку</label><textarea id="passport-copy-buyer-inferences" maxlength="2400" placeholder="Интерпретации с указанием основания"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-hypotheses">Гипотезы для проверки — по одной на строку</label><textarea id="passport-copy-buyer-hypotheses" maxlength="2400"></textarea></div>
            <div class="field"><label for="passport-copy-buyer-evidence-source">Источник сведений</label><select id="passport-copy-buyer-evidence-source"><option value="">Не указан</option><option value="BUYER_INTERVIEW">Интервью с покупателем</option><option value="CRM_RECORD">Запись CRM</option><option value="AVITO_CHAT">Чат Авито</option><option value="CALL">Звонок</option><option value="VIEWING_FEEDBACK">Обратная связь после просмотра</option><option value="MANAGER_NOTE">Заметка менеджера</option><option value="SEGMENT_RESEARCH">Исследование сегмента</option><option value="MULTIPLE">Несколько источников</option><option value="UNSPECIFIED">Неизвестно</option></select></div>
            <div class="field"><label for="passport-copy-buyer-evidence-date">Дата фиксации сведений</label><input id="passport-copy-buyer-evidence-date" type="date"></div>
            <p class="hint">Слова покупателя, реальные действия, выводы менеджера и гипотезы хранятся раздельно. Не записывайте лишние персональные или финансовые данные.</p>
          </details>
        </details>
        <button class="primary" id="passport-copy-generate" type="button" disabled>Создать основной черновик</button>
        <details class="result batch-generation" style="margin-top:12px;padding:14px 18px">
          <summary style="cursor:pointer;font-weight:700">Массовая генерация — все квартиры паспорта</summary>
          <p class="hint">Используйте этот режим, когда нужно подготовить объявления сразу для всех квартир паспорта. Выбранная стадия строительства применяется ко всей партии — перед запуском убедитесь, что она верна для каждого корпуса.</p>
          <button class="copy" id="passport-copy-generate-batch" type="button" disabled style="width:100%;margin-top:8px">Сгенерировать объявления для всех квартир</button>
        </details>
        <p class="hint" id="passport-copy-status" aria-live="polite">Система подготовит основной черновик и сохранит дополнительные редакционные варианты для внутренней оценки. Сравнивать их или выбирать победителя не нужно.</p>
        <div id="passport-copy-results" class="facts"></div>
      </div>
      <div class="result-actions" style="margin-top:14px">
        <a id="passport-download-original" class="copy" href="#" target="_blank" rel="noopener">Скачать исходный документ</a>
        <button id="passport-refresh-versions" class="copy" type="button">Обновить историю версий</button>
      </div>
      <div id="passport-version-history" class="facts"></div>
    </div>
  </div>
</section>
<details class="photo-panel advanced-tools" id="advanced-tools"><summary>Дополнительные инструменты и общая история объявлений</summary><div class="advanced-tools-content" style="padding-top:16px"><section id="avito-read-diagnostic" class="photo-panel" style="margin:20px 0 0">
  <div class="results-head"><h2>Техническая диагностика Avito</h2><span class="muted">Для настройки интеграции · только чтение</span></div>
  <p class="hint">Выберите конечную категорию недвижимости. Content Studio прочитает её поля и получит один пример JSON-каталога, если он предусмотрен Avito.</p>
  <div id="avito-diagnostic-category" style="margin:12px 0"></div>
  <div class="result-actions"><button class="copy" id="avito-diagnostic-run" type="button" disabled>Получить пример JSON-каталога</button><span class="muted" id="avito-diagnostic-status" aria-live="polite">Нажмите «Загрузить дерево категорий».</span></div>
  <button class="copy" id="avito-diagnostic-load" type="button">Загрузить дерево категорий</button>
  <pre id="avito-diagnostic-output" hidden style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:420px;overflow:auto;padding:12px;background:#f4f5f2;border-radius:8px;font-size:12px"></pre>
</section>
<section id="listing-analytics" style="margin-top:24px">
<section class="photo-panel" id="avito-read-sync-panel" style="margin:0 0 16px">
  <h2>Данные Avito · состояние синхронизации</h2>
  <p>Показываем последние сохранённые попытки чтения и метрики из PostgreSQL. Этот блок не запускает запросы к Avito и не подменяет отсутствующие данные нулями.</p>
  <div class="photo-upload"><button class="copy" id="avito-read-sync-refresh" type="button">Обновить статус</button><span id="avito-read-sync-updated" class="muted" aria-live="polite">Статус ещё не загружен.</span></div>
  <div id="avito-read-sync-output" class="analytics-grid" style="margin-bottom:0" aria-live="polite"></div>
  <p id="avito-read-sync-error" class="analytics-error" role="alert"></p>
</section>
  <details class="analytics-panel">
    <summary>Аналитика объявлений — сравнение сопоставимых объектов</summary>
    <p class="hint">Выберите сегмент, чтобы система сравнила контентные признаки только среди близких по характеристикам объектов. Аналитика не объявляет победителя, если нет достаточного числа сопоставимых объявлений.</p>
    <form id="listing-analytics-form">
      <div class="analytics-filters">
        <div class="field"><label for="analytics-complex">Жилой комплекс</label><input id="analytics-complex" maxlength="160" placeholder="Название ЖК"></div>
        <div class="field"><label for="analytics-property-type">Тип недвижимости</label><select id="analytics-property-type"><option value="">Любой тип</option><option value="apartment">Квартира</option><option value="studio">Студия</option><option value="townhouse">Таунхаус</option><option value="house">Дом</option></select></div>
        <div class="field"><label for="analytics-rooms">Количество комнат</label><select id="analytics-rooms" multiple size="4"><option value="0">Студия</option><option value="1">1 комната</option><option value="2">2 комнаты</option><option value="3">3 комнаты</option><option value="4">4 комнаты</option><option value="5">5 комнат</option></select></div>
        <div class="field"><label>Площадь, м²</label><div class="twocol"><input id="analytics-min-area" type="number" min="0" step="0.1" placeholder="От"><input id="analytics-max-area" type="number" min="0" step="0.1" placeholder="До"></div></div>
        <div class="field"><label>Цена за м², ₽</label><div class="twocol"><input id="analytics-min-sqm" type="number" min="0" step="1000" placeholder="От"><input id="analytics-max-sqm" type="number" min="0" step="1000" placeholder="До"></div></div>
        <div class="field"><label>Полная стоимость, ₽</label><div class="twocol"><input id="analytics-min-total" type="number" min="0" step="100000" placeholder="От"><input id="analytics-max-total" type="number" min="0" step="100000" placeholder="До"></div></div>
      </div>
      <div class="analytics-actions"><button class="primary" id="analytics-apply" type="submit" style="width:auto">Анализировать сегмент</button><button class="copy" id="analytics-reset" type="button">Сбросить</button></div>
    </form>
    <p id="analytics-status" class="hint" aria-live="polite">Задайте фильтры и запустите анализ. Без фильтров будет рассмотрена вся доступная выборка.</p>
    <div id="analytics-output" hidden>
      <div class="analytics-grid">
        <div class="analytics-kpi"><strong id="analytics-loaded">—</strong><span>Наблюдений загружено</span></div>
        <div class="analytics-kpi"><strong id="analytics-filtered">—</strong><span>Объявлений в сегменте</span></div>
        <div class="analytics-kpi"><strong id="analytics-with-conversion">—</strong><span>С измеренной конверсией</span></div>
      </div>
      <div class="analytics-result"><h3 style="margin:0 0 8px">Диагностика объявлений</h3><p class="hint">До 30 объявлений. Сравнение — с медианой группы, совпадающей по типу, ЖК, комнатности, площади и ценовым диапазонам. Это описательная диагностика, не причинный вывод.</p><div id="analytics-listing-diagnostics"></div></div><div class="analytics-result"><h3 style="margin:0 0 8px">Сопоставленные контентные признаки</h3><p class="hint">Разница конверсии внутри сопоставимых групп по типу, ЖК, комнатности, площади, цене за м² и полной стоимости. Это ассоциация, а не доказанный эффект текста.</p><div id="analytics-adjusted-signals"></div></div>
      <div class="analytics-note" id="analytics-evidence-note"></div>
    </div>
    <p id="analytics-error" class="analytics-error" role="alert"></p>
  </details>
</section><section class="photo-panel" id="content-version-history" style="margin:0 0 20px"><h2>Общая история объявлений</h2><p id="history-status">История универсальных и альтернативных черновиков. Для объявления из паспорта ЖК используйте историю версий внутри рабочего пространства паспорта — там сохраняются точная квартира, версия паспорта и стадия строительства.</p><div class="photo-upload"><select id="saved-objects" style="min-width:240px;max-width:100%;padding:11px;border:1px solid #dfe3da;border-radius:9px"><option value="">Выберите сохранённый объект</option></select><button class="copy" id="load-history" type="button">Открыть историю</button></div><div id="compare-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 10px">Сравнение вариантов</h3><div class="photo-upload"><label>Вариант A <select id="compare-a"></select></label><label>Вариант B <select id="compare-b"></select></label><button class="copy" id="compare-now" type="button">Сравнить</button></div><div id="compare-output" class="photo-grid"></div></div><div id="assignment-panel" style="display:none;margin-top:16px;border-top:1px solid #e7e9e3;padding-top:16px"><h3 style="font-size:14px;margin:0 0 6px">Связь версии с объявлением и результатами</h3><p>Фиксируйте версию только после того, как сотрудник подтвердил её фактическое размещение. Эта операция записывает историю в нашей системе, но не меняет объявление на Avito.</p><div class="photo-upload"><label>Объявление Avito <select id="assignment-listing"><option value="">Сначала выберите объект</option></select></label></div><p id="assignment-status" class="muted">Выберите объект и объявление, чтобы посмотреть периоды и метрики.</p><div id="assignment-performance" class="photo-grid"></div></div></section>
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
<div class="field"><label>Количество фотографий</label><input name="photoCount" type="number" min="0" step="1"></div>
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
</div></details>
<section class="photo-panel" id="newbuild-media-panel" style="margin:0 0 20px;display:none">
<h2>Анализ фотографий и материалы объекта</h2>
<p>Загрузите до 8 изображений для оценки. Файлы анализируются в текущем сеансе и не сохраняются как постоянный архив. Для новостройки дополнительно укажите тип материала, его уровень, источник и права. Отметка «права подтверждены» означает подтверждение оператором, а не автоматическую юридическую проверку.</p>
<div class="photo-upload"><input id="photo-files" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple><button class="copy" id="analyze-photos" type="button">Оценить фотографии</button></div>
<div id="newbuild-media-metadata" style="display:none"><div class="twocol" style="margin-top:14px">
<div class="field"><label>Тип материала (для всех выбранных файлов)</label><select id="newbuild-media-kind"><option value="UNIT_PLAN">План конкретной квартиры</option><option value="TYPICAL_PLAN">Типовая планировка</option><option value="MASTER_PLAN">Генплан ЖК</option><option value="REAL_INTERIOR">Реальный интерьер</option><option value="SHOWROOM">Шоурум</option><option value="VISUALIZATION">Визуализация</option><option value="REAL_FACADE">Реальный фасад</option><option value="REAL_LOBBY">Реальное лобби</option><option value="REAL_COURTYARD">Реальный двор</option><option value="REAL_VIEW">Вид из окна</option><option value="CONSTRUCTION_PROGRESS">Ход строительства</option><option value="LOCATION">Локация</option><option value="INFOGRAPHIC">Инфографика</option><option value="VIDEO">Видео-превью</option><option value="OTHER">Другое</option></select></div>
<div class="field"><label>К чему относится материал</label><select id="newbuild-media-scope"><option value="LOT">Конкретная квартира</option><option value="COMPLEX">Весь ЖК</option><option value="LOCATION">Локация</option><option value="OTHER">Другое / не определено</option></select></div>
</div>
<div class="twocol">
<div class="field"><label>Источник</label><select id="newbuild-media-source"><option value="OPERATOR_UPLOAD">Загружено оператором</option><option value="DEVELOPER">Застройщик</option><option value="AGENCY">Агентство</option><option value="UNKNOWN">Неизвестен</option></select></div>
<div class="field"><label>Права на использование</label><select id="newbuild-media-rights"><option value="PENDING">Ожидают подтверждения</option><option value="CONFIRMED">Подтверждены</option><option value="DENIED">Использование запрещено</option><option value="UNKNOWN">Неизвестно</option></select></div>
</div>
<div class="twocol">
<div class="field"><label>ID лота (для материала квартиры)</label><input id="newbuild-media-lot-id" placeholder="lot-1"></div>
<div class="field"><label>Подпись визуализации (если применимо)</label><input id="newbuild-media-label" placeholder="Визуализация проекта"></div><div class="field"><label>Ссылка / реквизит источника (если есть)</label><input id="newbuild-media-source-reference" placeholder="Документ застройщика или ссылка"></div><div class="field"><label>Дата съёмки / обновления (если известна)</label><input id="newbuild-media-captured-at" type="date"></div>
</div>
<div class="field"><label><input id="newbuild-is-visualization" type="checkbox" style="width:auto;margin-right:8px">Загруженные материалы являются визуализацией</label></div>
<p class="hint">Для разных типов материалов загрузите отдельные партии файлов, меняя метаданные между партиями.</p></div>
<div class="notice" id="photo-notice"></div><div id="photo-results" class="photo-grid"></div>
</section>
<details class="photo-panel manual-fallback"><summary>Ручная форма — вторичка, аренда и нестандартные случаи</summary><div class="manual-fallback-content" style="padding-top:16px">
<h1>Ручная форма — альтернативный сценарий</h1><p class="sub">Для новостроек рекомендуем основной процесс через паспорт объекта выше. Эта форма остаётся для вторичного рынка, аренды и случаев, когда паспортный сценарий пока неприменим.</p>
<section class="panel" id="synthetic-demo-panel" style="margin:18px 0">
  <div class="results-head"><h2>Демонстрация без API и реальных данных</h2><span class="status">Локальный сценарий</span></div>
  <p class="hint">Запускает существующий конвейер генерации и редакторской проверки на вымышленной квартире. Не обращается к OpenAI, не сохраняет черновики и не публикует объявления.</p>
  <button class="copy" id="run-synthetic-demo" type="button">Запустить синтетическую демонстрацию</button>
  <p class="hint" id="synthetic-demo-status" aria-live="polite">Данные: ЖК «Метрополь», квартира 248 — полностью вымышленный fixture.</p>
  <div id="synthetic-demo-results" class="cards"></div>
</section>
<div class="layout"><section class="panel"><h2>Карточка объекта</h2>
<form id="property-form"><input type="hidden" name="propertyId" value=""><div class="field"><label>Тип объекта по рынку</label><select name="marketType" id="market-type"><option value="RESALE" selected>Вторичная недвижимость</option><option value="RENTAL">Аренда</option><option value="NEW_BUILD">Новостройка</option></select></div>
<div class="twocol"><div class="field"><label>Город (для точного сравнения)</label><input name="city" maxlength="120" placeholder="Казань"></div><div class="field"><label>Район (если известен)</label><input name="district" maxlength="120" placeholder="Центр"></div></div><div class="twocol"><div class="field"><label>Комнат</label><input name="rooms" type="number" min="0" max="20" placeholder="2"></div><div class="field"><label>Площадь, м²</label><input name="area" type="number" min="1" step=".1" placeholder="61.4"></div></div>
<div class="field"><label>Жилой комплекс</label><input name="complex" placeholder="Название ЖК"></div>
<div class="field"><label>Адрес / район</label><input name="address" placeholder="Улица, район, город"></div>
<div class="twocol"><div class="field"><label>Этаж</label><input name="floor" type="number" min="1" placeholder="7"></div><div class="field"><label>Этажей в доме</label><input name="floorsTotal" type="number" min="1" placeholder="17"></div></div>
<div class="twocol"><div class="field"><label>Цена, ₽</label><input name="price" type="number" min="1" placeholder="12500000"></div><div class="field"><label>Кухня, м²</label><input name="kitchenArea" type="number" min="1" step=".1" placeholder="12"></div></div>
<div class="field"><label>Особенности и преимущества</label><textarea name="features" placeholder="Например: кухня-гостиная, панорамное остекление, гардеробная. Каждая характеристика с новой строки."></textarea></div>
<div class="field"><label>Транспорт и инфраструктура</label><textarea name="transport" placeholder="Только подтверждённые факты: метро 10 минут пешком, школа рядом..."></textarea></div>
<div class="field"><label>Поисковая фраза покупателя (если известна)</label><input name="searchIntent" maxlength="200" placeholder="Например: 2-комнатная квартира 55 м² в ЖК ..."></div>
<div class="field"><label>Целевая аудитория</label><input name="audience" maxlength="160" value="Покупатели квартир, которым важны планировка и практичность" placeholder="Можно указать собственный сегмент или контекст"></div>
<details class="field" style="border:1px solid #e7e9e3;border-radius:10px;padding:12px"><summary style="cursor:pointer;font-size:13px;font-weight:700">Профиль покупателя — Buyer Brief (необязательно)</summary>
<p class="hint">Укажите реальный запрос покупателя. Эти приоритеты важнее общих предположений о сегменте.</p>
<div class="field"><label>Контекст / аудитория</label><input name="buyerAudienceContext" maxlength="240" placeholder="Например: покупатель работает из дома"></div>
<div class="field"><label>Главная задача покупателя</label><input name="buyerPrimaryGoal" maxlength="240" placeholder="Например: найти квартиру с отдельным рабочим местом"></div>
<div class="field"><label>Обязательные требования — по одному на строку</label><textarea name="buyerHardRequirements" maxlength="2400" placeholder="Что обязательно должно быть"></textarea></div>
<div class="field"><label>Предпочтения — по одному на строку</label><textarea name="buyerPreferences" maxlength="2400" placeholder="Что желательно, но не обязательно"></textarea></div>
<div class="field"><label>Опасения и возражения — по одному на строку</label><textarea name="buyerConcerns" maxlength="2400" placeholder="Что нужно проверить или прояснить"></textarea></div>
</details>
<details class="field" id="newbuild-fields" style="display:none;border:1px solid #e7e9e3;border-radius:10px;padding:12px">
<summary style="cursor:pointer;font-size:13px;font-weight:700">Паспорт новостройки и ЖК</summary>
<p class="hint">Эти поля применяются только при явно выбранном типе «Новостройка». Факты квартиры и всего ЖК учитываются отдельно. Для серии укажите JSON всех лотов и ID того лота, по которому сейчас создаётся отдельный текст.</p>
<div class="field"><label>Область объявления</label><select name="listingScope"><option value="LOT">Одна квартира</option><option value="COMPLEX_CARD">Карточка всего ЖК</option><option value="MULTI_LOT_SERIES">Серия квартир</option></select></div>
<div class="field"><label>Стадия строительства</label><select name="constructionStage"><option value="UNKNOWN">Не подтверждена</option><option value="PLANNED">Планируется</option><option value="UNDER_CONSTRUCTION">Строится</option><option value="COMMISSIONED">Сдан</option></select></div>
<div class="field"><label>ID квартиры / лота</label><input name="newBuildLotId" value="lot-1" maxlength="80"></div>
<div class="field"><label>Подтверждённые характеристики всего ЖК — по одной на строку</label><textarea name="complexFacts" maxlength="4000" placeholder="Например: закрытый двор предусмотрен проектом; подземная парковка предусмотрена проектом."></textarea></div>
<div class="field"><label>ID лота, для которого сейчас создаём текст</label><input name="newBuildSelectedLotId" value="lot-1" maxlength="80"></div>
<div class="field"><label>Список лотов для серии (JSON; только для MULTI_LOT_SERIES)</label><textarea name="seriesLotsJson" rows="5" placeholder='[{"id":"lot-1","facts":[{"key":"rooms","value":2,"verified":true},{"key":"areaM2","value":54.2,"verified":true}]},{"id":"lot-2","facts":[{"key":"rooms","value":3,"verified":true},{"key":"areaM2","value":68.1,"verified":true}]}]'></textarea></div>
<div class="field"><label>Ранее созданные объявления серии для сравнения (JSON, необязательно)</label><textarea name="seriesTextDraftsJson" rows="5" placeholder='[{"lotId":"lot-1","title":"Заголовок","description":"Полный текст объявления"},{"lotId":"lot-2","title":"Заголовок","description":"Полный текст объявления"}]'></textarea><p class="hint">Тексты, созданные в этой открытой сессии, сравниваются автоматически. Для сравнения с объявлениями из прошлых сессий вставьте их сюда. Проверяются буквальные совпадения фрагментов, не смысловая уникальность.</p></div>
</details>
<div class="field"><label>Подтверждённый лимит заголовка (необязательно)</label><select name="maxTitleLength"><option value="">Не задан — без ограничения</option><option value="40">40 символов</option><option value="45">45 символов</option><option value="50">50 символов</option><option value="60">60 символов</option></select><p class="hint">Указывайте лимит только если он подтверждён для конкретной площадки и категории. Иначе произвольное ограничение не применяется.</p></div>
<button class="primary" id="generate" type="submit">Создать 3 варианта объявления</button>
<p class="hint">Используются только введённые сведения. Неизвестные характеристики не додумываются. Результаты требуют проверки сотрудником перед публикацией.</p>
</form></section>
<section><div class="results-head"><h2>Варианты объявления</h2><span class="muted" id="meta">Пока нет результатов</span></div>
<div class="notice" id="notice"></div><div class="empty" id="empty"><strong>Здесь появятся три варианта</strong>Заполните карточку объекта и нажмите «Создать».</div><div class="cards" id="cards"></div><div id="newbuild-review" class="photo-grid"></div></section></div>
<section id="critic-feedback-patterns" class="photo-panel" style="margin:24px 0 0">
  <div class="results-head"><h2>Повторяющиеся замечания Copy Critic</h2><button class="copy" id="load-critic-feedback-patterns" type="button">Сформировать сводку</button></div>
  <p class="photo-feedback">Показываются только сигналы, повторившиеся минимум трижды на двух разных версиях. Это материал для ручного разбора, не оценка конверсии и не команда автоматически менять skills.</p>
  <div id="critic-feedback-patterns-output"><p class="muted">Сводка появится после накопления повторяющейся обратной связи.</p></div>
</section>
</div></details>
</main>
<script>
const form=document.getElementById("property-form"),button=document.getElementById("generate"),cards=document.getElementById("cards"),empty=document.getElementById("empty"),notice=document.getElementById("notice"),meta=document.getElementById("meta");
const agentProfileFields={fullName:document.getElementById("agent-profile-name"),role:document.getElementById("agent-profile-role"),companyName:document.getElementById("agent-profile-company"),responsibility:document.getElementById("agent-profile-responsibility")};
const agentProfileStatus=document.getElementById("agent-profile-status"),agentProfileSave=document.getElementById("agent-profile-save");
async function loadAgentProfile(){try{const r=await fetch("/api/agent-profile",{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить профиль");const p=d.profile;if(p){agentProfileFields.fullName.value=p.fullName||"";agentProfileFields.role.value=p.role||"";agentProfileFields.companyName.value=p.companyName||"";agentProfileFields.responsibility.value=p.responsibility||"";agentProfileStatus.textContent="Профиль сохранён · обновлён "+new Date(p.updatedAt).toLocaleString("ru-RU");}else{agentProfileStatus.textContent="Профиль не заполнен. Черновики можно создавать, но они не будут готовы к публикации.";}}catch(e){agentProfileStatus.textContent=e.message||"Профиль недоступен";}}
agentProfileSave.addEventListener("click",async()=>{agentProfileSave.disabled=true;agentProfileStatus.textContent="Сохраняем…";try{const r=await fetch("/api/agent-profile",{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({fullName:agentProfileFields.fullName.value,role:agentProfileFields.role.value,companyName:agentProfileFields.companyName.value,responsibility:agentProfileFields.responsibility.value})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить профиль");agentProfileStatus.textContent="Профиль сохранён · "+new Date(d.profile.updatedAt).toLocaleString("ru-RU");}catch(e){agentProfileStatus.textContent=e.message||"Ошибка сохранения";}finally{agentProfileSave.disabled=false;}});
void loadAgentProfile();
let seriesDraftHistoryKey="",seriesDraftHistory=[];
const photoFiles=document.getElementById("photo-files"),photoButton=document.getElementById("analyze-photos"),photoResults=document.getElementById("photo-results"),photoNotice=document.getElementById("photo-notice");
const marketTypeSelect=document.getElementById("market-type"),newBuildFields=document.getElementById("newbuild-fields"),newBuildMediaPanel=document.getElementById("newbuild-media-panel"),newBuildReview=document.getElementById("newbuild-review");
let latestNewBuildMedia=[],latestNewBuildAssessments=[];
function toggleNewBuildFields(){const active=marketTypeSelect.value==="NEW_BUILD";newBuildFields.style.display=active?"block":"none";newBuildMediaPanel.style.display="block";document.getElementById("newbuild-media-metadata").style.display=active?"block":"none";}
marketTypeSelect.addEventListener("change",()=>{latestNewBuildMedia=[];latestNewBuildAssessments=[];photoResults.innerHTML="";toggleNewBuildFields();});toggleNewBuildFields();
const savedObjects=document.getElementById("saved-objects"),loadHistory=document.getElementById("load-history"),historyStatus=document.getElementById("history-status");
const comparePanel=document.getElementById("compare-panel"),compareA=document.getElementById("compare-a"),compareB=document.getElementById("compare-b"),compareNow=document.getElementById("compare-now"),compareOutput=document.getElementById("compare-output");
const assignmentPanel=document.getElementById("assignment-panel"),assignmentListing=document.getElementById("assignment-listing"),assignmentStatus=document.getElementById("assignment-status"),assignmentPerformance=document.getElementById("assignment-performance");
const financialCenterRefresh=document.getElementById("refresh-financial-center"),financialCenterStatus=document.getElementById("financial-center-status"),financialCenterMetrics=document.getElementById("financial-center-metrics"),financialCenterDetails=document.getElementById("financial-center-details"),financialCenterMarginal=document.getElementById("financial-center-marginal"),financialCenterTrends=document.getElementById("financial-center-trends"),financialCenterUpdated=document.getElementById("financial-center-updated");
let activeHistory=[];
const labels={FACT_FIRST:"ФАКТЫ НА ПЕРВОМ МЕСТЕ",LIFESTYLE:"ОБРАЗ ЖИЗНИ",INVESTMENT:"ИНВЕСТИЦИОННЫЙ УГОЛ"};
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

const syntheticDemoButton=document.getElementById("run-synthetic-demo");
const syntheticDemoStatus=document.getElementById("synthetic-demo-status");
const syntheticDemoResults=document.getElementById("synthetic-demo-results");
syntheticDemoResults.addEventListener("click",async(event)=>{
  if(!(event.target instanceof Element))return;
  const reviewButton=event.target.closest("button[data-review-angle]");
  if(!reviewButton)return;
  const card=reviewButton.closest("article[data-scenario-id]");
  const scenarioId=card?.getAttribute("data-scenario-id");
  const angle=reviewButton.getAttribute("data-review-angle");
  const descriptionField=card?.querySelector('textarea[data-demo-description="'+angle+'"]');
  const titleField=card?.querySelector("h3[data-demo-title]");
  const status=card?.querySelector("[data-demo-review-status]");
  if(!scenarioId||!angle||!descriptionField||!titleField||!status)return;
  reviewButton.disabled=true;status.textContent="Повторно проверяем отредактированный текст…";
  try{
    const response=await fetch("/api/synthetic-demo/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scenarioId,angle,title:titleField.textContent||"",description:descriptionField.value})});
    const result=await response.json();if(!response.ok)throw new Error(result.error||"Повторная проверка не выполнена");
    const issues=result.critique?.issues||[];
    const blockers=result.newBuildAcceptance?.hardBlockers||[];
    status.textContent="Повторная проверка: "+result.complianceStatus+" · замечания: "+(issues.length?issues.map(x=>x.route+"/"+x.severity+"/"+x.reason).join(" | "):"нет")+(blockers.length?" · блокеры публикации: "+blockers.join(", "):"")+" · не сохранено.";
  }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка проверки";}
  finally{reviewButton.disabled=false;}
});
syntheticDemoButton.addEventListener("click",async()=>{
  syntheticDemoButton.disabled=true;
  syntheticDemoStatus.textContent="Прогоняем три синтетических сценария через существующие проверки…";
  syntheticDemoResults.innerHTML="";
  try{
    const response=await fetch("/api/synthetic-demo",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
    const result=await response.json();
    if(!response.ok)throw new Error(result.error||"Демонстрация не выполнена");
    const cases=result.scenarios||[result];
    syntheticDemoStatus.textContent="Проверено сценариев: "+cases.length+" · показаны только углы, поддержанные фактами и задачей покупателя. Неподходящие углы не создаются. Все данные вымышлены; черновики не сохраняются, публикации нет.";
    syntheticDemoResults.innerHTML=cases.map(scenario=>{
      const renderVariant=v=>{
        const blockers=v.newBuildAcceptance?.hardBlockers||[];
        const issues=v.critique?.issues||[];
        return '<article class="result" data-scenario-id="'+esc(scenario.id)+'"><div class="results-head"><h3>'+esc(labels[v.angle]||v.angle)+'</h3><span class="status">'+esc(v.complianceStatus)+'</span></div><h3 data-demo-title="true">'+esc(v.title)+'</h3><textarea data-demo-description="'+esc(v.angle)+'" rows="6" style="width:100%">'+esc(v.description)+'</textarea><button class="copy" type="button" data-review-angle="'+esc(v.angle)+'">Повторно проверить после правки</button><p class="hint" data-demo-review-status>Текст можно отредактировать прямо здесь. Изменения не сохраняются.</p><p class="hint">Аргумент: '+esc(v.strategyMap?.primaryArgument||"не задан")+'</p><p class="hint">Факты: '+esc((v.usedFacts||[]).map(x=>x.claim).join(" · "))+'</p><p class="hint">Замечания критика: '+esc(issues.length?issues.map(x=>x.route+" / "+x.severity+" / "+x.reason).join(" | "):"нет")+'</p><p class="hint">Acceptance: '+esc(v.newBuildAcceptance?.status||"не применялся")+(blockers.length?" · блокеры: "+esc(blockers.join(", ")):"")+'</p></article>';
      };
      const primaryVariant=(scenario.variants||[]).slice(0,1).map(renderVariant).join("");
      const additionalVariants=(scenario.variants||[]).slice(1).map(renderVariant).join("");
      const withheldAngles=(scenario.withheldAngles||[]).map(item=>(labels[item.angle]||item.angle)+": "+item.reason).join(" · ");
      return '<section><h2 style="font-size:18px;margin:22px 0 6px">'+esc(scenario.name)+'</h2><p class="hint">Buyer Brief: '+esc(scenario.fixture.buyerBrief.primaryGoal)+'</p>'+(withheldAngles?'<p class="hint"><strong>Не создавались — нет достаточной доказательной основы:</strong> '+esc(withheldAngles)+'</p>':"")+'<p class="hint">Синтетический лид-магнит для проверки CTA: '+esc(scenario.fixture.leadMagnet.title)+' — '+esc(scenario.fixture.leadMagnet.deliverableSummary)+'; SLA в тестовом сценарии: '+esc(scenario.fixture.leadMagnet.deliverySla)+'. Не является подтверждением реальной готовности материала.</p><p class="hint" style="white-space:pre-line"><strong>Первый ответ менеджера (синтетический, до квалификации):</strong> '+esc(scenario.fixture.firstReply.message)+'</p><p class="hint"><strong>Вопрос после передачи материала:</strong> '+esc(scenario.fixture.firstReply.qualificationQuestionAfterDelivery)+'</p><section><h3>Черновик для проверки</h3><p class="hint">Проверьте основной черновик. Дополнительные варианты не нужно сравнивать, чтобы продолжить работу.</p><div class="cards">'+primaryVariant+'</div></section>'+(additionalVariants?'<details class="result" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Дополнительные редакционные варианты — необязательно ('+(scenario.variants.length-1)+')</summary><div class="cards">'+additionalVariants+'</div></details>':"")+'</section>';
    }).join("");
  }catch(error){syntheticDemoStatus.textContent=error instanceof Error?error.message:"Ошибка демонстрации";}
  finally{syntheticDemoButton.disabled=false;}
});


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
async function refreshObjects(){const selected=savedObjects.value;try{const r=await fetch("/api/objects");const d=await r.json();savedObjects.innerHTML='<option value="">Выберите сохранённый объект</option>'+(d.objects||[]).map(o=>'<option value="'+esc(o.id)+'">'+esc(o.label)+' · '+o.versionsCount+' верс.</option>').join("");savedObjects.value=selected;historyStatus.textContent=d.enabled?"История сохраняется автоматически. Выберите объект, чтобы открыть все версии.":"История отключена: настройте DATABASE_URL и примените миграции.";}catch{historyStatus.textContent="Не удалось загрузить историю объектов.";}}
function renderCriticIssues(critique,saved){
 return (critique?.issues||[]).map(x=>{
  const controls=saved?'<div class="result-actions"><button class="copy" type="button" data-critic-feedback data-decision="ACCEPTED" data-issue-code="'+esc(x.code)+'" data-route="'+esc(x.route||"EXPRESSION")+'" data-severity="'+esc(x.severity)+'" data-excerpt="'+esc(x.excerpt||"")+'" data-reason="'+esc(x.reason||x.message)+'" data-suggested-action="'+esc(x.suggestedAction||"")+'">Согласен с замечанием</button><button class="copy" type="button" data-critic-feedback data-decision="REJECTED" data-issue-code="'+esc(x.code)+'" data-route="'+esc(x.route||"EXPRESSION")+'" data-severity="'+esc(x.severity)+'" data-excerpt="'+esc(x.excerpt||"")+'" data-reason="'+esc(x.reason||x.message)+'" data-suggested-action="'+esc(x.suggestedAction||"")+'">Не согласен</button></div>':'<small>Сохраните вариант в истории, чтобы фиксировать редакторскую обратную связь.</small>';
  return '<li><strong>'+esc(x.severity)+' · '+esc(x.route||"")+'</strong>'+(x.excerpt?'<blockquote>'+esc(x.excerpt)+'</blockquote>':'')+'<p>'+esc(x.reason||x.message)+'</p><p><strong>Исправить:</strong> '+esc(x.suggestedAction||"")+'</p>'+controls+'</li>';
 }).join("");
}
async function wireCriticFeedback(root){
 root.querySelectorAll("[data-critic-feedback]").forEach(btn=>btn.addEventListener("click",async()=>{
  const card=btn.closest(".result");const versionId=card?.dataset.versionId;if(!versionId)return;
  const decision=btn.dataset.decision;
  const rationale=window.prompt(decision==="ACCEPTED"?"Почему вы принимаете это замечание?":"Почему это замечание не подходит?","");
  if(rationale===null||rationale.trim().length<8){notice.textContent="Добавьте пояснение минимум из 8 символов.";notice.style.display="block";return;}
  const reviewerLabel=window.prompt("Подпись проверяющего (не является проверкой личности):","Оператор");
  if(reviewerLabel===null||reviewerLabel.trim().length<2){notice.textContent="Укажите подпись проверяющего.";notice.style.display="block";return;}
  const item=btn.closest("li");const related=item?.querySelectorAll("[data-critic-feedback]")||[];related.forEach(control=>{control.disabled=true;});
  try{
   const response=await fetch("/api/versions/"+encodeURIComponent(versionId)+"/critic-feedback",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
    issueCode:btn.dataset.issueCode,route:btn.dataset.route,severity:btn.dataset.severity,excerpt:btn.dataset.excerpt||undefined,
    reason:btn.dataset.reason,suggestedAction:btn.dataset.suggestedAction,decision,rationale:rationale.trim(),reviewerLabel:reviewerLabel.trim()
   })});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить обратную связь.");
   const note=document.createElement("small");note.textContent="Решение зафиксировано в журнале редакторской обратной связи.";item?.append(note);
  }catch(error){related.forEach(control=>{control.disabled=false;});notice.textContent=error.message||"Не удалось сохранить обратную связь.";notice.style.display="block";}
 }));
}
function renderCriticFeedbackPatterns(data){
 const output=document.getElementById("critic-feedback-patterns-output");
 const patterns=data.patterns||[];
 if(!patterns.length){output.innerHTML='<p class="muted">Пока нет повторяющихся замечаний с достаточным количеством решений. Нужны минимум три записи по двум разным версиям.</p>';return;}
 const labels={ACCEPTED_PATTERN_CANDIDATE:"чаще принимают",REJECTED_PATTERN_CANDIDATE:"чаще отклоняют",MIXED_REVIEW_REQUIRED:"смешанные решения — нужна ручная проверка"};
 output.innerHTML=patterns.map(item=>'<article class="photo-card"><strong>'+esc(item.issueCode)+' · '+esc(item.route)+'</strong><p class="photo-feedback">'+esc(labels[item.patternStatus]||item.patternStatus)+' · решений: '+item.totalCount+' · версий: '+item.distinctContentVersions+'</p><p class="photo-feedback">Согласны: '+item.acceptedCount+' · не согласны: '+item.rejectedCount+'</p><p><strong>Последнее предложение исправления:</strong> '+esc(item.suggestedAction)+'</p><strong>Пояснения проверяющих</strong><ul>'+(item.sampleRationales||[]).map(reason=>'<li>'+esc(reason)+'</li>').join("")+'</ul><p class="photo-feedback">Кандидат на редакторский разбор. Никакие правила не изменены автоматически.</p></article>').join("");
}
document.getElementById("load-critic-feedback-patterns").addEventListener("click",async()=>{
 const button=document.getElementById("load-critic-feedback-patterns"),output=document.getElementById("critic-feedback-patterns-output");
 button.disabled=true;button.textContent="Загружаем…";
 try{const response=await fetch("/api/critic-feedback/patterns");const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить сводку");renderCriticFeedbackPatterns(data);}
 catch(error){output.textContent=error.message||"Не удалось загрузить сводку";}
 finally{button.disabled=false;button.textContent="Обновить сводку";}
});
function wireCardActions(){
 cards.querySelectorAll("[data-copy]").forEach(btn=>btn.addEventListener("click",async()=>{
  const card=btn.closest(".result");
  if(!card)return;
  const title=card.querySelector("input")?.value||"";
  const description=card.querySelector("textarea")?.value||"";
  navigator.clipboard.writeText(title+"\\n\\n"+description)
   .then(()=>btn.textContent="Скопировано").catch(()=>btn.textContent="Не удалось скопировать");
 }));
 cards.querySelectorAll("[data-save]").forEach(btn=>btn.addEventListener("click",async()=>{
  const card=btn.closest(".result"),propertyId=card?.dataset.propertyId,versionId=card?.dataset.versionId;
  if(!card||!propertyId||!versionId){
   historyStatus.textContent="Не удалось определить исходный объект и версию. Обновите карточку из истории и повторите сохранение.";
   return;
  }
  btn.disabled=true;
  try{
   const response=await fetch("/api/versions/"+encodeURIComponent(versionId),{
    method:"PUT",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({title:card.querySelector("input").value,description:card.querySelector("textarea").value})
   });
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"Не удалось сохранить");
   if(!data.versionId||data.versionId===versionId)throw new Error("Сервер не вернул ID новой версии. Исходная версия сохранена без изменений.");
   await refreshObjects();
   savedObjects.value=propertyId;
   const historyResponse=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/versions");
   const historyData=await historyResponse.json();
   if(!historyResponse.ok)throw new Error(historyData.error||"Правки сохранены, но не удалось обновить историю");
   renderVersions(historyData.versions||[]);
   historyStatus.textContent="Правки сохранены отдельной версией. Исходная версия осталась в истории. Новая версия: "+data.versionId+".";
  }catch(error){
   historyStatus.textContent=error instanceof Error?error.message:"Не удалось сохранить правки";
  }finally{btn.disabled=false;}
 }));
}
async function openPassportForHistory(passportId){
 passportGenerationRequestSequence++;
 const response=await fetch("/api/property-passport/"+encodeURIComponent(passportId),{cache:"no-store"});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось открыть паспорт");
 passportWorkspaceState={passportId:data.version.passportId,passport:data.passport,version:data.version.version,status:data.version.status};document.getElementById("passport-copy-stage").value="";document.getElementById("passport-copy-results").innerHTML="";document.getElementById("passport-copy-status").textContent="";passportRenderDeveloperPageMappings([]);document.getElementById("passport-developer-collection-panel").hidden=!(data.passport.sources||[]).some(source=>source.kind==="DEVELOPER_WEBSITE"&&source.authority==="OFFICIAL_DEVELOPER"&&source.accessStatus==="ALLOWED"&&source.url);
 const editable=(data.passport.artifacts||[]).find(a=>a.mediaType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"||a.mediaType==="application/rtf"||a.mediaType==="text/rtf");
 passportArtifactId=editable?.id||"";
 passportUploadFields.hidden=false;passportReviewFields.hidden=false;
 passportRenderReviewCards(data.passport.facts||[]);
 passportRenderApplicability();
 passportRenderSubjectOptions();
 passportRenderManualFactOptions();
 passportRenderCopyLotOptions(true);
 if(passportArtifactId)document.getElementById("passport-download-original").href="/api/property-passport/"+encodeURIComponent(passportId)+"/artifacts/"+encodeURIComponent(passportArtifactId);
 else document.getElementById("passport-download-original").removeAttribute("href");
 passportStatus.textContent="Открыт паспорт "+passportId+" · версия "+data.version.version+".";
 await passportRefreshVersions();await passportRefreshFactRegistry();
 await passportRestoreLastBatch(passportId,data.version.version);
 return data.version.version;
}
function passportExportStatusText(version){
 return "Версия "+version.id+" сохранена. Заголовок, описание и характеристики доступны для копирования в Avito. Публикация на Avito выполняется вручную; решение о ней остаётся за владельцем.";
}
function passportUpdateExportStatus(versions){
 const cards=document.querySelectorAll("#passport-copy-results article[data-version-id]");
 cards.forEach(card=>{
  const version=versions.find(item=>item.id===card.getAttribute("data-version-id"));
  const status=card.querySelector("[data-version-export-status]");
  if(status)status.textContent=version?passportExportStatusText(version):"Сохранённая версия доступна для копирования в Avito.";
  card.querySelectorAll("button[data-copy-passport]").forEach(button=>{button.disabled=false;});
 });
}
function passportInvalidateExportCardsForPassport(passportId,latestVersion){
 const cards=document.querySelectorAll('#passport-copy-results article[data-passport-id]');
 cards.forEach(card=>{
  if(card.getAttribute("data-passport-id")!==passportId)return;
  const sourceVersion=Number(card.getAttribute("data-passport-version"));
  if(!Number.isInteger(sourceVersion)||sourceVersion!==Number(latestVersion)){
   const status=card.querySelector("[data-version-export-status]")||card.querySelector("[data-passport-edit-status]");
   if(status&&!status.textContent.includes("паспорт обновлён"))status.textContent+=" · Паспорт обновлён после генерации; исходная версия сохранена в истории. Экспорт остаётся доступен.";
  }
 });
}
function renderVersions(versions){
 activeHistory=versions;
 passportUpdateExportStatus(versions);
 cards.innerHTML=versions.map(v=>{
  const generator=v.generator||{};
  const exportStatusText=passportExportStatusText(v);
  const review=generator.automatedReview&&typeof generator.automatedReview==="object"?generator.automatedReview:undefined;
  const reviewIssues=Array.isArray(review?.issues)?review.issues:[];
  const acceptance=generator.newBuildAcceptance&&typeof generator.newBuildAcceptance==="object"?generator.newBuildAcceptance:undefined;
  const acceptanceFindings=[...(acceptance?.hardBlockers||[]).map(code=>"Блокер публикации: "+code),...(acceptance?.managerQuestions||[]).map(question=>"Требуется подтверждение: "+question)];
  const reviewHtml=review
   ?'<div class="facts">Автопроверка: '+esc(review.verdict||"—")+' · '+esc(review.reviewedAt||"")+' · замечаний: '+reviewIssues.length+' · New Build Acceptance: '+esc(acceptance?.status||"не определён")+(acceptance?' · '+esc(acceptance.score)+'/'+esc(acceptance.maximumScore):"")+'</div>'+
    (reviewIssues.length||acceptanceFindings.length?'<details><summary>Замечания и блокеры публикации ('+(reviewIssues.length+acceptanceFindings.length)+')</summary><ul>'+reviewIssues.map(issue=>'<li><strong>'+esc(issue.severity||"REVIEW")+'</strong> · '+esc(issue.message||"Замечание")+(issue.suggestedAction?'<br>Рекомендация: '+esc(issue.suggestedAction):"")+'</li>').join("")+acceptanceFindings.map(finding=>'<li>'+esc(finding)+'</li>').join("")+'</ul></details>':'<p class="hint">Редакторских замечаний и блокеров не найдено.</p>')
   :"";
  const passportButton=generator.passportId&&generator.passportVersion&&generator.selectedLotId
   ?'<button class="copy" type="button" data-open-passport-editor>Открыть в редакторе паспорта</button>':"";
  const passportBound=!!(generator.passportId&&generator.passportVersion);
  return '<article class="result" data-version-id="'+esc(v.id)+'" data-property-id="'+esc(v.propertyId)+'" data-passport-bound="'+(passportBound?"true":"false")+'"><div class="result-top"><strong>Сохранённая версия</strong><span class="muted">'+(v.selected?"Основная · ":"")+esc(v.angle||"Вариант")+'</span></div>'+
   '<p class="hint" data-version-publication-status>'+esc(exportStatusText)+'</p>'+
   (v.passportSourceCurrent===false?'<p class="hint">Паспорт обновлён после генерации. Эта сохранённая версия остаётся доступна для редактирования и экспорта.</p>':"")+reviewHtml+
   '<input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea>'+
   '<div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button><button class="copy" type="button" data-select>Выбрать основной</button><button class="copy" type="button" data-assign>Зафиксировать применение</button>'+passportButton+'</div>'+
   '<div class="facts">Сохранено: '+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+'</div></article>';
 }).join("");
 comparePanel.style.display=versions.length>1?"block":"none";
 const opts=versions.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.angle||"Вариант")+" · "+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+(v.selected?" · выбран":"")+'</option>').join("");
 compareA.innerHTML=opts;compareB.innerHTML=opts;if(versions.length>1)compareB.selectedIndex=1;
 wireCardActions();wireAssignmentButtons();
 cards.querySelectorAll("[data-select]").forEach(btn=>btn.addEventListener("click",async()=>{
  const id=btn.closest(".result").dataset.versionId;btn.disabled=true;
  try{
   const r=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions/"+encodeURIComponent(id)+"/select",{method:"POST"});
   const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось выбрать вариант");
   historyStatus.textContent="Основной вариант выбран.";
   const refreshed=await fetch("/api/objects/"+encodeURIComponent(savedObjects.value)+"/versions"),data=await refreshed.json();
   renderVersions(data.versions||[]);
  }catch(e){notice.textContent=e.message;notice.style.display="block";}finally{btn.disabled=false;}
 }));
}
cards.addEventListener("click",async(event)=>{
 const target=event.target instanceof Element?event.target:null;if(!target)return;
 const openButton=target.closest("button[data-open-passport-editor]");
 if(openButton){
  const card=openButton.closest(".result"),version=activeHistory.find(item=>item.id===card?.dataset.versionId),meta=version?.generator;
  if(!version||!meta?.passportId||!meta.passportVersion||!meta.selectedLotId)return;
  openButton.disabled=true;historyStatus.textContent="Открываем связанный паспорт и редактор…";
  try{
   const currentVersion=await openPassportForHistory(meta.passportId);
   const sourcePassportVersion=Number(meta.passportVersion);
   if(!Number.isSafeInteger(sourcePassportVersion)||sourcePassportVersion<1)throw new Error("У исходной версии не сохранена информация о версии паспорта.");
   const passportWasUpdated=currentVersion!==sourcePassportVersion;
   const lotSelect=document.getElementById("passport-copy-lot");
   if(![...lotSelect.options].some(option=>option.value===meta.selectedLotId)){
    const historicalLotOption=document.createElement("option");
    historicalLotOption.value=meta.selectedLotId;
    historicalLotOption.textContent="Исходная квартира из сохранённой версии";
    lotSelect.appendChild(historicalLotOption);
   }
   lotSelect.value=meta.selectedLotId;
   document.getElementById("passport-copy-stage").value=meta.constructionStage||"UNKNOWN";
   const results=document.getElementById("passport-copy-results");
   results.innerHTML='<article class="result"  data-export-saved-title="'+esc(version.title)+'" data-export-saved-description="'+esc(version.description)+'" data-version-id="'+esc(version.id)+'" data-angle="'+esc(meta.angle||version.angle||"FACT_FIRST")+'" data-passport-id="'+esc(meta.passportId)+'" data-passport-version="'+esc(currentVersion)+'" data-source-passport-version="'+esc(sourcePassportVersion)+'" data-selected-lot-id="'+esc(meta.selectedLotId)+'" data-construction-stage="'+esc(meta.constructionStage||"UNKNOWN")+'"><div class="result-top"><strong>Открытая сохранённая версия</strong></div><div class="field"><label>Заголовок</label><input data-passport-edit-title maxlength="200" value="'+esc(version.title)+'"></div><div class="field"><label>Описание</label><textarea data-passport-edit-description maxlength="20000" rows="8">'+esc(version.description)+'</textarea></div><details class="facts" open><summary>Характеристики для Avito ('+(meta.displayedCharacteristics||[]).length+')</summary><ul data-structured-values>'+(meta.displayedCharacteristics||[]).map(value=>'<li>'+esc(value)+'</li>').join("")+'</ul></details><button class="copy" type="button" data-copy-passport="structured">Скопировать характеристики</button><p class="hint" data-version-export-status>Сохранённая версия доступна для копирования. Решение о публикации остаётся за владельцем.</p><div class="result-actions"><button class="copy" type="button" data-copy-passport="title">Скопировать заголовок</button><button class="copy" type="button" data-copy-passport="description">Скопировать описание</button><button class="copy" type="button" data-copy-passport="all">Скопировать всё для Avito</button><button class="copy" type="button" data-export-docx>Скачать DOCX</button></div><button class="copy" type="button" data-passport-edit-save>Сохранить новую версию</button><button class="copy" type="button" data-passport-edit-review>Проверить сохранённую версию</button><p class="hint" data-passport-edit-review-status>Проверяется сохранённая версия по ID. Несохранённые изменения в полях не учитываются.</p><div data-passport-edit-review-result></div><p class="hint" data-passport-edit-status>Открыта версия '+esc(version.id)+'. Изменения можно сохранить отдельной версией в любой момент.</p></article>';
   document.getElementById("passport-copy-status").textContent="Редактируется сохранённая версия · квартира "+meta.selectedLotId+" · исходный паспорт v"+sourcePassportVersion+" · актуальный паспорт v"+currentVersion+".";
   if(passportWasUpdated){const note=results.querySelector("[data-passport-edit-status]");if(note)note.textContent="Паспорт обновлён после создания исходного объявления. Новая версия сохраняет исходный снимок паспорта v"+sourcePassportVersion+" останутся в истории.";}
   document.getElementById("passport-workspace").scrollIntoView({behavior:"smooth",block:"start"});
   historyStatus.textContent="Версия открыта в редакторе паспорта. Исходная версия сохранена в истории.";
  }catch(error){historyStatus.textContent=error instanceof Error?error.message:"Не удалось открыть версию";}
  finally{openButton.disabled=false;}
 }
});
function diffParts(a,b){let start=0;while(start<a.length&&start<b.length&&a[start]===b[start])start++;let endA=a.length,endB=b.length;while(endA>start&&endB>start&&a[endA-1]===b[endB-1]){endA--;endB--;}return {before:a.slice(start,endA),after:b.slice(start,endB),prefix:a.slice(0,start),suffix:a.slice(endA)};}
function compareVersions(){const a=activeHistory.find(v=>v.id===compareA.value),b=activeHistory.find(v=>v.id===compareB.value);if(!a||!b||a.id===b.id){compareOutput.innerHTML="<p>Выберите два разных варианта.</p>";return;}const fields=[["Заголовок",a.title,b.title],["Описание",a.description,b.description]];compareOutput.innerHTML=fields.map(([label,left,right])=>{const d=diffParts(left,right);return '<article class="photo-card"><strong>'+label+'</strong><p class="photo-feedback"><b>Общее:</b> '+esc(d.prefix)+(d.suffix?" … "+esc(d.suffix):"")+'</p><p class="photo-feedback"><span style="color:#a33d35">Удалено из A: '+esc(d.before||"—")+'</span></p><p class="photo-feedback"><span style="color:#28734a">Добавлено в B: '+esc(d.after||"—")+'</span></p></article>';}).join("");}
compareNow.addEventListener("click",compareVersions);

async function loadListingsForObject(propertyId){assignmentPanel.style.display="block";assignmentListing.innerHTML='<option value="">Загрузка объявлений…</option>';assignmentPerformance.innerHTML="";try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить объявления");assignmentListing.innerHTML='<option value="">Выберите объявление Avito</option>'+(d.listings||[]).map(l=>'<option value="'+esc(l.id)+'">'+esc(l.externalItemId?"ID "+l.externalItemId:"Без внешнего ID")+" · "+esc(l.state)+'</option>').join("");if(!d.listings?.length){assignmentStatus.textContent="У этого объекта пока нет записей объявлений Avito. После создания объявления оно появится здесь.";}else{assignmentStatus.textContent="Зафиксируйте версию после подтверждения её фактического размещения на Avito.";}}catch(e){assignmentListing.innerHTML='<option value="">Ошибка загрузки</option>';assignmentStatus.textContent=e.message;}}
function fmtMetric(value){return value===undefined||value===null?"нет данных":Number(value).toLocaleString("ru-RU");}
async function loadContentPerformance(){const listingId=assignmentListing.value;if(!listingId){assignmentPerformance.innerHTML="";return;}try{const r=await fetch("/api/listings/"+encodeURIComponent(listingId)+"/content-performance");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить результаты");const rows=d.assignments||[];assignmentPerformance.innerHTML=rows.map(a=>'<article class="photo-card"><strong>'+esc(a.title)+'</strong><p class="photo-feedback">Период: '+esc(new Date(a.startsAt).toLocaleString("ru-RU"))+' — '+esc(a.endsAt?new Date(a.endsAt).toLocaleString("ru-RU"):"сейчас")+'</p><p class="photo-feedback">Периодов статистики Avito: '+fmtMetric(a.eligibleMetricWindows)+' · исключено пограничных: '+fmtMetric(a.excludedBoundaryWindows)+'</p><p class="photo-feedback">Просмотры: '+fmtMetric(a.views)+' · контакты Avito: '+fmtMetric(a.contacts)+' · конверсия: '+(a.viewToContactRate===undefined?"недостаточно данных":(a.viewToContactRate*100).toFixed(2).replace(".",",")+"%")+'</p><p class="photo-feedback">Показы: '+fmtMetric(a.impressions)+' · расходы: '+(a.spendKopecks===undefined?"нет данных":(a.spendKopecks/100).toLocaleString("ru-RU")+" ₽")+'</p><p class="photo-feedback">CRM: '+(a.crmEvents===undefined?"данные не подключены":"контакты "+fmtMetric(a.crmContacts)+" · квалифицированные "+fmtMetric(a.qualifiedLeads)+" · ответы с замером "+fmtMetric(a.respondedContacts)+(a.avgFirstResponseSeconds===undefined?"":" · среднее время ответа "+Math.round(a.avgFirstResponseSeconds/60)+" мин")+(a.responseCoverage===undefined?"":" · покрытие "+(a.responseCoverage*100).toFixed(0)+"%"))+'</p></article>').join("")||'<p class="muted">Для этого объявления ещё нет зафиксированных периодов контента.</p>';}catch(e){assignmentStatus.textContent=e.message;}}
assignmentListing.addEventListener("change",loadContentPerformance);
function wireAssignmentButtons(){cards.querySelectorAll("[data-assign]").forEach(btn=>btn.addEventListener("click",async()=>{const propertyId=savedObjects.value,listingId=assignmentListing.value,versionId=btn.closest(".result").dataset.versionId;if(!propertyId||!listingId){assignmentStatus.textContent="Сначала выберите сохранённый объект и объявление Avito.";return;}btn.disabled=true;try{const r=await fetch("/api/objects/"+encodeURIComponent(propertyId)+"/listings/"+encodeURIComponent(listingId)+"/versions/"+encodeURIComponent(versionId)+"/assign",{method:"POST"});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось зафиксировать версию");assignmentStatus.textContent=d.alreadyActive?"Эта версия уже отмечена как действующая.":"Зафиксировано начало использования версии: "+new Date(d.startsAt).toLocaleString("ru-RU")+". Само объявление на Avito не изменялось.";await loadContentPerformance();}catch(e){assignmentStatus.textContent=e.message;}finally{btn.disabled=false;}}));}

const competitorForm=document.getElementById("competitor-form"),competitorSubmit=document.getElementById("competitor-submit"),competitorStatus=document.getElementById("competitor-status"),competitorList=document.getElementById("competitor-list");
const competitorReportButton=document.getElementById("competitor-report-button"),competitorReport=document.getElementById("competitor-report");
competitorReportButton.addEventListener("click",async()=>{competitorReportButton.disabled=true;competitorReportButton.textContent="Анализируем…";competitorReport.textContent="Формируем сопоставимые группы…";try{const r=await fetch("/api/competitors/report");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сформировать отчёт");if(!d.cohorts.length&&!(d.marketContent||[]).length&&!(d.titlePerformance||[]).length){competitorReport.innerHTML='<p class="muted">Пока нет достаточных данных. Добавьте объявления с городом, типом недвижимости и количеством комнат.</p>';return;}competitorReport.innerHTML=d.cohorts.map(c=>{const i=c.insight;const labels={strong:"выше медианы",weak:"ниже медианы",unknown:"нет данных"};return '<article class="photo-card"><h3>'+esc(i.segment)+'</h3><p class="photo-feedback">В выборке: '+i.sampleSize+' · уверенность: '+(i.confidence==="moderate"?"умеренная":"низкая")+'</p><p class="photo-feedback">Видимость: '+i.assessed.filter(x=>x.visibility==="strong").length+' сильных · '+i.assessed.filter(x=>x.visibility==="weak").length+' слабых · '+i.assessed.filter(x=>x.visibility==="unknown").length+' без замера</p><p class="photo-feedback">Популярность: '+(i.assessed.some(x=>x.popularity!=="unknown")?"есть подтверждённые данные просмотров":"данных о просмотрах нет") +'</p><p class="photo-feedback">Конверсия: '+(i.assessed.some(x=>x.conversionRate!==null)?"доступна только для объявлений с подтверждёнными просмотрами и контактами":"не рассчитывается — метрики не предоставлены") +'</p><strong>Рекомендации для проверки</strong><ul>'+i.recommendations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Ограничения</strong><ul>'+i.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><details><summary>Оценки объявлений в группе</summary>'+i.assessed.map(a=>'<p class="photo-feedback">ID '+esc(a.id)+' · видимость: '+labels[a.visibility]+' · популярность: '+labels[a.popularity]+' · '+(a.conversionRate===null?"конверсия неизвестна":"контакты/просмотры: "+(a.conversionRate*100).toFixed(2)+"%") +'</p>').join("")+'</details></article>';}).join("")+(d.marketContent||[]).map(m=>'<article class="photo-card"><h3>Паттерны описаний · '+esc(m.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+m.uniqueListings+' · заголовки доступны: '+m.titleAvailableListings+' · описания доступны: '+m.descriptionAvailableListings+' · статус: '+(m.evidence==="REPEATED_OBSERVATION"?"повторяющиеся наблюдения":"данных недостаточно")+'</p><p class="photo-feedback">Когорта: '+esc(m.cohortDimensions.city)+' · '+esc(m.cohortDimensions.propertyType)+' · '+m.cohortDimensions.rooms+' комн. · район: '+esc(m.cohortDimensions.district)+' · площадь: '+esc(m.cohortDimensions.areaBand)+' · цена/м²: '+esc(m.cohortDimensions.pricePerSqmBand)+' · запрос: '+esc(m.cohortDimensions.searchQuery)+'</p><p class="photo-feedback">Период наблюдений: '+(m.observationPeriod.start?new Date(m.observationPeriod.start).toLocaleDateString("ru-RU"):"неизвестен")+' — '+(m.observationPeriod.end?new Date(m.observationPeriod.end).toLocaleDateString("ru-RU"):"неизвестен")+' · '+(m.observationPeriod.aligned?"сопоставимый (до 30 дней)":"не подтверждён / более 30 дней")+'</p><strong>Конструкции заголовков</strong><ul>'+m.titlePatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Структура и приёмы описаний</strong><ul>'+m.descriptionPatterns.map(p=>'<li>'+esc(p.label)+': '+p.listings+'/'+p.denominator+' ('+(p.prevalence*100).toFixed(0)+'%) · '+(p.evidence==="REPEATED_OBSERVATION"?"повторяется":"недостаточно данных")+'</li>').join("")+'</ul><strong>Качество аргументации · эвристическая оценка</strong><p class="photo-feedback">Оценено описаний: '+m.descriptionQuality.assessedListings+' · статус: '+(m.descriptionQuality.evidence==="REPEATED_OBSERVATION"?"достаточная выборка для повторяющихся текстовых сигналов":"данных недостаточно")+'</p><p class="photo-feedback">Конкретика: высокая '+m.descriptionQuality.specificity.high+' · средняя '+m.descriptionQuality.specificity.medium+' · низкая '+m.descriptionQuality.specificity.low+'.</p><p class="photo-feedback">Связка характеристики с практической ценностью в одном предложении: '+m.descriptionQuality.argumentation.factToValueBridge+' · польза без конкретной опоры: '+m.descriptionQuality.argumentation.benefitWithoutConcreteAnchor+' · не обнаружена: '+m.descriptionQuality.argumentation.notDetected+'.</p><p class="photo-feedback">CTA: конкретный '+m.descriptionQuality.cta.specific+' · общий '+m.descriptionQuality.cta.generic+' · отсутствует '+m.descriptionQuality.cta.missing+'. Маркеры общих оценочных обещаний: '+m.descriptionQuality.genericClaimMarkers+'.</p><p class="photo-feedback">Метод: '+esc(m.descriptionQuality.method)+'. Достоверность фактов конкурента: '+esc(m.descriptionQuality.factualTruthfulness)+'.</p><ul>'+m.descriptionQuality.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul><strong>Часто встречающиеся фразы (только наблюдение)</strong><ul>'+m.recurringTitlePhrases.map(p=>'<li>'+esc(p.label)+' · '+p.listings+'/'+p.denominator+' объявлений</li>').join("")+'</ul><p class="photo-feedback">Частота не доказывает эффективность и не означает, что фразу нужно копировать. Все паттерны имеют класс FREQUENCY_ONLY.</p><p class="photo-feedback">Фото: медианное количество '+(m.photoEvidence.medianPhotoCount===null?"нет данных":m.photoEvidence.medianPhotoCount)+'. Порядок и визуальные характеристики фото конкурентов не собираются.</p><strong>Ограничения</strong><ul>'+m.limitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("")+(d.titlePerformance||[]).map(t=>'<article class="photo-card"><h3>Эффективность заголовков · '+esc(t.segment)+'</h3><p class="photo-feedback">Уникальных объявлений: '+t.uniqueListings+' · с проверенными метриками: '+t.verifiedMetricListings+' · статус: '+(t.status==="OBSERVATIONAL"?"есть наблюдательные данные":"данных недостаточно")+'</p><p class="photo-feedback">CTR (просмотры / показы), просмотры в день и контакты / просмотры — разные этапы воронки, они оцениваются отдельно.</p><table><thead><tr><th>Конструкция заголовка</th><th>CTR с ней</th><th>CTR без неё</th><th>Статус</th></tr></thead><tbody>'+t.features.map(f=>'<tr><td>'+esc(f.label)+'</td><td>'+(f.medianCtrWith===null?"н/д":(f.medianCtrWith*100).toFixed(2)+"%")+'</td><td>'+(f.medianCtrWithout===null?"н/д":(f.medianCtrWithout*100).toFixed(2)+"%")+'</td><td>'+(f.evidence==="OBSERVATIONAL"?"наблюдение":"недостаточно данных")+'</td></tr>').join("")+'</tbody></table><strong>Ограничения</strong><ul>'+t.overallLimitations.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>').join("");}catch(e){competitorReport.textContent=e.message;}finally{competitorReportButton.disabled=false;competitorReportButton.textContent="Сформировать сравнительный отчёт";}});
async function refreshCompetitors(){try{const r=await fetch("/api/competitors");const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось загрузить наблюдения");competitorList.innerHTML=(d.items||[]).map(x=>'<article class="photo-card"><strong>'+esc(x.title||("Объявление "+x.externalItemId))+'</strong><p class="photo-feedback">'+esc([x.city,x.district,x.rooms==null?"":x.rooms+" комн.",x.areaSqm==null?"":x.areaSqm+" м²"].filter(Boolean).join(" · "))+'</p><p class="photo-feedback">Цена: '+(x.priceRub==null?"нет данных":Number(x.priceRub).toLocaleString("ru-RU")+" ₽")+' · Фото: '+(x.photoCount==null?"нет данных":x.photoCount)+' · Позиция: '+(x.searchPosition==null?"не замерялась":x.searchPosition)+'</p><p class="photo-feedback">Последнее наблюдение: '+esc(new Date(x.lastObservedAt).toLocaleString("ru-RU"))+' · качество данных: '+esc(x.captureQuality)+'</p><p class="photo-feedback">Просмотры/контакты: '+(x.metricsObserved?"получены из источника":"не предоставлены — не оцениваются")+'</p><div class="photo-upload"><a href="'+esc(x.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Открыть объявление</a><button class="copy" type="button" data-competitor-history="'+esc(x.id)+'">История</button></div><div id="competitor-history-'+esc(x.id)+'"></div></article>').join("")||'<p class="muted">Пока нет сохранённых объявлений конкурентов.</p>';competitorList.querySelectorAll("[data-competitor-history]").forEach(b=>b.addEventListener("click",()=>loadCompetitorHistory(b.dataset.competitorHistory)));}catch(e){competitorStatus.textContent=e.message;}}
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
competitorForm.addEventListener("submit",async e=>{e.preventDefault();competitorSubmit.disabled=true;competitorSubmit.textContent="Сохраняем…";competitorStatus.textContent="";try{const data=Object.fromEntries(new FormData(competitorForm).entries());const r=await fetch("/api/competitors/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось сохранить наблюдение");competitorStatus.textContent=d.snapshotCreated?"Наблюдение сохранено.":"Данные не изменились — дубликат снимка не создан, время последней проверки обновлено.";refreshCompetitors();}catch(e){competitorStatus.textContent=e.message;}finally{competitorSubmit.disabled=false;competitorSubmit.textContent="Сохранить наблюдение";}});
refreshCompetitors();
refreshObjects();
refreshFinancialCenter();
loadHistory.addEventListener("click",async()=>{if(!savedObjects.value)return;loadHistory.disabled=true;try{const id=savedObjects.value;const objectResponse=await fetch("/api/objects/"+encodeURIComponent(id));const objectData=await objectResponse.json();if(!objectResponse.ok)throw new Error(objectData.error||"Ошибка загрузки объекта");for(const [key,value] of Object.entries(objectData.object||{})){const field=form.elements.namedItem(key);if(field&&value!=null)field.value=Array.isArray(value)?value.join("\n"):String(value);}form.elements.namedItem("propertyId").value=id;await loadListingsForObject(id);const r=await fetch("/api/objects/"+encodeURIComponent(id)+"/versions");const d=await r.json();if(!r.ok)throw new Error(d.error||"Ошибка загрузки");renderVersions(d.versions||[]);empty.style.display="none";meta.textContent=(d.versions||[]).length+" сохранённых версий · карточка загружена";}catch(e){notice.textContent=e.message;notice.style.display="block";}finally{loadHistory.disabled=false;}});

photoButton.addEventListener("click",async()=>{
 const files=Array.from(photoFiles.files||[]);
 photoNotice.style.display="none";photoResults.innerHTML="";
 if(!files.length){photoNotice.textContent="Сначала выберите фотографии.";photoNotice.style.display="block";return}
 if(files.length>8){photoNotice.textContent="За один запрос можно оценить не более 8 фотографий.";photoNotice.style.display="block";return}
 if(files.some(f=>f.size>4*1024*1024)){photoNotice.textContent="Размер каждого изображения не должен превышать 4 МБ.";photoNotice.style.display="block";return}
 photoButton.disabled=true;photoButton.textContent="Анализируем…";
 try{
  const nextMediaIndex=latestNewBuildMedia.length;
  const photos=await Promise.all(files.map((file,index)=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve({name:file.name,mediaId:"upload-"+(nextMediaIndex+index+1),dataUrl:reader.result});reader.onerror=()=>reject(new Error("Не удалось прочитать файл "+file.name));reader.readAsDataURL(file)})));
  const response=await fetch("/api/photo-assess",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({photos,knownMedia:latestNewBuildMedia.filter(item=>typeof item.sha256==="string").map(item=>({id:item.id,sha256:item.sha256}))})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Ошибка анализа фотографий");
  const mediaKind=document.getElementById("newbuild-media-kind").value,subjectScope=document.getElementById("newbuild-media-scope").value;
  const lotId=document.getElementById("newbuild-media-lot-id").value.trim()||"lot-1";
  latestNewBuildMedia=[...latestNewBuildMedia,...result.assessments.map(item=>({id:item.mediaId,name:item.name,sha256:item.sha256,kind:mediaKind,subjectScope,...(subjectScope==="LOT"?{lotId}:{}),source:document.getElementById("newbuild-media-source").value,rights:document.getElementById("newbuild-media-rights").value,isVisualization:document.getElementById("newbuild-is-visualization").checked||mediaKind==="VISUALIZATION",displayLabel:document.getElementById("newbuild-media-label").value.trim(),sourceReference:document.getElementById("newbuild-media-source-reference").value.trim(),capturedAt:document.getElementById("newbuild-media-captured-at").value}))];
  latestNewBuildAssessments=[...latestNewBuildAssessments,...result.assessments.map(item=>({mediaId:item.mediaId,kind:mediaKind,duplicateOf:item.duplicateOf,assessment:item.assessment}))];
  photoResults.innerHTML=result.assessments.map(item=>{const a=item.assessment;const pct=n=>Math.round(n*100)+"%";return '<article class="photo-card"><img src="'+esc(item.preview)+'" alt="'+esc(item.name)+'"><strong>'+esc(item.name)+'</strong>'+(item.duplicateOf?'<p class="photo-feedback">Точный дубликат материала '+esc(item.duplicateOf)+' — повторно в галерею не включается.</p>':'')+'<div class="photo-score">Общее качество: '+pct(a.qualityScore)+' · Привлекательность: '+pct(a.attractivenessScore??0)+'</div><p class="photo-feedback">'+esc(a.visualFeedback||"Нет дополнительных рекомендаций")+'</p><p class="photo-feedback">Свет: '+pct(a.brightnessScore)+' · Информативность: '+pct(a.informationScore??0)+' · Загруженность кадра: '+pct(a.clutterScore)+'</p><p class="photo-feedback">Сцена: '+esc(a.scene||"не определена")+' · Текст: '+(a.hasTextOverlay?"есть":"нет")+' · Водяной знак: '+(a.hasWatermark?"есть":"нет")+'</p></article>'}).join("");
 }catch(err){photoNotice.textContent=err.message;photoNotice.style.display="block"}
 finally{photoButton.disabled=false;photoButton.textContent="Оценить фотографии"}
});

form.addEventListener("submit",async e=>{e.preventDefault();button.disabled=true;button.textContent="Готовим варианты…";notice.style.display="none";cards.innerHTML="";empty.style.display="none";meta.textContent="AI анализирует объект";
const data=Object.fromEntries(new FormData(form).entries());
try{
if(data.marketType==="NEW_BUILD"&&data.listingScope==="MULTI_LOT_SERIES"){
const seriesKey=[data.city||"",data.complex||"",data.seriesLotsJson||""].join("|");
if(seriesDraftHistoryKey!==seriesKey){seriesDraftHistoryKey=seriesKey;seriesDraftHistory=[];}
let manuallyProvided=[];
if(data.seriesTextDraftsJson&&String(data.seriesTextDraftsJson).trim()){try{manuallyProvided=JSON.parse(data.seriesTextDraftsJson);if(!Array.isArray(manuallyProvided))throw new Error();}catch{throw new Error("Проверьте JSON ранее созданных объявлений серии.");}}
data.seriesTextDraftsJson=JSON.stringify([...seriesDraftHistory,...manuallyProvided].slice(-50));
}
if(data.marketType==="NEW_BUILD"){data.newBuildMedia=latestNewBuildMedia;data.newBuildAssessments=latestNewBuildAssessments;}
const response=await fetch("/api/draft",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось создать варианты");
if(data.marketType==="NEW_BUILD"&&data.listingScope==="MULTI_LOT_SERIES"&&Array.isArray(result.variants)){seriesDraftHistory=[...seriesDraftHistory,...result.variants.map(v=>({lotId:String(data.newBuildSelectedLotId||data.newBuildLotId||"lot-1"),title:v.title,description:v.description}))].slice(-50);}
newBuildReview.innerHTML=result.newBuildReview?'<article class="photo-card"><strong>Проверка новостройки · '+esc(result.newBuildReview.status)+'</strong><p class="photo-feedback">Область: '+esc(result.newBuildReview.listingScope)+' · стадия: '+esc(result.newBuildReview.constructionStage)+'</p><p class="photo-feedback">Порядок галереи: '+esc((result.newBuildReview.gallery.orderedMediaIds||[]).join(" → ")||"Пока нет допущенных материалов")+'</p><p class="photo-feedback">Варианты обложки: '+esc((result.newBuildReview.gallery.coverCandidates||[]).map(x=>x.mediaId+" · "+x.concept).join(" / ")||"Нет материалов для предложения обложки")+'</p><p class="photo-feedback">Запросить: '+esc((result.newBuildReview.gallery.requestedMedia||[]).map(x=>x.kind+(x.lotId?" · "+x.lotId:"")).join(", ")||"нет")+'</p><ul class="issues">'+(result.newBuildReview.gallery.reviewIssues||[]).map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>':"";
if(result.newBuildClaimMediaReviews?.length){newBuildReview.innerHTML+=result.newBuildClaimMediaReviews.map(review=>'<article class="photo-card"><strong>Сверка утверждений с материалами · '+esc(review.angle)+'</strong><p class="photo-feedback">Совпадение типа и области материала — только подсказка для визуальной проверки, не доказательство характеристики. Все пункты требуют решения сотрудника.</p><ul class="issues">'+review.checks.map(check=>'<li><strong>'+esc(check.claim)+'</strong> · '+esc(check.status)+'<br>Материалы: '+esc((check.candidateMediaIds||[]).join(", ")||"не найдены")+'<br>'+esc(check.explanation)+'<br>'+esc(check.limitation)+'</li>').join("")+'</ul></article>').join("");}
if(result.newBuildReview?.mediaTextReview?.length){newBuildReview.innerHTML+=result.newBuildReview.mediaTextReview.map(check=>'<article class="photo-card"><strong>Текст на изображении · '+esc(check.mediaId)+' · '+esc(check.status)+'</strong><p class="photo-feedback">Распознанные фрагменты: '+esc((check.visibleText||[]).join(" · ")||"нет")+'</p><p class="photo-feedback">Числа без совпадения с подтверждёнными фактами: '+esc((check.unmatchedNumericTokens||[]).join(", ")||"нет")+'</p><p class="photo-feedback">'+esc(check.explanation)+'</p><p class="photo-feedback">'+esc(check.limitation)+'</p></article>').join("");}
if(result.newBuildSeriesReviews?.length){newBuildReview.innerHTML+=result.newBuildSeriesReviews.map(item=>'<article class="photo-card"><strong>Различия лотов · '+esc(item.angle)+' · '+esc(item.review.status)+'</strong><p class="photo-feedback">Сопоставимые факты: '+esc((item.review.comparableFactKeys||[]).join(", ")||"нет")+' · отличия: '+esc((item.review.distinguishingFactKeys||[]).join(", ")||"не установлены")+' · раскрыты в claims: '+esc((item.review.expressedDistinguishingFactKeys||[]).join(", ")||"нет")+'</p><p class="photo-feedback">Возможные факты другого лота: '+esc((item.review.otherLotFactLeaks||[]).map(x=>x.lotId+": "+x.factKey+"="+x.factValue).join("; ")||"не обнаружены")+'</p><p class="photo-feedback">'+esc(item.review.explanation)+'</p><p class="photo-feedback">'+esc(item.review.limitation)+'</p></article>').join("");}
if(result.newBuildSeriesTextReview){const review=result.newBuildSeriesTextReview;newBuildReview.innerHTML+='<article class="photo-card"><strong>Сходство текстов серии · '+esc(review.status)+'</strong><p class="photo-feedback">Сравнено черновиков: '+esc(review.comparedDraftCount)+' · лотов: '+esc(review.comparedLotCount)+'</p><p class="photo-feedback">'+esc(review.explanation)+'</p>'+(review.possibleDuplicatePairs||[]).map(pair=>'<p class="photo-feedback"><strong>'+esc(pair.firstLotId)+' ↔ '+esc(pair.secondLotId)+'</strong> · совпадение фрагментов: '+esc(Math.round(pair.overlapRatio*100))+'% · общих фраз: '+esc(pair.sharedPhraseCount)+'<br>'+esc((pair.sharedPhrases||[]).join(' · '))+'</p>').join('')+'<p class="photo-feedback">'+esc(review.limitation)+'</p></article>';}
const bb=result.buyerBriefAnalysis;const bbHtml=bb?'<article class="photo-card"><h3>Проверка Buyer Brief</h3><p class="photo-feedback">Сопоставление приоритетов покупателя с фактами объекта. Это редакционная подсказка, не гарантия соответствия объекта.</p><ul>'+bb.items.map(x=>'<li><strong>'+esc(x.classification)+' · '+esc(x.statement)+'</strong><br>Статус: '+esc(x.evidenceStatus)+' · факты: '+esc((x.evidenceFactKeys||[]).join(", ")||"нет подтверждённых фактов")+(x.evidenceGaps?.length?'<br>Проверить: '+esc(x.evidenceGaps.join(", ")):"")+'<br>Вопрос: '+esc(x.followUpQuestion)+(x.groundedCopyDirection?'<br>Направление текста: '+esc(x.groundedCopyDirection):"")+'</li>').join("")+'</ul><p class="photo-feedback">'+esc(bb.limitation||"")+'</p></article>':"";const cg=result.competitorGuidance;const cgStatus=cg?.status==="MATCHED_EVIDENCE"?"Найдены редакционные гипотезы по точной конкурентной когорте":cg?.status==="INSUFFICIENT_DATA"?"Когорта совпала, но данных недостаточно — гипотезы не передавались":cg?.status==="NO_ACTIONABLE_SIGNAL"?"В сопоставимой выборке нет достаточно выраженных текстовых сигналов":"Сопоставимая конкурентная когорта не найдена — генерация без конкурентных гипотез";const cgHtml=cg?'<article class="photo-card"><h3>Конкурентные редакционные гипотезы</h3><p class="photo-feedback">'+esc(cgStatus)+' · описаний: '+esc(cg.assessedListings)+'</p>'+(cg.matchedCohort?'<p class="photo-feedback">Сегмент: '+esc(cg.matchedCohort.city)+' · '+esc(cg.matchedCohort.propertyType)+' · '+esc(cg.matchedCohort.rooms)+' комн. · '+esc(cg.matchedCohort.district)+' · '+esc(cg.matchedCohort.areaBand)+' · '+esc(cg.matchedCohort.pricePerSqmBand)+' · '+esc(cg.matchedCohort.searchQuery)+'</p>':'')+((cg.items||[]).length?'<ul>'+cg.items.map(x=>'<li><strong>'+esc(x.direction)+'</strong><br>'+esc(x.observation)+' · '+Math.round(x.prevalence*100)+'% ('+x.listings+'/'+x.denominator+')<br>Класс: '+esc(x.observationClass)+' → '+esc(x.evidenceClass)+' · эффект: не измерен<br>'+esc(x.guardrail)+'</li>').join("")+'</ul>':'')+'<p class="photo-feedback">'+esc(cg.limitation||"")+'</p></article>':"";cards.innerHTML=bbHtml+cgHtml+result.variants.map((v,i)=>{const status=v.complianceStatus;const cls=status==="BLOCKED"?"block":status==="REVIEW"||status==="PENDING"?"review":"";const issues=renderCriticIssues(v.critique,result.saved);const facts=(v.usedFacts||[]).join(" · ");const strategy=v.strategyMap;const variantBrief=v.buyerBriefAnalysis;const strategyFactKeys=strategy?.supportingFactKeys||[];const buyerFactLabels={priceRubles:"Цена",areaM2:"Площадь квартиры",rooms:"Количество комнат",layout:"Планировка",kitchenAreaM2:"Площадь кухни",bedroomAreaM2:"Площадь спальни",floor:"Этаж",buildingFloors:"Этажность корпуса",transport:"Транспортная доступность",elevator:"Лифт",renovation:"Отделка",ceilingHeightM:"Высота потолков",parking:"Парковка",completionDate:"Срок сдачи"};const buyerFactName=key=>buyerFactLabels[key]||key;const selectedBriefNeed=(variantBrief?.items||[]).find(item=>strategy?.buyerNeed&&item.statement.trim().toLocaleLowerCase()===strategy.buyerNeed.trim().toLocaleLowerCase());const selectedNeedEvidence=selectedBriefNeed?.evidenceFactKeys||[];const linkedNeedEvidence=selectedNeedEvidence.filter(key=>strategyFactKeys.includes(key));const selectedNeedStatus=!selectedBriefNeed?"Задача не найдена в Buyer Brief":selectedBriefNeed.evidenceStatus!=="GROUNDED"?"Для задачи пока нет надёжного подтверждения":linkedNeedEvidence.length?"Выбранные факты действительно подтверждают задачу":"Факты найдены, но стратегия опирается на другое";const selectedNeedReason=!selectedBriefNeed?"Формулировка задачи стратегии не совпала с пунктами Buyer Brief.":selectedBriefNeed.evidenceStatus!=="GROUNDED"?"В паспорте пока нет однозначно подтверждённых фактов для этой потребности.":linkedNeedEvidence.length?"В выбранных опорных фактах есть подтверждение этой потребности.":"Факты, подтверждающие потребность, найдены, но не включены в опорные факты стратегии.";const selectedNeedAction=!selectedBriefNeed?"Сверить формулировку buyerNeed с задачами Buyer Brief.":selectedBriefNeed.evidenceStatus!=="GROUNDED"?"Подтвердить подходящий факт в паспорте или выбрать задачу, для которой уже есть надёжная опора.":linkedNeedEvidence.length?"Проверить, что аргумент в самом тексте раскрывает выбранный факт.":"Добавить подтверждающий факт в supportingFactKeys либо изменить buyerNeed и основной аргумент.";const briefItems=(variantBrief?.items||[]).map(item=>{const linked=(item.evidenceFactKeys||[]).filter(key=>strategyFactKeys.includes(key));const isSelected=item===selectedBriefNeed;const status=linked.length?"Есть связь со стратегией":item.evidenceFactKeys?.length?"Факты найдены, но не выбраны опорой":"Подтверждающей опоры пока нет";return '<li><strong>'+esc(item.classification)+' · '+esc(item.statement)+(isSelected?' · выбранная задача':'')+'</strong><br>'+esc(status)+(item.evidenceFactKeys?.length?'<br>Подтверждающие факты: '+esc(item.evidenceFactKeys.map(buyerFactName).join(", ")):'')+(linked.length?'<br>Из них выбраны в стратегии: '+esc(linked.map(buyerFactName).join(", ")):'')+(item.evidenceGaps?.length?'<br>Не хватает: '+esc(item.evidenceGaps.join(", ")):"")+'</li>';}).join("");const strategyHtml=strategy?'<div class="photo-card" style="margin-top:12px"><strong>Стратегия продажи</strong><p>Задача покупателя: '+esc(strategy.buyerNeed||"не задана")+'</p><p>Основной аргумент: '+esc(strategy.primaryArgument)+'</p><p>Факты, выбранные для аргумента: '+esc(strategyFactKeys.map(buyerFactName).join(", ")||"не указаны")+'</p>'+(selectedBriefNeed?'<div class="photo-feedback"><strong>Проверка связи с задачей покупателя</strong><p>'+esc(selectedNeedStatus)+'. '+esc(selectedNeedReason)+'</p><p>Задача: '+esc(selectedBriefNeed.statement)+'</p><p>Подтверждают: '+esc(selectedNeedEvidence.map(buyerFactName).join(", ")||"подтверждений нет")+'</p><p>Выбраны в стратегии: '+esc(linkedNeedEvidence.map(buyerFactName).join(", ")||"совпадений нет")+'</p><p><strong>Следующее действие:</strong> '+esc(selectedNeedAction)+'</p></div>':'')+(briefItems?'<p><strong>Остальные потребности Buyer Brief</strong></p><ul>'+briefItems+'</ul>':'')+'<p>Возражение: '+esc(strategy.objectionAddressed||"не выбрано")+'</p><p>Логика текста: '+esc(strategy.narrativeLogic)+'</p></div>':"";const intel=v.critique?.intelligence;const semantic=intel?.semantic;const quality=intel?.quality;const buyerFit=intel?.buyerFit;const dimensionLabels={GOOD:"в норме",NEEDS_WORK:"нужно улучшить",BLOCKED:"блокирует",NOT_ENOUGH_DATA:"недостаточно данных"};const dimensionsHtml=(quality?.dimensions||[]).map(d=>'<li><strong>'+esc(d.label)+'</strong> · '+esc(dimensionLabels[d.status]||d.status)+'<br>'+esc(d.explanation)+'<br><strong>Что сделать:</strong> '+esc(d.recommendation)+(d.evidence?.length?'<br><small>Основания: '+esc(d.evidence.join(", "))+'</small>':"")+'</li>').join("");const intelHtml=intel?'<div class="photo-card" style="margin-top:12px"><strong>Анализ описания · семь независимых измерений</strong><ul class="issues">'+dimensionsHtml+'</ul><p class="photo-feedback">Hook: '+esc(quality?.hook?.type??"н/д")+' · CTA: '+(quality?.cta?.present?"есть":"нет")+' · достоверность: '+esc(intel.factIntegrity?.status??"н/д")+' · неподтверждённые характеристики: '+esc((intel.factIntegrity?.unverifiedDescriptorClaims||[]).join(", ")||"нет")+'</p><p class="photo-feedback">Аудитория: '+esc(buyerFit?.segment??"н/д")+' · аргументы в тексте: '+esc((buyerFit?.expressedFactKeys||[]).join(", ")||"не обнаружены")+' · подтверждённые, но не раскрытые: '+esc((buyerFit?.notExpressedFactKeys||[]).join(", ")||"нет")+'</p><p class="photo-feedback">'+esc(buyerFit?.limitation??"")+'</p>'+((buyerFit?.argumentHypotheses||[]).length?'<ul class="issues">'+buyerFit.argumentHypotheses.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · '+esc(String(x.factValue))+'<br>Потребность: '+esc(x.buyerNeed)+'<br>Практическая ценность: '+esc(x.practicalValue)+'<br>Аргумент: '+esc(x.argument)+'<br>Черновик формулировки: «'+esc(x.suggestedCopy)+'»<br>Редакционное направление: '+esc(x.editorialDirection)+' · '+(x.status==="EXPRESSED"?"уже раскрыто":"не раскрыто")+' · эффект: не измерен</li>').join("")+'</ul>':"")+((buyerFit?.verificationQuestions||[]).length?'<p class="photo-feedback">Проверить исходные данные:</p><ul class="issues">'+buyerFit.verificationQuestions.map(x=>'<li><strong>'+esc(x.factKey)+'</strong> · приоритет: '+esc(x.priority==="CRITICAL"?"критичный":x.priority==="HIGH"?"высокий":"обычный")+' · '+esc(x.requirement==="HARD_REQUIREMENT"?"обязательный критерий":x.requirement==="PREFERENCE"?"предпочтение":"дополнительный сигнал")+' · '+esc(x.status==="MISSING"?"факт не передан":"факт не подтверждён")+'<br>'+esc(x.priorityReason)+'<br>'+esc(x.question)+'</li>').join("")+'</ul>':"")+'<p class="photo-feedback">Семантика: покрыто '+(semantic?.coveredTerms?.length??0)+' подтверждённых терминов · не раскрыто: '+esc((semantic?.missingGroundedTerms||[]).join(", ")||"нет")+'</p>'+((semantic?.clusterSummary||[]).length?'<p class="photo-feedback">Кластеры: '+semantic.clusterSummary.map(x=>esc(x.cluster)+': '+x.coveredGroundedTerms+'/'+x.groundedTerms+' раскрыто'+(x.termsNeedingVerification?' · '+x.termsNeedingVerification+' требуют проверки':"")).join(" · ")+'</p>':"")+((semantic?.unsupportedTerms||[]).length?'<p class="photo-feedback">Нужна проверка неподтверждённых слов: '+esc(semantic.unsupportedTerms.join(", "))+'</p>':"")+((semantic?.competitorObservations||[]).length?'<p class="photo-feedback">Конкурентные формулировки (только частота, не эффективность): '+semantic.competitorObservations.map(x=>esc(x.phrase)+" — "+Math.round(x.prevalence*100)+"% выборки").join(" · ")+'</p>':"")+(quality?.leadMagnet?.issues?.length?'<p class="photo-feedback">Лид-магнит: '+esc(quality.leadMagnet.issues.join(" "))+'</p>':"")+(intel.qualityDisclaimer?'<p class="photo-feedback">'+esc(intel.qualityDisclaimer)+'</p>':"")+'</div>':"";return '<article class="result" data-version-id="'+esc(v.id||"") +'" data-property-id="'+esc(result.propertyId||"")+'"><div class="result-top"><span class="angle">'+esc(labels[v.angle]||v.angle)+'</span><span class="verdict '+cls+'">'+esc(status)+'</span></div><div class="facts"><strong>Редакторская диагностика:</strong> '+esc(status)+' · <strong>Решение о публикации:</strong> за владельцем</div><input aria-label="Заголовок" value="'+esc(v.title)+'"><textarea aria-label="Описание">'+esc(v.description)+'</textarea>'+(issues?'<ul class="issues">'+issues+'</ul>':'')+strategyHtml+intelHtml+'<div class="result-actions"><button class="copy" type="button" data-copy>Копировать текст</button><button class="copy" type="button" data-save>Сохранить правки</button></div><div class="facts">Факты: '+esc(facts||"не указаны")+'</div></article>'}).join("");wireCriticFeedback(cards);
meta.textContent=result.variants.length+" варианта · модель "+result.model+(result.saved?" · история сохранена":" · без БД");
wireCardActions();
await refreshObjects();
if(result.variants.length<3){notice.textContent="Модель вернула меньше трёх вариантов. Проверьте данные и повторите запрос при необходимости.";notice.style.display="block"}
}catch(err){notice.textContent=err.message;notice.style.display="block";empty.style.display="block";empty.innerHTML="<strong>Не удалось подготовить варианты</strong>Исправьте данные или проверьте подключение API." ;meta.textContent="Ошибка"}
finally{button.disabled=false;button.textContent="Создать 3 варианта объявления"}});

const passportCreateButton=document.getElementById("passport-create"),passportUploadButton=document.getElementById("passport-upload"),passportMapButton=document.getElementById("passport-map");
const passportStatus=document.getElementById("passport-workspace-status"),passportUploadFields=document.getElementById("passport-upload-fields"),passportReviewFields=document.getElementById("passport-review-fields");
const passportMappingRows=document.getElementById("passport-mapping-rows"),passportCandidateResults=document.getElementById("passport-candidate-results"),passportVersionHistory=document.getElementById("passport-version-history");
let passportWorkspaceState=null,passportArtifactId="",passportDocumentBlocks=[],passportVersionsRefreshSequence=0,passportFactRegistryRequestSequence=0,passportGenerationRequestSequence=0,passportMarketingProfileRequestSequence=0,passportPendingChangedLotIds=[],passportPendingChangedLotIdsVersion=0,passportPendingChangedLotIdsPassportId="";
const passportPendingChangedLotStoragePrefix="avito2:passport-pending-changed-lots:";
function passportPendingChangedLotStorageKey(passportId){return passportPendingChangedLotStoragePrefix+encodeURIComponent(passportId);}
function passportPersistPendingChangedLots(){
 if(!passportPendingChangedLotIds.length){passportClearPendingChangedLots(passportPendingChangedLotIdsPassportId);return;}
 try{window.localStorage.setItem(passportPendingChangedLotStorageKey(passportPendingChangedLotIdsPassportId),JSON.stringify({passportId:passportPendingChangedLotIdsPassportId,version:passportPendingChangedLotIdsVersion,lotIds:passportPendingChangedLotIds}));}catch{}
}
function passportClearPendingChangedLots(passportId=passportPendingChangedLotIdsPassportId){
 if(passportId){try{window.localStorage.removeItem(passportPendingChangedLotStorageKey(passportId));}catch{}}
 if(!passportId||passportPendingChangedLotIdsPassportId===passportId){passportPendingChangedLotIds=[];passportPendingChangedLotIdsVersion=0;passportPendingChangedLotIdsPassportId="";}
}
function passportRestorePendingChangedLots(passportId,version,lots){
 passportPendingChangedLotIds=[];passportPendingChangedLotIdsVersion=0;passportPendingChangedLotIdsPassportId="";
 try{
  const key=passportPendingChangedLotStorageKey(passportId),raw=window.localStorage.getItem(key);
  if(!raw)return [];
  const saved=JSON.parse(raw),available=new Set((lots||[]).map(lot=>lot.id).filter(Boolean));
  if(saved?.passportId!==passportId||saved.version!==version||!Array.isArray(saved.lotIds)||saved.lotIds.some(id=>typeof id!=="string"||!available.has(id))||new Set(saved.lotIds).size!==saved.lotIds.length){window.localStorage.removeItem(key);return [];}
  passportPendingChangedLotIds=[...saved.lotIds];passportPendingChangedLotIdsVersion=version;passportPendingChangedLotIdsPassportId=passportId;
  return [...passportPendingChangedLotIds];
 }catch{return [];}
}
const passportLastBatchStoragePrefix="avito2:passport-last-batch:";
function passportPersistLastBatch(batchId,passportId,passportVersion){
 try{window.localStorage.setItem(passportLastBatchStoragePrefix+encodeURIComponent(passportId),JSON.stringify({batchId,passportId,passportVersion}));}catch{}
}
async function passportRestoreLastBatch(passportId,passportVersion){
 const key=passportLastBatchStoragePrefix+encodeURIComponent(passportId);
 try{
  const raw=window.localStorage.getItem(key);if(!raw)return;
  const saved=JSON.parse(raw);
  if(saved?.passportId!==passportId||saved.passportVersion!==passportVersion||typeof saved.batchId!=="string"||! /^[0-9a-f-]{36}$/i.test(saved.batchId)){window.localStorage.removeItem(key);return;}
  const response=await fetch("/api/property-passport/batch-draft/"+encodeURIComponent(saved.batchId),{cache:"no-store"});
  const data=await response.json();if(!response.ok||data.passportId!==passportId||data.passportVersion!==passportVersion){window.localStorage.removeItem(key);return;}
  if(passportWorkspaceState?.passportId!==passportId||passportWorkspaceState?.version!==passportVersion)return;
  const labels={RUNNING:"выполняется",COMPLETED:"завершена",PARTIAL:"завершена частично",FAILED:"завершилась с ошибкой"};
  document.getElementById("passport-copy-status").textContent="Восстановлена партия "+saved.batchId+" · "+(labels[data.status]||data.status)+" · готово "+(data.counts?.GENERATED||0)+" из "+data.uniqueCount+".";
  await passportLoadBatchResults(saved.batchId,0);
 }catch(error){
  if(passportWorkspaceState?.passportId===passportId&&passportWorkspaceState?.version===passportVersion)document.getElementById("passport-copy-status").textContent="Не удалось восстановить последнюю партию: "+(error instanceof Error?error.message:"ошибка чтения");
 }
}
function passportRenderPendingChangedLotAction(message){
 if(!passportPendingChangedLotIds.length){passportInventoryReport.textContent=message;return;}
 passportInventoryReport.innerHTML="<strong>"+esc(message)+"</strong><p><strong>Квартиры с изменениями:</strong> "+esc(passportPendingChangedLotIds.join(", "))+"</p><button class='copy' type='button' data-generate-changed-lots>Сгенерировать объявления только для изменившихся квартир ("+esc(passportPendingChangedLotIds.length)+")</button>";
}
const passportFactChoices=[
 {value:"COMPLEX|property.name",label:"Название ЖК",scope:"COMPLEX"},
 {value:"COMPLEX|property.description",label:"Описание ЖК",scope:"COMPLEX"},
 {value:"COMPLEX|property.city",label:"Город ЖК",scope:"COMPLEX"},
 {value:"COMPLEX|property.street",label:"Адрес ЖК",scope:"COMPLEX"},
 {value:"COMPLEX|property.postal_code",label:"Индекс ЖК",scope:"COMPLEX"},
 {value:"COMPLEX|property.developer",label:"Застройщик",scope:"COMPLEX"},
 {value:"COMPLEX|avito.NewDevelopmentId",label:"ID новостройки Avito · весь ЖК",scope:"COMPLEX"},
 {value:"BUILDING|property.name",label:"Название корпуса",scope:"BUILDING"},
 {value:"BUILDING|property.description",label:"Описание корпуса",scope:"BUILDING"},
 {value:"BUILDING|property.city",label:"Город корпуса",scope:"BUILDING"},
 {value:"BUILDING|property.street",label:"Адрес корпуса",scope:"BUILDING"},
 {value:"BUILDING|avito.NewDevelopmentId",label:"ID корпуса/секции Avito",scope:"BUILDING"},
 {value:"LOT|property.name",label:"Название / тип квартиры",scope:"LOT"},
 {value:"LOT|property.description",label:"Описание квартиры",scope:"LOT"},
 {value:"LOT|property.price",label:"Цена квартиры",scope:"LOT"},
 {value:"LOT|property.currency",label:"Валюта цены",scope:"LOT"},
 {value:"LOT|property.area",label:"Площадь квартиры",scope:"LOT"},
 {value:"LOT|property.rooms",label:"Количество комнат",scope:"LOT"},
 {value:"LOT|property.city",label:"Город квартиры",scope:"LOT"},
 {value:"LOT|property.street",label:"Адрес квартиры",scope:"LOT"}
];
const marketingAudienceLabels={FAMILY_WITH_CHILDREN:"Семьи с детьми",ACTIVE_LIFESTYLE:"Активный образ жизни",DAILY_CONVENIENCE:"Повседневное удобство",CAR_OWNER:"Владельцы автомобиля",COMMUTER:"Регулярные поездки по городу",MOVE_IN_READY:"Меньше работ до проживания",PRIVACY_AND_COMFORT:"Приватность и комфорт"};
 const marketingScopeLabels={COMPLEX:"ЖК",BUILDING:"Корпус",LOT:"Квартира"};
 const marketingCategoryLabels={PRODUCT_CONCEPT:"Концепция",ARCHITECTURE:"Архитектура",COURTYARD:"Двор",RESIDENTIAL_PRODUCT:"Жилой продукт",PARKING:"Паркинг",ON_SITE_INFRASTRUCTURE:"Инфраструктура ЖК",GREEN_SPACE:"Зелёные зоны",EDUCATION:"Образование",HEALTHCARE:"Медицина",RETAIL:"Торговля",TRANSPORT:"Транспорт",OTHER:"Другое"};
 async function passportRefreshMarketingProfile(){
  const requestSequence=++passportMarketingProfileRequestSequence;
  const state=passportWorkspaceState,status=document.getElementById("passport-marketing-profile-status"),content=document.getElementById("passport-marketing-profile-content"),button=document.getElementById("passport-marketing-profile-refresh");
  if(!state){button.disabled=false;status.textContent="Откройте паспорт, чтобы построить профиль.";content.innerHTML="";return;}
  button.disabled=true;content.innerHTML="";status.textContent="Формируем профиль из версии v"+state.version+"…";
  try{
   const response=await fetch("/api/property-passport/"+encodeURIComponent(state.passportId)+"/marketing-profile",{cache:"no-store"}),data=await response.json();
   if(!response.ok)throw new Error(data.error||"Не удалось построить профиль");
   if(requestSequence!==passportMarketingProfileRequestSequence||passportWorkspaceState?.passportId!==state.passportId||passportWorkspaceState?.version!==state.version)return;
   const p=data.profile;
   const passport=passportWorkspaceState.passport;
   const subjectLabel=(scope,subjectId)=>{
    if(scope==="COMPLEX")return passport.complex?.name||subjectId;
    if(scope==="BUILDING")return (passport.buildings||[]).find(item=>item.id===subjectId)?.name||subjectId;
    if(scope==="LOT")return (passport.lots||[]).find(item=>item.id===subjectId)?.unitReference||subjectId;
    return subjectId;
   };
   const characteristicById=new Map(p.characteristics.map(item=>[item.id,item]));
   const facts=p.characteristics.map(x=>'<li><strong>'+esc(x.value)+'</strong> · '+esc(marketingCategoryLabels[x.category]||x.category)+' · '+esc(marketingScopeLabels[x.scope]||x.scope)+' · '+esc(subjectLabel(x.scope,x.subjectId))+'<br><span class="photo-feedback">'+esc(x.factKey)+' · источник: '+esc(x.sourceTitle)+' · ID факта: '+esc(x.sourceFactId)+'</span></li>').join("");
   const advantages=p.advantages.map(x=>{
    const evidence=(x.supportingCharacteristicIds||[]).map(id=>characteristicById.get(id)).filter(Boolean).map(item=>item.factKey+": "+String(item.value)+" ("+marketingScopeLabels[item.scope]+": "+subjectLabel(item.scope,item.subjectId)+")");
    const fallback=(x.supportingFactIds||[]).filter(id=>!(x.supportingCharacteristicIds||[]).some(characteristicId=>characteristicById.get(characteristicId)?.sourceFactId===id));
    const evidenceLabel=[...evidence,...fallback.map(id=>"ID факта "+id)].join("; ");
    return '<article class="photo-card"><strong>'+esc(x.title)+'</strong><p>'+esc(x.explanation)+'</p><p>'+esc(x.buyerRelevance)+'</p><p class="photo-feedback">Кому может быть важно: '+esc(x.useCases.map(a=>marketingAudienceLabels[a]||a).join(", "))+' · основания: '+esc(evidenceLabel||"не указаны")+' · '+(x.strength==="DIRECT"?"прямое следствие":"контекстная интерпретация")+'</p></article>';
   }).join("");
   const positioning=p.positioning.map(x=>'<article class="photo-card"><strong>'+esc(x.title)+'</strong><p>'+esc(x.valueProposition)+'</p><p class="photo-feedback">Аудитория: '+esc(marketingAudienceLabels[x.audience]||x.audience)+' · преимущества: '+esc(x.supportingAdvantageIds.join(", "))+'</p><p class="photo-feedback">'+esc(x.limitations.join(" "))+'</p></article>').join("");
   const usps=p.uspHypotheses.map(x=>'<li><strong>'+esc(x.statement)+'</strong><br><span class="photo-feedback">'+esc(x.qualification)+'</span></li>').join("");
   const destinations=p.nearbyDestinations.map(x=>'<li>'+esc(x.name)+' · '+esc(x.category)+(x.walkingMinutes!==undefined?' · '+esc(x.walkingMinutes)+' мин пешком':x.walkingDistanceMeters!==undefined?' · '+esc(x.walkingDistanceMeters)+' м пешком':' · расстояние не указано')+'</li>').join("");
   const diagnostics=p.diagnostics.map(x=>'<li>'+esc(x.message)+'</li>').join("");
   content.innerHTML='<p><strong>'+esc(p.complexName)+' · '+esc(p.city)+'</strong><br>'+esc(p.productSummary)+'</p><div class="photo-card"><strong>1. Исходные характеристики · '+p.characteristics.length+'</strong><p class="photo-feedback">Для каждого значения показаны уровень паспорта и конкретный корпус или квартира, к которым оно относится.</p><ul>'+facts+'</ul></div><div class="photo-card"><strong>2. Практические преимущества · '+p.advantages.length+'</strong>'+(advantages||'<p>Пока нет выведенных преимуществ.</p>')+'</div><div class="photo-card"><strong>3. Направления позиционирования</strong>'+(positioning||'<p>Недостаточно оснований.</p>')+'</div><div class="photo-card"><strong>4. Гипотезы УТП</strong>'+(usps?'<ul>'+usps+'</ul>':'<p>Пока нет обоснованных гипотез.</p>')+'</div><div class="photo-card"><strong>5. Объекты окружения</strong>'+(destinations?'<ul>'+destinations+'</ul>':'<p>Данные пока не добавлены.</p>')+'</div>'+(diagnostics?'<div class="photo-card"><strong>Что ещё требуется</strong><ul>'+diagnostics+'</ul></div>':'');
   status.textContent="Профиль построен из версии паспорта v"+p.passportVersion+". Аналитический результат, не отдельный источник фактов.";
  }catch(error){
   if(requestSequence===passportMarketingProfileRequestSequence&&passportWorkspaceState?.passportId===state.passportId&&passportWorkspaceState?.version===state.version){
    status.textContent=error instanceof Error?error.message:"Не удалось построить профиль.";
   }
  }finally{
   if(requestSequence===passportMarketingProfileRequestSequence&&passportWorkspaceState?.passportId===state.passportId&&passportWorkspaceState?.version===state.version)button.disabled=false;
  }
 }
 document.getElementById("passport-marketing-profile-refresh").addEventListener("click",passportRefreshMarketingProfile);
function passportSubjectsForScope(scope){
 if(!passportWorkspaceState)return [];
 const p=passportWorkspaceState.passport;
 if(scope==="COMPLEX")return [{id:p.complex.id,label:p.complex.name||p.complex.id}];
 if(scope==="BUILDING")return (p.buildings||[]).map(item=>({id:item.id,label:item.name||item.id}));
 if(scope==="LOT")return (p.lots||[]).map(item=>({id:item.id,label:item.unitReference||item.name||item.id}));
 return [];
}
function passportRenderDocxArtifactOptions(selectedArtifactId){
 const select=document.getElementById("passport-docx-artifact");
 const artifacts=(passportWorkspaceState?.passport?.artifacts||[]).filter(item=>item.mediaType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"||item.mediaType==="application/rtf"||item.mediaType==="text/rtf");
 select.innerHTML=artifacts.map((item,index)=>'<option value="'+esc(item.id)+'">Документ '+(index+1)+' · '+esc(item.capturedAt||item.id.slice(0,8))+'</option>').join("")||'<option value="">Нет загруженных документов</option>';
 select.disabled=artifacts.length===0;
 const selected=artifacts.find(item=>item.id===selectedArtifactId)?.id||artifacts[0]?.id||"";
 select.value=selected;
 passportArtifactId=selected;
 const download=document.getElementById("passport-download-original");
 if(selected)download.href="/api/property-passport/"+encodeURIComponent(passportWorkspaceState.passportId)+"/artifacts/"+encodeURIComponent(selected);
 else download.removeAttribute("href");
}
async function passportLoadStoredDocxExtraction(artifactId){
 if(!passportWorkspaceState||!artifactId)return;
 const requestedPassportId=passportWorkspaceState.passportId,requestedVersion=passportWorkspaceState.version;
 const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/artifacts/"+encodeURIComponent(artifactId)+"/extract",{cache:"no-store"});
 const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось восстановить структуру документа");
 if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==requestedVersion||passportArtifactId!==artifactId)return;
 passportDocumentBlocks=data.extraction.blocks||[];
 passportRenderMappingRows(passportDocumentBlocks);
 document.getElementById("passport-extraction-meta").textContent=(data.extraction.diagnostics?.blockCount||0)+" блоков · "+(data.extraction.diagnostics?.tableCount||0)+" таблиц · "+(data.extraction.diagnostics?.cellCount||0)+" ячеек · "+data.fileName;
 if(data.extraction.warnings?.length)passportStatus.textContent="Структура восстановлена. Замечания парсера: "+data.extraction.warnings.join(" · ");
}
document.getElementById("passport-docx-artifact").addEventListener("change",async event=>{
 const artifactId=event.target.value;
 passportArtifactId=artifactId;
 passportMappingRows.innerHTML="";
 passportMapButton.disabled=true;
 try{await passportLoadStoredDocxExtraction(artifactId);if(artifactId)passportStatus.textContent="Структура сохранённого документа восстановлена. Можно сопоставить новые фрагменты.";}
 catch(error){passportStatus.textContent=error instanceof Error?error.message:"Не удалось восстановить документ";}
});
function passportRenderMappingRows(blocks){
 const items=buildDocxPassportMappingItems(blocks||[]);
 passportDocumentBlocks=items;
 passportRenderDocxTargetOptions();
 const choices=passportFactChoices.flatMap(choice=>passportSubjectsForScope(choice.scope).map(subject=>({value:choice.value+"|"+subject.id,label:choice.label+" — "+subject.label})));
 const suggestionCounts=new Map();
 items.forEach(item=>{if(item.suggestion){const key=item.suggestion.scope+"|"+item.suggestion.fieldKey;suggestionCounts.set(key,(suggestionCounts.get(key)||0)+1);}});
 passportMappingRows.innerHTML=items.map((item,index)=>{
  const suggestion=item.suggestion;
  const matchingSubjects=suggestion?passportSubjectsForScope(suggestion.scope):[];
  const suggestionIsUnique=suggestion&&suggestionCounts.get(suggestion.scope+"|"+suggestion.fieldKey)===1;
  const suggestedChoice=suggestionIsUnique&&matchingSubjects.length===1?choices.find(choice=>choice.value===suggestion.scope+"|"+suggestion.fieldKey+"|"+matchingSubjects[0].id):undefined;
  const suggestionNote=suggestion?'<p class="hint">Предложение системы по подписи «'+esc(item.context)+'»: '+esc(suggestion.label)+'. '+(item.statusContext?'Статус источника: '+esc(item.statusContext)+'. ':"")+(suggestedChoice?"Проверьте выбранное сопоставление перед сохранением.":"Выберите точный корпус или квартиру — система не угадывает объект.")+'</p>':(item.context?'<p class="hint">Подпись строки: '+esc(item.context)+'</p>':"");
  const mappingControl=(item.isLabelCell||item.isUnitCell||item.isStatusCell)?'<p class="hint">'+(item.isUnitCell?'Единица измерения — контекст значения.':item.isStatusCell?'Статус источника — контекст, не факт.':'Подпись поля — только контекст, сопоставлять нужно значение.')+'</p>':'<select class="field" data-passport-mapping="'+index+'" data-locator="'+esc(item.locator)+'" data-unit="'+esc(item.unit||"")+'" data-unit-field-key="'+esc(item.suggestion?.fieldKey||"")+'"><option value="">Не сопоставлять</option>'+choices.map(choice=>'<option value="'+esc(choice.value)+'" '+(suggestedChoice?.value===choice.value?"selected":"")+'>'+esc(choice.label)+'</option>').join("")+'</select>';
  return '<article class="result"><div class="result-top"><span class="angle">'+esc(item.kind)+'</span><span class="muted">'+esc(item.locator)+'</span></div>'+suggestionNote+'<p style="white-space:pre-wrap">'+esc(item.text)+'</p>'+mappingControl+'</article>';
 }).join("")||'<p class="muted">В документе не найдено текстовых фрагментов для сопоставления.</p>';
 passportMapButton.disabled=items.length===0||choices.length===0;
 const complexId=passportWorkspaceState?.passport?.complex?.id;
 const complexAutoMappings=complexId?buildDocxPassportComplexAutoMappings(items,complexId):[];
 if(complexId&&complexAutoMappings.length>0){
  const target=document.getElementById("passport-docx-target-subject");
  target.value="COMPLEX|"+complexId;
  passportApplyDocxTarget("COMPLEX",complexId);
 }
}
function passportApplyDocxTarget(scope,subjectId){
 if(!["COMPLEX","BUILDING","LOT"].includes(scope)||!subjectId)return;
 const mappings=scope==="COMPLEX"
  ?buildDocxPassportComplexAutoMappings(passportDocumentBlocks,subjectId)
  :buildDocxPassportSuggestedMappings(passportDocumentBlocks,{scope,subjectId});
 const byLocator=new Map(mappings.map(item=>[item.locator,item]));
 let applied=0;
 passportMappingRows.querySelectorAll("[data-passport-mapping]").forEach(select=>{
  const mapping=byLocator.get(select.dataset.locator);
  if(!mapping)return;
  const value=mapping.scope+"|"+mapping.fieldKey+"|"+mapping.subjectId;
  if([...select.options].some(option=>option.value===value)){select.value=value;applied++;}
 });
 passportStatus.textContent=scope==="COMPLEX"
  ?"Автоматически подготовлено сопоставлений полей ЖК: "+applied+". Проверьте значения и сохраните кандидатов."
  :"Автоматически заполнено сопоставлений: "+applied+". Проверьте значения и сохраните кандидатов.";
}
function passportRenderDocxTargetOptions(){
 const select=document.getElementById("passport-docx-target-subject");
 const p=passportWorkspaceState?.passport;
 const subjects=p?[{scope:"COMPLEX",id:p.complex.id,label:"ЖК · "+(p.complex.name||p.complex.id)},...(p.buildings||[]).map(item=>({scope:"BUILDING",id:item.id,label:"Корпус · "+(item.name||item.id)})),...(p.lots||[]).map(item=>({scope:"LOT",id:item.id,label:"Квартира · "+(item.unitReference||item.name||item.id)}))]:[];
 select.innerHTML='<option value="">Выберите точный объект</option>'+subjects.map(item=>'<option value="'+esc(item.scope+"|"+item.id)+'">'+esc(item.label)+'</option>').join("");
 select.disabled=subjects.length===0;
}
document.getElementById("passport-docx-target-subject").addEventListener("change",()=>{
 const target=document.getElementById("passport-docx-target-subject").value;
 const [scope,subjectId]=target.split("|");
 passportApplyDocxTarget(scope,subjectId);
});
function passportRenderSubjectOptions(preferredBuildingId){
 if(!passportWorkspaceState)return;
 const select=document.getElementById("passport-subject-building");
 const buildings=passportWorkspaceState.passport?.buildings||[];
 const preferred=preferredBuildingId||select.value;
 select.innerHTML=buildings.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.name||item.id)+'</option>').join("")+'<option value="__NEW__">＋ Новый корпус</option>';
 if(preferred&&buildings.some(item=>item.id===preferred))select.value=preferred;
 else if(!buildings.length)select.value="__NEW__";
 else select.value=buildings[0].id;
 document.getElementById("passport-subject-new-building-field").hidden=select.value!=="__NEW__";
}
document.getElementById("passport-subject-building").addEventListener("change",()=>{
 document.getElementById("passport-subject-new-building-field").hidden=document.getElementById("passport-subject-building").value!=="__NEW__";
});
document.getElementById("passport-subject-add").addEventListener("click",async()=>{
 if(!passportWorkspaceState)return;
 const select=document.getElementById("passport-subject-building");
 const buildingId=select.value==="__NEW__"?undefined:select.value;
 const buildingName=select.value==="__NEW__"?document.getElementById("passport-subject-new-building").value.trim():undefined;
 const lotReference=document.getElementById("passport-subject-lot-reference").value.trim();
 const status=document.getElementById("passport-subject-status"),button=document.getElementById("passport-subject-add");
 if(!buildingId&&!buildingName){status.textContent="Укажите название нового корпуса.";return;}
 if(buildingId&&!lotReference){status.textContent="Для существующего корпуса укажите номер новой квартиры.";return;}
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 button.disabled=true;status.textContent="Сохраняем новую структуру паспорта…";
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/subjects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedVersion,...(buildingId?{buildingId}:{}),...(buildingName?{buildingName}:{}),...(lotReference?{lotReference}:{})})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось добавить корпус или квартиру.");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status;
  document.getElementById("passport-subject-new-building").value="";
  document.getElementById("passport-subject-lot-reference").value="";
  passportRenderSubjectOptions(data.buildingId);
  passportRenderApplicability();
  passportRenderManualFactOptions();
  passportRenderCopyLotOptions();
  if(data.lotId){document.getElementById("passport-copy-lot").value=data.lotId;passportUpdateGenerateAvailability();}
  if(passportArtifactId)await passportLoadStoredDocxExtraction(passportArtifactId);
  await passportRefreshVersions();await passportRefreshFactRegistry();
  status.textContent=data.note||("Структура сохранена в версии v"+data.version.version+".");
  passportStatus.textContent=status.textContent;
 }catch(error){
  if(passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion)status.textContent=error instanceof Error?error.message:"Не удалось добавить корпус или квартиру.";
 }finally{button.disabled=false;}
});
function passportUpdateGenerateAvailability(){
 const lot=document.getElementById("passport-copy-lot").value;
 const stage=document.getElementById("passport-copy-stage").value;
 document.getElementById("passport-copy-generate").disabled=!passportWorkspaceState||!lot||!stage;
}

function passportInvalidateGeneratedDraftForSelectionChange(){
 passportGenerationRequestSequence++;
 const results=document.getElementById("passport-copy-results");
 const status=document.getElementById("passport-copy-status");
 const hadGeneratedOutput=results.childElementCount>0;
 const wasGenerating=status.textContent==="Готовим основной черновик…";
 results.innerHTML="";
 if(hadGeneratedOutput||wasGenerating){
  status.textContent="Параметры изменены. Предыдущий результат скрыт; создайте новый черновик.";
 }else{
  status.textContent="";
 }
 passportUpdateGenerateAvailability();
}
function passportRenderCopyLotOptions(resetSelection=false){
 const select=document.getElementById("passport-copy-lot");
 const previous=select.value;
 const lots=passportWorkspaceState?.passport?.lots||[];
 const buildingsById=new Map((passportWorkspaceState?.passport?.buildings||[]).map(building=>[building.id,building]));
 select.innerHTML='<option value="">Выберите квартиру</option>'+(lots.map(lot=>{const building=buildingsById.get(lot.buildingId);const label=building?building.name+" — "+(lot.unitReference||lot.id):(lot.unitReference||lot.id);return '<option value="'+esc(lot.id)+'">'+esc(label)+'</option>';}).join("")||'<option value="" disabled>В паспорте нет квартир</option>');
 if(!resetSelection&&lots.some(lot=>lot.id===previous))select.value=previous;
 else if(lots.length===1)select.value=lots[0].id;
 else select.value="";
 passportUpdateGenerateAvailability();
 const batchButton=document.getElementById("passport-copy-generate-batch");
 if(batchButton)batchButton.disabled=!lots.length||lots.length>500;
}
function passportRenderNewBuildAcceptance(report,angleReport){
 if(!report&&!angleReport)return "";
 const labels={HOOK:"Первый экран",BUYER_PAIN:"Потребность покупателя",JTBD:"Задача покупки",LEAD_MAGNET:"Лид-магнит",COMPLIANCE:"Достоверность и правила"};
 const criteria=(report?.criteria||[]).map(item=>{
  const checks=(report.checks||[]).filter(check=>check.criterion===item.key);
  return '<li><strong>'+esc(labels[item.key]||item.key)+': '+esc(String(item.score))+'/'+esc(String(item.maximumScore))+'</strong>'+
   (checks.length?'<ul>'+checks.map(check=>'<li>'+(check.passed?'✓ ':'! ')+esc(check.id)+(check.evidence?.length?' · '+esc(check.evidence.join(", ")):"")+(check.passed?'':'<br>'+esc(check.failure||"Требуется доработка"))+'</li>').join("")+'</ul>':"")+'</li>';
 }).join("");
 const blockers=(report?.hardBlockers||[]).map(item=>'<li>'+esc(item)+'</li>').join("");
 const questions=(report?.managerQuestions||[]).map(item=>'<li>'+esc(item)+'</li>').join("");
 const hasGuidance=!!(report&&(report.hardBlockers?.length||report.managerQuestions?.length||report.checks?.some(check=>!check.passed))||angleReport?.checks?.some(check=>!check.passed));
 const statusLabels={READY:"готово",NOT_READY:"требует доработки",NEEDS_DATA:"нужны данные"};
 return '<details data-new-build-acceptance style="margin-top:10px"'+(hasGuidance?' open':"")+'><summary>'+(report?'Редакторская готовность: '+esc(statusLabels[report.status]||report.status)+' · '+esc(String(report.score))+'/10':'Подсказки по углу продажи')+'</summary>'+
  (criteria?'<p><strong>Критерии</strong></p><ul>'+criteria+'</ul>':'')+
  (blockers?'<p><strong>Что можно улучшить</strong></p><ul>'+blockers+'</ul>':'')+
  (questions?'<p><strong>Что уточнить</strong></p><ul>'+questions+'</ul>':'')+
  (angleReport?'<p><strong>Соответствие углу продажи: '+esc(angleReport.angle)+'</strong></p>'+(angleReport.checks||[]).map(check=>'<p>'+(check.passed?'✓ ':'! ')+esc(check.id)+' — '+(check.evidence||[]).map(esc).join(', ')+(check.passed?'':'<br>'+esc(check.failure||'Требуется проверка'))+'</p>').join('')+'<p class="muted">'+esc(angleReport.limitation||'')+'</p>':'')+
  '<p class="muted">Эта оценка помогает улучшить текст, но не заменяет строгую проверку фактов, категории и XML перед экспортом. Сохранение черновика не означает готовность к публикации.</p></details>';
}
function passportRenderCopyVariant(variant,saved,context={}){
 const strategy=variant.strategyMap||{};
 const facts=variant.usedFacts||[];
 const supportKeys=strategy.supportingFactKeys||[];
 const supportingFacts=supportKeys.map(key=>{
  const fact=facts.find(item=>String(item.claim||"").startsWith(key+"="));
  return '<li><strong>'+esc(key)+'</strong>'+(fact?': '+esc(fact.claim)+' <span class="muted">· '+esc(fact.provenance?.source||"источник не указан")+' · '+esc(fact.provenance?.sourceRecordId||fact.provenance?.evidenceReference||"ссылка на источник не указана")+'</span>':': факт не найден среди использованных подтверждённых фактов')+'</li>';
 }).join("");
 const issues=variant.critique?.issues||[];

 const issueSummary=issues.length
  ?'<p class="hint" data-editorial-issue-summary><strong>Найдено редакторских замечаний: '+issues.length+'.</strong> Ниже раскрыты причина и конкретное предлагаемое исправление. Это подсказки, не запрет на сохранение или экспорт.</p>'
  :'<p class="hint" data-editorial-issue-summary>Редактор не нашёл замечаний в этой проверке. Это не гарантия фактической точности или готовности к публикации.</p>';
 return '<article class="result" data-export-saved-title="'+esc(variant.title)+'" data-export-saved-description="'+esc(variant.description)+'" data-version-id="'+esc(variant.id||"")+'" data-angle="'+esc(variant.angle)+'" data-passport-id="'+esc(context.passportId||"")+'" data-passport-version="'+esc(context.passportVersion||"")+'" data-selected-lot-id="'+esc(context.selectedLotId||"")+'" data-construction-stage="'+esc(context.constructionStage||"")+'">'+
  '<div class="field"><label>Заголовок</label><input data-passport-edit-title maxlength="200" value="'+esc(variant.title)+'"></div>'+
  '<div class="field"><label>Описание</label><textarea data-passport-edit-description maxlength="20000" rows="8">'+esc(variant.description)+'</textarea></div>'+
  '<button class="copy" type="button" data-passport-edit-save>Сохранить новую версию</button><button class="copy" type="button" data-passport-edit-review>Проверить сохранённую версию</button><p class="hint" data-passport-edit-review-status>Проверяется сохранённая версия по ID. Несохранённые изменения в полях не учитываются.</p><div data-passport-edit-review-result></div>'+
  '<p class="hint" data-version-export-status>Версия: '+esc(variant.id||"не сохранена")+'</p>'+
  '<div class="result-actions" style="margin-top:10px"><button class="copy" type="button" data-copy-passport="title">Скопировать заголовок</button><button class="copy" type="button" data-copy-passport="description">Скопировать описание</button><button class="copy" type="button" data-copy-passport="all">Скопировать всё для Avito</button><button class="copy" type="button" data-export-docx>Скачать DOCX</button>'+'</div>'+
  '<details class="facts"><summary>Характеристики для Avito ('+(context.displayedCharacteristics||[]).length+')</summary><ul data-structured-values>'+(context.displayedCharacteristics||[]).map(value=>'<li>'+esc(value)+'</li>').join("")+'</ul></details>'+
  '<p class="hint" data-passport-edit-status>Изменения можно сохранить отдельной версией в любой момент.</p>'+
  '<details style="margin-top:10px"><summary>Логика подачи и аргументы</summary><section><h4>Аргумент для покупателя</h4><p>'+esc(strategy.primaryArgument||"Не задано в стратегии исходного черновика.")+'</p>'+
  '<p><strong>Задача покупателя:</strong> '+esc(strategy.buyerNeed||"не указана")+'</p>'+
  '<p><strong>Возражение:</strong> '+esc(strategy.objectionAddressed||"не выбрано")+'</p>'+
  '<p><strong>Логика подачи:</strong> '+esc(strategy.narrativeLogic||"не описана")+'</p>'+
  (supportingFacts?'<p><strong>Факты, на которых держится аргумент:</strong></p><ul>'+supportingFacts+'</ul>':'<p><strong>Факты, на которых держится аргумент:</strong> не указаны в исходной стратегии.</p>')+'</section></details>'+
  '<div data-passport-edit-issue-summary>'+issueSummary+'</div>'+
  '<details><summary>Все использованные факты и источники ('+facts.length+')</summary>'+
  facts.map(item=>'<p class="muted">'+esc(item.claim)+' · '+esc(item.provenance?.source||"источник не указан")+' · '+esc(item.provenance?.sourceRecordId||item.provenance?.evidenceReference||"ссылка на источник не указана")+'</p>').join("")+'</details>'+
  '<details'+(issues.length?' open':"")+'><summary>Редакторские замечания и способы исправления ('+issues.length+')</summary><ul class="issues">'+renderCriticIssues(variant.critique,saved)+'</ul></details>'+
  passportRenderNewBuildAcceptance(variant.newBuildAcceptance,variant.critique?.angleConformance)+

  '</article>';
}
async function passportGenerateFromSelectedLot(){
 const status=document.getElementById("passport-copy-status"),results=document.getElementById("passport-copy-results");
 if(!passportWorkspaceState){status.textContent="Сначала откройте паспорт.";return;}
 const selectedLotId=document.getElementById("passport-copy-lot").value;
 if(!selectedLotId){status.textContent="Выберите квартиру.";return;}
 const requestedConstructionStage=document.getElementById("passport-copy-stage").value;
 if(!requestedConstructionStage){status.textContent="Выберите стадию строительства или укажите «Не подтверждена».";return;}
 const requestedPassportId=passportWorkspaceState.passportId;
 const requestedPassportVersion=passportWorkspaceState.version;
 const requestSequence=++passportGenerationRequestSequence;
 const button=document.getElementById("passport-copy-generate");button.disabled=true;status.textContent="Готовим основной черновик…";results.innerHTML="";
 try{
  const response=await fetch("/api/property-passport/draft",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
   passportId:requestedPassportId,expectedPassportVersion:requestedPassportVersion,selectedLotId,
   constructionStage:requestedConstructionStage,
   audience:document.getElementById("passport-copy-audience").value.trim(),
   buyerAudienceContext:document.getElementById("passport-copy-buyer-context").value.trim(),
   buyerPrimaryGoal:document.getElementById("passport-copy-buyer-goal").value.trim(),
   buyerHardRequirements:document.getElementById("passport-copy-buyer-hard").value,
   buyerPreferences:document.getElementById("passport-copy-buyer-preferences").value,
   buyerConcerns:document.getElementById("passport-copy-buyer-concerns").value,
   buyerSituation:document.getElementById("passport-copy-buyer-situation").value,
   buyerTrigger:document.getElementById("passport-copy-buyer-trigger").value,
   buyerFinancialContext:document.getElementById("passport-copy-buyer-financial").value,
   buyerDecisionProgress:document.getElementById("passport-copy-buyer-progress").value,
   buyerDecisionCriteria:document.getElementById("passport-copy-buyer-criteria").value,
   buyerAlternativesConsidered:document.getElementById("passport-copy-buyer-alternatives").value,
   buyerReportedStatements:document.getElementById("passport-copy-buyer-reported").value,
   buyerObservedActions:document.getElementById("passport-copy-buyer-observed").value,
   buyerInferences:document.getElementById("passport-copy-buyer-inferences").value,
   buyerHypotheses:document.getElementById("passport-copy-buyer-hypotheses").value,
   buyerEvidenceSource:document.getElementById("passport-copy-buyer-evidence-source").value,
   buyerEvidenceCapturedAt:document.getElementById("passport-copy-buyer-evidence-date").value
  })});
  const data=await response.json();
  if(requestSequence!==passportGenerationRequestSequence||passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==requestedPassportVersion||document.getElementById("passport-copy-lot").value!==selectedLotId||document.getElementById("passport-copy-stage").value!==requestedConstructionStage)return;
  if(!response.ok){
   status.textContent=data.error||"Не удалось создать черновик.";
   results.innerHTML=(data.issues||[]).map(issue=>'<article class="result"><strong>'+esc(issue.code)+'</strong><p>'+esc(issue.message)+'</p></article>').join("");
   return;
  }
  status.textContent="Основной черновик создан · паспорт v"+data.passportVersion+" · сохранено: "+(data.saved?"да":"нет")+". Дополнительные варианты доступны по желанию.";
  const issueCards=(data.issues||[]).map(issue=>'<article class="result"><strong>'+esc(issue.severity)+' · '+esc(issue.code)+'</strong><p>'+esc(issue.message)+'</p></article>').join("");
  const structured=data.displayedCharacteristics||[];
  const renderVariant=variant=>passportRenderCopyVariant(variant,data.saved,{passportId:data.passportId,passportVersion:data.passportVersion,selectedLotId:data.selectedLotId,constructionStage:data.constructionStage,displayedCharacteristics:data.displayedCharacteristics||[]});
  const variants=data.variants||[];
  const primaryVersionId=variants[0]?.id||"";
  const structuredCard='<article class="result" data-structured-characteristics data-version-id="'+esc(primaryVersionId)+'" data-selected-lot-id="'+esc(data.selectedLotId)+'" data-passport-id="'+esc(data.passportId)+'" data-passport-version="'+esc(data.passportVersion)+'"><h3>Характеристики для Avito</h3><p class="hint">Эти значения получены из подтверждённых фактов выбранной квартиры. Переносите их в структурированные поля объявления, а не дублируйте все значения в описании.</p><ul data-structured-values>'+structured.map(value=>'<li>'+esc(value)+'</li>').join("")+'</ul><button class="copy" type="button" data-copy-passport="structured">Скопировать характеристики</button></article>';
  const primaryVariant=variants.slice(0,1).map(renderVariant).join("");
  const additionalVariants=variants.slice(1).map(renderVariant).join("");
  const issueDetails=issueCards?'<details class="result" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Замечания по исходным данным ('+(data.issues||[]).length+')</summary>'+issueCards+'</details>':"";
  results.innerHTML=structuredCard+(primaryVariant?'<section><h3>Основной черновик</h3><p class="hint">Система выбрала основной вариант по полноте аргументации и редакторскому качеству. Это не прогноз конверсии. Дополнительные варианты не нужно сравнивать вручную.</p>'+primaryVariant+'</section>':"")+issueDetails+(additionalVariants?'<details class="result" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">Дополнительные редакционные варианты — необязательно ('+(variants.length-1)+')</summary>'+additionalVariants+'</details>':"");
 wireCriticFeedback(results);
 }catch(error){if(requestSequence===passportGenerationRequestSequence&&passportWorkspaceState?.passportId===requestedPassportId)status.textContent=error.message||"Не удалось создать объявление.";}
 finally{if(requestSequence===passportGenerationRequestSequence)passportUpdateGenerateAvailability();}
}

async function passportLoadBatchResults(batchId,offset=0){
 const status=document.getElementById("passport-copy-status"),results=document.getElementById("passport-copy-results");
 try{
  const response=await fetch("/api/property-passport/batch-draft/"+encodeURIComponent(batchId)+"/results?offset="+offset+"&limit=20",{cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить готовые объявления.");
  const lots=passportWorkspaceState?.passport?.lots||[];
  const buildings=new Map((passportWorkspaceState?.passport?.buildings||[]).map(item=>[item.id,item]));
  const pages=Math.max(1,Math.ceil(data.totalCount/data.limit));
  const currentPage=Math.floor(data.offset/data.limit);
  const similarityReview=data.seriesTextReview;
  const similarityPairs=similarityReview?.possibleDuplicatePairs||[];
  const similaritySummary=similarityReview
   ?'<article class="result"><strong>Проверка сходства объявлений партии · '+esc(similarityReview.status)+'</strong><p class="hint">Сравнено основных объявлений: '+esc(similarityReview.comparedDraftCount)+' · лотов: '+esc(similarityReview.comparedLotCount)+'. Проверка охватывает всю партию, а не только открытую страницу.</p>'
    +(similarityPairs.length?similarityPairs.map(pair=>'<p class="hint"><strong>'+esc(pair.firstLotId)+' ↔ '+esc(pair.secondLotId)+'</strong> · совпадение фрагментов: '+esc(Math.round(pair.overlapRatio*100))+'% · общих фраз: '+esc(pair.sharedPhraseCount)+'<br>'+esc(pair.sharedPhrases.join(' · '))+'</p>').join(''):'')
    +'<p class="hint">'+esc(similarityReview.explanation)+' '+esc(similarityReview.limitation)+'</p></article>'
   :"";
  const cards=(data.results||[]).map(item=>{
   const lot=lots.find(value=>value.id===item.lotId);
   const building=lot?buildings.get(lot.buildingId):null;
   const label=[building?.name,lot?.unitReference||item.lotId].filter(Boolean).join(" · ");
   const variants=item.variants||[];
   const context={passportId:data.passportId,passportVersion:data.passportVersion,selectedLotId:item.lotId,constructionStage:data.constructionStage,displayedCharacteristics:variants[0]?.displayedCharacteristics||[]};
   const mapVariant=variant=>({
    id:variant.id,title:variant.title,description:variant.description,angle:variant.angle,
    strategyMap:variant.strategyMap,usedFacts:variant.claims||[],
    newBuildAcceptance:variant.newBuildAcceptance
   });
   const structured=context.displayedCharacteristics;
   const structuredCard=structured.length
    ?'<article class="result" data-structured-characteristics data-selected-lot-id="'+esc(item.lotId)+'"><h3>Характеристики для Avito</h3><ul data-structured-values>'+structured.map(value=>'<li>'+esc(value)+'</li>').join("")+'</ul><button class="copy" type="button" data-copy-passport="structured">Скопировать характеристики</button></article>'
    :"";
   const primary=variants.slice(0,1).map(variant=>passportRenderCopyVariant(mapVariant(variant),true,context)).join("");
   const additional=variants.slice(1).map(variant=>passportRenderCopyVariant(mapVariant(variant),true,context)).join("");
   const issue=item.error?'<p class="hint">'+esc(item.error)+'</p>':"";
   const similarityIssue=(item.similarityWarnings||[]).length
    ?'<p class="hint">Возможное текстовое совпадение с другим лотом: '+item.similarityWarnings.map(pair=>esc(pair.firstLotId===item.lotId?pair.secondLotId:pair.firstLotId)).join(", ")+'. Требуется редакторская проверка; автоматической блокировки нет.</p>'
    :"";
   const resultContent=variants.length
    ?structuredCard+'<h4>Основной черновик</h4>'+primary+(additional?'<details class="result"><summary>Дополнительные редакционные варианты ('+(variants.length-1)+')</summary>'+additional+'</details>':"")
    :'<p class="hint">'+esc(item.status==="BLOCKED"?"Генерация остановлена: требуется устранить замечания к исходным данным.":item.status==="FAILED"?"Не удалось подготовить объявление.":"Результат пока не сохранён.")+'</p>';
   return '<section class="result" style="margin:14px 0"><div class="result-top"><strong>'+esc(label)+'</strong><span class="verdict">'+esc(item.status)+'</span></div>'+issue+similarityIssue+resultContent+'</section>';
  }).join("");
  const pager='<div class="result-actions" style="display:flex;align-items:center;justify-content:space-between;margin:16px 0"><button class="copy" type="button" data-batch-page="'+Math.max(0,data.offset-data.limit)+'" data-batch-id="'+esc(batchId)+'" '+(currentPage===0?"disabled":"")+'>Назад</button><span class="hint">Страница '+(currentPage+1)+' из '+pages+' · квартир: '+data.totalCount+'</span><button class="copy" type="button" data-batch-page="'+(data.offset+data.limit)+'" data-batch-id="'+esc(batchId)+'" '+(currentPage+1>=pages?"disabled":"")+'>Далее</button></div>';
  const exportAction='<div class="result-actions" style="align-items:center;margin:14px 0"><button class="copy" type="button" data-batch-refresh data-batch-id="'+esc(batchId)+'">Обновить результаты партии</button><button class="copy" type="button" data-batch-export data-batch-id="'+esc(batchId)+'">Скачать CSV черновиков</button><span class="hint" data-batch-export-status>Выгружаются все сохранённые основные черновики. Редакторские замечания сохраняются в отдельной колонке и не блокируют экспорт.</span></div>'+
   '<section class="result" data-batch-xml-tools data-batch-id="'+esc(batchId)+'"><h3>XML предпросмотр для Avito</h3><p class="hint">Выберите точную категорию. XML появится только если все квартиры партии пройдут проверку. Файл не загружается и не публикуется.</p><button class="copy" type="button" data-batch-xml-load-category>Загрузить категории Avito</button><div data-batch-xml-category-path style="margin-top:10px"></div><button class="copy" type="button" data-batch-xml-preview disabled>Проверить и скачать XML</button><p class="hint" data-batch-xml-status>XML предпросмотр доступен после завершения генерации.</p><pre data-batch-xml-details style="white-space:pre-wrap"></pre></section>';
  results.innerHTML=similaritySummary+exportAction+(cards||'<p class="hint">На этой странице пока нет результатов.</p>');
  if(data.totalCount>data.limit)results.insertAdjacentHTML("beforeend",pager);
  wireCriticFeedback(results);
  const xmlTools=results.querySelector("[data-batch-xml-tools]");
  if(xmlTools&&passportBatchXmlCategoryPaths.has(batchId))void passportLoadBatchXmlCategories(xmlTools);
 }catch(error){
  status.textContent=error instanceof Error?error.message:"Не удалось загрузить результаты партии.";
 }
}
async function passportGenerateBatch(lotIdsOverride){
 const status=document.getElementById("passport-copy-status"),results=document.getElementById("passport-copy-results");
 if(!passportWorkspaceState){status.textContent="Сначала откройте паспорт.";return;}
 const lots=passportWorkspaceState.passport?.lots||[];
 const availableLotIds=new Set(lots.map(lot=>lot.id).filter(Boolean));
 const selectedLotIds=Array.isArray(lotIdsOverride)
  ?[...new Set(lotIdsOverride.filter(id=>typeof id==="string"&&availableLotIds.has(id)))]
  :lots.map(lot=>lot.id).filter(Boolean);
 if(Array.isArray(lotIdsOverride)&&(passportWorkspaceState.version!==passportPendingChangedLotIdsVersion||passportWorkspaceState.passportId!==passportPendingChangedLotIdsPassportId)){status.textContent="Паспорт изменился после импорта. Повторно загрузите реестр перед выборочной регенерацией.";return;}
 if(Array.isArray(lotIdsOverride)&&selectedLotIds.length!==lotIdsOverride.length){status.textContent="Список изменившихся квартир устарел. Повторно загрузите реестр.";return;}
 if(!selectedLotIds.length||selectedLotIds.length>500){status.textContent="Для генерации выберите от 1 до 500 квартир.";return;}
 const constructionStage=document.getElementById("passport-copy-stage").value;
 if(!constructionStage){status.textContent="Выберите стадию строительства для всей партии.";return;}
 const selectionLabel=Array.isArray(lotIdsOverride)?"изменившихся квартир":"квартир";
 if(!window.confirm("Запустить генерацию для "+selectedLotIds.length+" "+selectionLabel+"? Каждая квартира будет обработана отдельно, с использованием её фактов и выбранной версии паспорта."))return;
 const requestedPassportId=passportWorkspaceState.passportId,expectedPassportVersion=passportWorkspaceState.version;
 const requestSequence=++passportGenerationRequestSequence;
 const button=document.getElementById("passport-copy-generate-batch");
 button.disabled=true;document.getElementById("passport-copy-generate").disabled=true;
 results.innerHTML="";status.textContent="Создаём партию массовой генерации…";
 const payload={
  passportId:requestedPassportId,expectedPassportVersion,selectedLotIds,constructionStage,
  audience:document.getElementById("passport-copy-audience").value.trim(),
  buyerAudienceContext:document.getElementById("passport-copy-buyer-context").value.trim(),
  buyerPrimaryGoal:document.getElementById("passport-copy-buyer-goal").value.trim(),
  buyerHardRequirements:document.getElementById("passport-copy-buyer-hard").value,
  buyerPreferences:document.getElementById("passport-copy-buyer-preferences").value,
  buyerConcerns:document.getElementById("passport-copy-buyer-concerns").value,
  buyerSituation:document.getElementById("passport-copy-buyer-situation").value,
  buyerTrigger:document.getElementById("passport-copy-buyer-trigger").value,
  buyerFinancialContext:document.getElementById("passport-copy-buyer-financial").value,
  buyerDecisionProgress:document.getElementById("passport-copy-buyer-progress").value,
  buyerDecisionCriteria:document.getElementById("passport-copy-buyer-criteria").value,
  buyerAlternativesConsidered:document.getElementById("passport-copy-buyer-alternatives").value,
  buyerReportedStatements:document.getElementById("passport-copy-buyer-reported").value,
  buyerObservedActions:document.getElementById("passport-copy-buyer-observed").value,
  buyerInferences:document.getElementById("passport-copy-buyer-inferences").value,
  buyerHypotheses:document.getElementById("passport-copy-buyer-hypotheses").value,
  buyerEvidenceSource:document.getElementById("passport-copy-buyer-evidence-source").value,
  buyerEvidenceCapturedAt:document.getElementById("passport-copy-buyer-evidence-date").value
 };
 try{
  const start=await fetch("/api/property-passport/batch-draft",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
  const started=await start.json();
  if(!start.ok)throw new Error(started.error||"Не удалось запустить массовую генерацию.");
  const batchId=started.batchId;passportPersistLastBatch(batchId,requestedPassportId,expectedPassportVersion);
  status.textContent="Партия запущена · "+selectedLotIds.length+" квартир · паспорт v"+expectedPassportVersion;
  let terminal=null,pollCycles=0;
  while(requestSequence===passportGenerationRequestSequence&&passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedPassportVersion){
   const response=await fetch("/api/property-passport/batch-draft/"+encodeURIComponent(batchId),{cache:"no-store"});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось получить состояние партии.");
   const counts=data.counts||{};
   const done=(counts.GENERATED||0)+(counts.BLOCKED||0)+(counts.FAILED||0);
   status.textContent="Массовая генерация · "+done+" из "+data.uniqueCount+" обработано · готово "+(counts.GENERATED||0)+" · заблокировано "+(counts.BLOCKED||0)+" · ошибки "+(counts.FAILED||0)+" · в работе "+(counts.RUNNING||0);
   pollCycles++;
   if(data.status==="RUNNING"&&pollCycles%15===0){
    // Re-submit the same idempotent intent periodically. This restarts work after
    // an application restart once any abandoned worker lease has expired.
    await fetch("/api/property-passport/batch-draft",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(payload)});
   }
   if(["COMPLETED","PARTIAL","FAILED"].includes(data.status)){terminal=data;break;}
   await new Promise(resolve=>setTimeout(resolve,2000));
  }
  if(terminal&&requestSequence===passportGenerationRequestSequence){
   const counts=terminal.counts||{};
   status.textContent="Партия завершена: готово "+(counts.GENERATED||0)+", заблокировано "+(counts.BLOCKED||0)+", ошибок "+(counts.FAILED||0)+". Статус: "+terminal.status+".";
   await passportLoadBatchResults(terminal.batchId,0);
   if(Array.isArray(lotIdsOverride)&&passportPendingChangedLotIdsPassportId===requestedPassportId&&passportPendingChangedLotIdsVersion===expectedPassportVersion&&selectedLotIds.length===passportPendingChangedLotIds.length&&selectedLotIds.every(id=>passportPendingChangedLotIds.includes(id))&&(counts.GENERATED||0)===selectedLotIds.length){
    passportClearPendingChangedLots(requestedPassportId);
    passportRenderPendingChangedLotAction("Все изменившиеся квартиры обработаны. Повторная выборочная генерация не требуется.");
   }
  }
 }catch(error){
  if(requestSequence===passportGenerationRequestSequence)status.textContent=error instanceof Error?error.message:"Ошибка массовой генерации.";
 }finally{
  if(requestSequence===passportGenerationRequestSequence){
   passportUpdateGenerateAvailability();
   const batchButton=document.getElementById("passport-copy-generate-batch");
   batchButton.disabled=!passportWorkspaceState||!(passportWorkspaceState.passport?.lots||[]).length||(passportWorkspaceState.passport?.lots||[]).length>500;
  }
 }
}
function passportFormatValue(value){
 if(value===null||value===undefined)return "—";
 if(typeof value==="string")return value;
 try{return JSON.stringify(value)}catch{return String(value)}
}
function passportSafeSourceUrl(value){
 if(!value)return "";
 try{const parsed=new URL(value);return ["http:","https:"].includes(parsed.protocol)?parsed.href:""}catch{return ""}
}
function passportFactStatusLabel(status){
 const labels={CANDIDATE:"Требует проверки",VERIFIED:"Проверен по источнику",OPERATOR_CONFIRMED:"Подтверждён менеджером",CONFLICTED:"Есть противоречие",STALE:"Устарел",REJECTED:"Отклонён",UNKNOWN:"Не подтверждён"};
 return labels[status]||"Статус требует уточнения";
}
function passportFactStatusClass(status){
 if(status==="VERIFIED"||status==="OPERATOR_CONFIRMED")return "";
 if(status==="CONFLICTED"||status==="STALE"||status==="REJECTED")return " block";
 return " review";
}
function passportScopeLabel(scope){
 const labels={COMPLEX:"ЖК",BUILDING:"Корпус",LOT:"Квартира"};
 return labels[scope]||"Объект";
}
function passportRenderManualFactOptions(){
 if(!passportWorkspaceState)return;
 const keySelect=document.getElementById("passport-manual-fact-key"),subjectSelect=document.getElementById("passport-manual-fact-subject");
 const previous=keySelect.value;
 keySelect.innerHTML=passportFactChoices.map(choice=>'<option value="'+esc(choice.value)+'">'+esc(choice.label)+'</option>').join("");
 if(passportFactChoices.some(choice=>choice.value===previous))keySelect.value=previous;
 const [scope]=keySelect.value.split("|");
 const subjects=passportSubjectsForScope(scope);
 const priorSubject=subjectSelect.value;
 subjectSelect.innerHTML=subjects.map(subject=>'<option value="'+esc(subject.id)+'">'+esc(subject.label)+'</option>').join("");
 if(subjects.some(subject=>subject.id===priorSubject))subjectSelect.value=priorSubject;
}
document.getElementById("passport-manual-fact-key").addEventListener("change",passportRenderManualFactOptions);
document.getElementById("passport-manual-fact-save").addEventListener("click",async()=>{
 if(!passportWorkspaceState)return;
 const [scope,factKey]=document.getElementById("passport-manual-fact-key").value.split("|");
 const subjectId=document.getElementById("passport-manual-fact-subject").value;
 const rawValue=document.getElementById("passport-manual-fact-value").value.trim();
 const unit=document.getElementById("passport-manual-fact-unit").value.trim();
 const rationale=document.getElementById("passport-manual-fact-origin").value.trim();
 const status=document.getElementById("passport-manual-fact-status"),button=document.getElementById("passport-manual-fact-save");
 if(!scope||!factKey||!subjectId||!rawValue||!rationale){status.textContent="Выберите характеристику и объект, заполните значение и укажите его происхождение.";return;}
 const numericValue=/^-?\\d+(?:[.,]\\d+)?$/.test(rawValue)?Number(rawValue.replace(",", ".")):rawValue;
 if(typeof numericValue==="number"&&!Number.isFinite(numericValue)){status.textContent="Проверьте числовое значение.";return;}
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 button.disabled=true;status.textContent="Сохраняем факт в новую версию паспорта…";
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/facts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expectedVersion,scope,factKey,subjectId,value:numericValue,...(unit?{unit}:{}),rationale})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось добавить факт.");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status||"DRAFT";
  document.getElementById("passport-manual-fact-value").value="";
  document.getElementById("passport-manual-fact-unit").value="";
  document.getElementById("passport-manual-fact-origin").value="";
  
  passportRenderReviewCards(data.passport.facts||[]);
  passportRenderApplicability();
  passportRenderManualFactOptions();
  
  await passportRefreshVersions();
  await passportRefreshFactRegistry();
  status.textContent=data.note||"Факт сохранён как кандидат. Подтвердите его отдельно после проверки.";
  passportStatus.textContent="Добавлен кандидат "+factKey+" для выбранного объекта. Создана DRAFT-версия v"+data.version.version+".";
 }catch(error){
  if(passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion)status.textContent=error instanceof Error?error.message:"Не удалось добавить факт.";
 }finally{button.disabled=false;}
});
async function passportRefreshFactRegistry(){
 if(!passportWorkspaceState)return;
 const requestSequence=++passportFactRegistryRequestSequence;
 const requestedPassportId=passportWorkspaceState.passportId;
 const requestedPassportVersion=passportWorkspaceState.version;
 const requestedPassportFacts=[...(passportWorkspaceState.passport?.facts||[])];
 passportRenderCopyLotOptions();
 const meta=document.getElementById("passport-facts-meta"),list=document.getElementById("passport-facts-list");
 meta.textContent="Загружаем факты из PostgreSQL…";
 const query=new URLSearchParams({limit:"100"});
 const version=document.getElementById("passport-facts-version").value;
 const scope=document.getElementById("passport-facts-scope").value,status=document.getElementById("passport-facts-status").value;
 if(version)query.set("version",version);if(scope)query.set("scope",scope);if(status)query.set("status",status);
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/facts?"+query.toString(),{cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить реестр фактов");
  if(requestSequence!==passportFactRegistryRequestSequence||passportWorkspaceState?.passportId!==requestedPassportId)return;
  meta.textContent="Фактов: "+data.facts.length+" из "+data.total+" · версия "+(version||data.facts[0]?.version||requestedPassportVersion);
  list.innerHTML=(data.facts||[]).map(f=>{
   const url=passportSafeSourceUrl(f.source?.url);
   const snapshotFact=Number(f.version)===requestedPassportVersion?requestedPassportFacts.find(item=>item.id===f.factId):null;
   const sourceTitle=esc(f.source?.title||f.source?.id||"Источник не указан");
   const sourceLink=url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+sourceTitle+'</a>':sourceTitle;
   return '<article class="result"><div class="result-top"><strong>'+esc(f.factKey)+'</strong><span class="verdict'+passportFactStatusClass(f.status)+'">'+esc(passportFactStatusLabel(f.status))+'</span></div>'+
    '<p><strong>'+esc(passportScopeLabel(f.scope))+' · '+esc(f.subjectName)+'</strong></p>'+
    '<p>Значение: '+esc(passportFormatValue(f.normalizedValue))+(f.unit?' '+esc(f.unit):'')+'</p>'+
    '<p class="muted">Источник: '+sourceLink+'</p>'+
    (snapshotFact?.reviewRationale?'<p class="muted"><strong>Основание решения:</strong> '+esc(snapshotFact.reviewRationale)+'</p>':'')+
    '<details class="hint" style="margin-top:10px"><summary style="cursor:pointer;font-weight:650">Подробности источника и проверки</summary>'+
    '<p>Исходное значение: '+esc(passportFormatValue(f.rawValue))+' · способ извлечения: '+esc(f.extractionMethod)+' · уверенность извлечения: '+esc(String(f.confidence))+'</p>'+
    '<p>Авторитетность источника: '+esc(f.source?.authority||"—")+' · класс доказательства: '+esc(f.source?.evidenceClass||"—")+'</p>'+
    '<p>Место доказательства: '+esc(f.evidence?.locatorKind||"—")+' · '+esc(f.evidence?.locator||"—")+'</p>'+
    (f.evidence?.excerpt?'<blockquote>'+esc(f.evidence.excerpt)+'</blockquote>':'')+
    '<p>Дата наблюдения: '+esc(f.observedAt)+' · проверил: '+esc(f.checkedBy||f.reviewedBy||"—")+' · дата проверки: '+esc(f.checkedAt||f.reviewedAt||"—")+' · версия паспорта '+esc(String(f.version))+'</p></details></article>';
  }).join("")||'<p class="muted">По выбранным фильтрам фактов нет.</p>';
 }catch(error){if(requestSequence===passportFactRegistryRequestSequence&&passportWorkspaceState?.passportId===requestedPassportId){meta.textContent=error.message;list.innerHTML="";}}
}
document.getElementById("passport-facts-refresh").addEventListener("click",passportRefreshFactRegistry);

async function passportWriteClipboardText(value){
 if(navigator.clipboard&&typeof navigator.clipboard.writeText==="function"){
  try{await navigator.clipboard.writeText(value);return true;}catch{}
 }
 const fallback=document.createElement("textarea");
 fallback.value=value;
 fallback.setAttribute("readonly","");
 fallback.style.position="fixed";
 fallback.style.top="0";
 fallback.style.left="-9999px";
 document.body.appendChild(fallback);
 fallback.focus();
 fallback.select();
 fallback.setSelectionRange(0,fallback.value.length);
 let copied=false;
 try{copied=document.execCommand("copy");}catch{}
 fallback.remove();
 return copied;
}

const passportBatchXmlCategoryPaths=new Map();
const avitoDiagnosticHost=document.getElementById("avito-diagnostic-category");
const avitoDiagnosticLoad=document.getElementById("avito-diagnostic-load");
const avitoDiagnosticRun=document.getElementById("avito-diagnostic-run");
const avitoDiagnosticStatus=document.getElementById("avito-diagnostic-status");
const avitoDiagnosticOutput=document.getElementById("avito-diagnostic-output");
let avitoDiagnosticTree=[];
let avitoDiagnosticPath=[];
function avitoDiagnosticRenderLevel(nodes,depth){
 const wrapper=document.createElement("label");
 wrapper.className="hint";
 wrapper.style.display="block";
 wrapper.textContent=depth===0?"Раздел Avito":"Подкатегория";
 const select=document.createElement("select");
 select.style.display="block";select.style.maxWidth="100%";select.style.margin="6px 0 10px";
 const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Выберите категорию…";select.appendChild(placeholder);
 nodes.forEach((node,index)=>{const option=document.createElement("option");option.value=String(index);option.textContent=node.name;select.appendChild(option);});
 wrapper.appendChild(select);avitoDiagnosticHost.appendChild(wrapper);
 select.addEventListener("change",()=>{
  while(avitoDiagnosticHost.children.length>depth+1)avitoDiagnosticHost.lastElementChild.remove();
  avitoDiagnosticPath.length=depth;avitoDiagnosticRun.disabled=true;avitoDiagnosticOutput.hidden=true;
  if(select.value===""){avitoDiagnosticStatus.textContent="Выберите категорию.";return;}
  const selected=nodes[Number(select.value)];if(!selected)return;
  avitoDiagnosticPath.push(selected.name);
  if(Array.isArray(selected.children)&&selected.children.length){avitoDiagnosticRenderLevel(selected.children,depth+1);avitoDiagnosticStatus.textContent="Уточните конечную категорию.";return;}
  if(typeof selected.slug!=="string"||!selected.slug.trim()){avitoDiagnosticStatus.textContent="У этой конечной категории отсутствует идентификатор Avito.";return;}
  avitoDiagnosticRun.disabled=false;
  avitoDiagnosticStatus.textContent="Выбрано: "+avitoDiagnosticPath.join(" / ")+". Можно получить один JSON-каталог.";
 });
}
avitoDiagnosticLoad.addEventListener("click",async()=>{
 avitoDiagnosticLoad.disabled=true;avitoDiagnosticRun.disabled=true;avitoDiagnosticStatus.textContent="Загружаем дерево категорий Avito…";avitoDiagnosticOutput.hidden=true;
 try{
  const response=await fetch("/api/avito/autoload/category-tree",{cache:"no-store"});const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Не удалось загрузить категории Avito.");
  if(!Array.isArray(data.categories))throw new Error("Avito вернул некорректное дерево категорий.");
  avitoDiagnosticTree=data.categories;avitoDiagnosticPath=[];avitoDiagnosticHost.replaceChildren();
  avitoDiagnosticRenderLevel(avitoDiagnosticTree,0);avitoDiagnosticStatus.textContent="Дерево категорий загружено. Выберите конечную категорию.";
 }catch(error){avitoDiagnosticStatus.textContent=error instanceof Error?error.message:"Не удалось загрузить категории Avito.";}
 finally{avitoDiagnosticLoad.disabled=false;}
});
avitoDiagnosticRun.addEventListener("click",async()=>{
 if(!avitoDiagnosticPath.length)return;
 avitoDiagnosticRun.disabled=true;avitoDiagnosticOutput.hidden=false;avitoDiagnosticOutput.textContent="Выполняется запрос только на чтение…";
 try{
  const response=await fetch("/api/avito/autoload/catalog-diagnostic",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({categoryPath:avitoDiagnosticPath})});
  const result=await response.json();if(!response.ok)throw new Error(result.error||"Не удалось получить пример каталога.");
  avitoDiagnosticOutput.textContent=JSON.stringify(result,null,2);avitoDiagnosticStatus.textContent=result.status==="AVAILABLE"?"Диагностика завершена. Получен один JSON-каталог.":"Ответ Avito получен.";
 }catch(error){avitoDiagnosticOutput.textContent=error instanceof Error?error.message:"Не удалось получить пример каталога.";avitoDiagnosticStatus.textContent="Диагностика не завершена.";}
 finally{avitoDiagnosticRun.disabled=false;}
});

async function passportLoadBatchXmlCategories(container){
 const status=container.querySelector("[data-batch-xml-status]");
 const host=container.querySelector("[data-batch-xml-category-path]");
 const previewButton=container.querySelector("[data-batch-xml-preview]");
 if(!host||!previewButton)return;
 const batchId=container.getAttribute("data-batch-id")||"";
 const savedPath=passportBatchXmlCategoryPaths.get(batchId)||[];
 status.textContent="Загружаем дерево категорий Avito…";
 previewButton.disabled=true;
 host.replaceChildren();
 try{
  const response=await fetch("/api/avito/autoload/category-tree",{cache:"no-store"});
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Не удалось загрузить категории Avito.");
  const categories=Array.isArray(data.categories)?data.categories:[];
  if(!categories.length)throw new Error("Avito не вернул доступные категории.");
  const selectedPath=[];
  let restoringSavedPath=true;
  function appendLevel(nodes,depth){
   const wrapper=document.createElement("label");
   wrapper.className="hint";
   wrapper.textContent=depth===0?"Раздел Avito":"Подкатегория";
   wrapper.dataset.categoryDepth=String(depth);
   const select=document.createElement("select");
   select.style.display="block";
   select.style.maxWidth="100%";
   select.style.margin="6px 0 10px";
   const placeholder=document.createElement("option");
   placeholder.value="";
   placeholder.textContent="Выберите категорию…";
   select.appendChild(placeholder);
   nodes.forEach((node,index)=>{
    const option=document.createElement("option");
    option.value=String(index);
    option.textContent=node.name;
    select.appendChild(option);
   });
   wrapper.appendChild(select);
   host.appendChild(wrapper);
   select.addEventListener("change",()=>{
    while(host.children.length>depth+1)host.lastElementChild.remove();
    selectedPath.length=depth;
    container.dataset.categoryPath="";
    previewButton.disabled=true;
    if(select.value===""){passportBatchXmlCategoryPaths.delete(batchId);return;}
    const selected=nodes[Number(select.value)];
    if(!selected)return;
    selectedPath.push(selected.name);
    passportBatchXmlCategoryPaths.set(batchId,[...selectedPath]);
    if(Array.isArray(selected.children)&&selected.children.length){
     appendLevel(selected.children,depth+1);
     return;
    }
    if(typeof selected.slug!=="string"||!selected.slug.trim()){
     status.textContent="У конечной категории отсутствует идентификатор Avito. Выберите другую ветку.";
     return;
    }
    container.dataset.categoryPath=JSON.stringify(selectedPath);
    previewButton.disabled=false;
    status.textContent="Категория выбрана: "+selectedPath.join(" / ")+". Можно проверить всю партию.";
   });
   const savedName=restoringSavedPath?savedPath[depth]:undefined;
   if(savedName){
    const savedIndex=nodes.findIndex(node=>node.name===savedName);
    if(savedIndex>=0){select.value=String(savedIndex);select.dispatchEvent(new Event("change"));}
   }
  }
  appendLevel(categories,0);
  restoringSavedPath=false;
  if(savedPath.length&&selectedPath.length!==savedPath.length)passportBatchXmlCategoryPaths.delete(batchId);
  if(container.dataset.categoryPath){
   status.textContent="Категория выбрана: "+selectedPath.join(" / ")+". Можно проверить всю партию.";
  }else if(savedPath.length){
   status.textContent="Сохранённый путь категории недоступен. Выберите категорию заново.";
  }else{
   status.textContent="Выберите точную категорию Avito для всех квартир партии.";
  }
 }catch(error){
  status.textContent=error instanceof Error?error.message:"Не удалось загрузить категории Avito.";
 }
}
async function passportPreviewBatchXml(button){
 const container=button.closest("[data-batch-xml-tools]");
 const batchId=container?.getAttribute("data-batch-id");
 const status=container?.querySelector("[data-batch-xml-status]");
 const details=container?.querySelector("[data-batch-xml-details]");
 let categoryPath=[];
 try{categoryPath=JSON.parse(container?.dataset.categoryPath||"[]");}catch{}
 if(!container||!batchId||!Array.isArray(categoryPath)||!categoryPath.length)return;
 button.disabled=true;
 if(status)status.textContent="Проверяем все квартиры и собираем XML предпросмотр…";
 if(details)details.textContent="";
 try{
  const response=await fetch("/api/avito/autoload/preview/batch",{
   method:"POST",headers:{"content-type":"application/json"},
   body:JSON.stringify({batchId,categoryPath})
  });
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||"Не удалось проверить XML партии.");
  const issues=[...(data.errors||[]).map(item=>({...item,kind:"Ошибка"})),...(data.warnings||[]).map(item=>({...item,kind:"Предупреждение"}))];
  if(!data.complete||typeof data.xml!=="string"){
   if(status)status.textContent="XML не сформирован. Проверено записей: "+(data.recordsValidated||0)+" из "+(data.requestedCount||0)+". Публикация не выполнялась.";
   if(details)details.textContent=issues.slice(0,12).map(item=>item.kind+(item.lotId?" · "+item.lotId:"")+" · "+item.code+" · "+item.message).join("\\n")||"Партия пока не готова к XML предпросмотру.";
   return;
  }
  const blob=new Blob([data.xml],{type:"application/xml;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;
  link.download="avito-batch-"+batchId+".xml";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  if(status)status.textContent="XML предпросмотр скачан · объявлений: "+data.recordsValidated+". Локальная проверка пройдена; официальный валидатор Авито не запускался. Только предпросмотр: не опубликовано.";
  if(details)details.textContent="Внутренняя проверка категории и XML пройдена. Официальным валидатором Авито не проверено; это не подтверждает принятие фида площадкой.";
 }catch(error){
  if(status)status.textContent=error instanceof Error?error.message:"Не удалось проверить XML партии.";
 }finally{
  button.disabled=false;
 }
}

const passportCopyResults=document.getElementById("passport-copy-results");
passportCopyResults.addEventListener("click",async(event)=>{
 const target=event.target instanceof Element?event.target:null;
 const categoryButton=target?.closest("button[data-batch-xml-load-category]");
 if(categoryButton){const container=categoryButton.closest("[data-batch-xml-tools]");if(container)await passportLoadBatchXmlCategories(container);return;}
 const xmlPreviewButton=target?.closest("button[data-batch-xml-preview]");
 if(xmlPreviewButton){await passportPreviewBatchXml(xmlPreviewButton);return;}
 const refreshButton=target?.closest("button[data-batch-refresh]");
 if(refreshButton){if(!refreshButton.disabled)await passportLoadBatchResults(refreshButton.getAttribute("data-batch-id"),0);return;}
 const exportButton=target?.closest("button[data-batch-export]");
 if(exportButton){
  const batchId=exportButton.getAttribute("data-batch-id");
  const status=exportButton.parentElement?.querySelector("[data-batch-export-status]");
  if(!batchId||exportButton.disabled)return;
  exportButton.disabled=true;
  if(status)status.textContent="Формируем CSV сохранённых основных черновиков…";
  try{
   const response=await fetch("/api/property-passport/batch-draft/"+encodeURIComponent(batchId)+"/export.csv",{cache:"no-store"});
   if(!response.ok){let detail="Не удалось сформировать экспорт.";try{const body=await response.json();detail=body.error||detail;}catch{}throw new Error(detail);}
   const blob=await response.blob();
   const url=URL.createObjectURL(blob);
   const link=document.createElement("a");link.href=url;link.download="content-studio-batch-"+batchId+".csv";
   document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
   const exported=response.headers.get("X-Content-Studio-Exported-Count")||"0";
   const excluded=response.headers.get("X-Content-Studio-Excluded-Count")||"0";
   if(status)status.textContent="Экспортировано черновиков: "+exported+". Не выгружено (нет сохранённого текста): "+excluded+".";
  }catch(error){if(status)status.textContent=error instanceof Error?error.message:"Не удалось скачать CSV.";}
  finally{exportButton.disabled=false;}
  return;
 }
 const button=target?.closest("button[data-batch-page]");
 if(!button||button.disabled)return;
 void passportLoadBatchResults(button.getAttribute("data-batch-id"),Number(button.getAttribute("data-batch-page")));
});
passportCopyResults.addEventListener("click",async(event)=>{
 const target=event.target instanceof Element?event.target:null;
 const exportDocxButton=target?.closest("button[data-export-docx]");
 if(exportDocxButton){
  const card=exportDocxButton.closest("article");
  const title=card?.querySelector("[data-passport-edit-title]")?.value;
  const description=card?.querySelector("[data-passport-edit-description]")?.value;
  const displayedCharacteristics=[...(card?.querySelectorAll("[data-structured-values] li")||[])].map(item=>item.textContent||"");
  const status=card?.querySelector("[data-passport-edit-status]");
  if(typeof title!=="string"||typeof description!=="string"||!title.trim()||!description.trim())return;
  exportDocxButton.disabled=true;
  if(status)status.textContent="Формируем DOCX из текущего текста на экране…";
  try{
   const response=await fetch("/api/property-passport/export-docx",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title,description,displayedCharacteristics})});
   if(!response.ok){let detail="Не удалось сформировать DOCX.";try{const body=await response.json();detail=body.error||detail;}catch{}throw new Error(detail);}
   const blob=await response.blob();
   const url=URL.createObjectURL(blob);
   const link=document.createElement("a");link.href=url;link.download="avito-listing.docx";
   document.body.appendChild(link);link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   if(status)status.textContent="DOCX сформирован из текущего текста и характеристик. Несохранённые правки также включены; сохранение версии выполняется отдельно.";
  }catch(error){if(status)status.textContent=error instanceof Error?error.message:"Не удалось скачать DOCX.";}
  finally{exportDocxButton.disabled=false;}
  return;
 }
});
passportCopyResults.addEventListener("click",async(event)=>{
 const target=event.target instanceof Element?event.target:null;
 const savedVersionReviewButton=target?.closest("button[data-passport-edit-review]");
 if(!savedVersionReviewButton)return;
 event.stopImmediatePropagation();
 if(savedVersionReviewButton){
  const card=savedVersionReviewButton.closest("article[data-version-id]");
  const status=card?.querySelector("[data-passport-edit-review-status]");
  const versionId=card?.getAttribute("data-version-id");
  const angle=card?.getAttribute("data-angle");
  const resultHost=card?.querySelector("[data-passport-edit-review-result]");
  if(!card||!status||!versionId||!angle||!resultHost)return;
  savedVersionReviewButton.disabled=true;status.textContent="Повторно проверяем сохранённую версию по паспорту и подтверждённым фактам…";
  try{
   const response=await fetch("/api/property-passport/review-version",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
    passportId:card.getAttribute("data-passport-id"),
    passportVersion:Number(card.getAttribute("data-source-passport-version")||card.getAttribute("data-passport-version")),
    selectedLotId:card.getAttribute("data-selected-lot-id"),
    constructionStage:card.getAttribute("data-construction-stage"),
    versionId,angle
   })});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось повторно проверить версию.");
   resultHost.replaceChildren();
   const summary=document.createElement("p");
   const acceptance=data.newBuildAcceptance;
   summary.textContent="Редакторская проверка: "+data.critique.verdict+
    " · публикационная готовность: "+(acceptance?.status||"не определена")+
    " · балл: "+(acceptance?acceptance.score+"/"+acceptance.maximumScore:"—")+
    " · XML: "+(data.xmlEligible?"допущена после проверки":"пока не допущен");
   resultHost.append(summary);
   const acceptanceFindings=[...(acceptance?.hardBlockers||[]).map(code=>"Блокер публикации: "+code),...(acceptance?.managerQuestions||[]).map(question=>"Требуется подтверждение: "+question)];
   if(acceptanceFindings.length){
    const heading=document.createElement("p");heading.textContent="Что ещё мешает публикации:";resultHost.append(heading);
    const list=document.createElement("ul");
    for(const finding of acceptanceFindings){const item=document.createElement("li");item.textContent=finding;list.append(item);}
    resultHost.append(list);
   }
   const issues=data.critique.issues||[];
   if(issues.length){
    const list=document.createElement("ul");
    for(const issue of issues){
     const item=document.createElement("li");
     item.textContent=issue.severity+" · "+issue.message+" Исправление: "+issue.suggestedAction;
     list.append(item);
    }
    resultHost.append(list);
   }else{
    const clean=document.createElement("p");clean.textContent="Редакторских замечаний не найдено.";resultHost.append(clean);
   }
   const verdict=card.querySelector(".verdict");
   if(verdict){verdict.textContent=data.complianceStatus;verdict.className="verdict "+(data.complianceStatus==="PASSED"?"passed":data.complianceStatus==="BLOCKED"?"blocked":"review");}
   const exportStatus=card.querySelector("[data-version-export-status]");
   if(exportStatus)exportStatus.textContent="Повторная проверка сохранена: "+data.complianceStatus+" · New Build Acceptance: "+(acceptance?.status||"не определён")+".";
   status.textContent="Результат проверки сохранён для версии "+versionId+". История текста не изменена.";
  }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка повторной проверки";}
  finally{savedVersionReviewButton.disabled=false;}
  return;
 }
 });
passportCopyResults.addEventListener("click",async(event)=>{
 const target=event.target instanceof Element?event.target:null;
 const copyButton=target?.closest("button[data-copy-passport]");
 if(copyButton){
  const kind=copyButton.getAttribute("data-copy-passport");
  const card=copyButton.closest("article");
  if(!card)return;
  const value=kind==="title"?card?.querySelector("[data-passport-edit-title]")?.value:
   kind==="description"?card?.querySelector("[data-passport-edit-description]")?.value:
   kind==="structured"?[...(card?.querySelectorAll("[data-structured-values] li")||[])].map(item=>item.textContent||"").join("\n"):
   kind==="all"?[
    card?.querySelector("[data-passport-edit-title]")?.value||"",
    card?.querySelector("[data-passport-edit-description]")?.value||"",
    [...(card?.querySelectorAll("[data-structured-values] li")||[])].map(item=>item.textContent||"").join("\n")
   ].filter(Boolean).join("\n\n"):null;
  if(typeof value!=="string"||!value.trim())return;
  try{
   const copied=await passportWriteClipboardText(value.trim());if(!copied)throw new Error("clipboard_unavailable");
   const previous=copyButton.textContent;copyButton.textContent="Скопировано";setTimeout(()=>{copyButton.textContent=previous||"Скопировать";},1400);
  }catch(error){
   const status=card?.querySelector("[data-passport-edit-status]");
   if(status)status.textContent="Не удалось скопировать автоматически. Выделите текст вручную.";
  }
  return;
 }
 const button=target?.closest("button[data-passport-edit-save]");
 if(!button)return;
 const card=button.closest("article[data-version-id]");
 const status=card?.querySelector("[data-passport-edit-status]");
 const title=card?.querySelector("[data-passport-edit-title]")?.value;
 const description=card?.querySelector("[data-passport-edit-description]")?.value;
 const originalVersionId=card?.getAttribute("data-version-id");
 const angle=card?.getAttribute("data-angle");
 if(!card||!status||!originalVersionId||!angle||typeof title!=="string"||typeof description!=="string")return;
 button.disabled=true;status.textContent="Сохраняем новую версию…";
 try{
  const response=await fetch("/api/property-passport/review-edit",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({
   passportId:card.getAttribute("data-passport-id"),
   passportVersion:Number(card.getAttribute("data-passport-version")),
   sourcePassportVersion:Number(card.getAttribute("data-source-passport-version")||card.getAttribute("data-passport-version")),
   selectedLotId:card.getAttribute("data-selected-lot-id"),
   constructionStage:card.getAttribute("data-construction-stage"),
   originalVersionId,angle,title,description
  })});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить новую версию.");
  card.setAttribute("data-version-id",data.versionId);
  card.setAttribute("data-passport-version",String(data.passportVersion));
  
  
  card.querySelectorAll("button[data-copy-passport]").forEach(copy=>{copy.disabled=false;});
  const verdict=card.querySelector(".verdict");if(verdict){verdict.textContent="СОХРАНЕНО";verdict.className="verdict review";}
  const exportStatus=card.querySelector("[data-version-export-status]");
  if(exportStatus)exportStatus.textContent="Версия "+data.versionId+" сохранена. Поля доступны для копирования в Avito.";
  status.textContent="Новая версия сохранена. Исходная версия осталась в истории.";
  const readinessNode=card.querySelector("[data-passport-edit-readiness]");
  if(readinessNode)readinessNode.innerHTML="<strong>Черновик:</strong> Новая версия сохранена. Автоматическая диагностика не запускалась.";
  const summaryNode=card.querySelector("[data-passport-edit-issue-summary]");
  if(summaryNode)summaryNode.innerHTML="<p>Редакторская диагностика для этой версии не запускалась.</p>";
  const acceptance=card.querySelector("[data-new-build-acceptance]");
  if(acceptance)acceptance.outerHTML='<p class="hint" data-new-build-acceptance>Оценка New Build Acceptance для этой версии не запускалась.</p>';
  const reviewResult=card.querySelector("[data-passport-edit-review-result]");
  if(reviewResult)reviewResult.replaceChildren();
  const reviewStatus=card.querySelector("[data-passport-edit-review-status]");
  if(reviewStatus)reviewStatus.textContent="Новая версия ещё не проверена. Запустите повторную проверку после сохранения.";
 }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка сохранения новой версии";}
 finally{button.disabled=false;}
});
 
document.getElementById("passport-copy-generate").addEventListener("click",passportGenerateFromSelectedLot);
document.getElementById("passport-copy-generate-batch").addEventListener("click",passportGenerateBatch);
document.getElementById("passport-copy-lot").addEventListener("change",passportInvalidateGeneratedDraftForSelectionChange);
document.getElementById("passport-copy-stage").addEventListener("change",passportInvalidateGeneratedDraftForSelectionChange);
document.getElementById("passport-facts-version").addEventListener("change",passportRefreshFactRegistry);
document.getElementById("passport-facts-scope").addEventListener("change",passportRefreshFactRegistry);
document.getElementById("passport-facts-status").addEventListener("change",passportRefreshFactRegistry);
function passportRenderReviewCards(facts){
 const reviewable=(facts||[]).filter(f=>["CANDIDATE","CONFLICTED","STALE","UNKNOWN"].includes(f.status));
 const passport=passportWorkspaceState?.passport;
 passportCandidateResults.innerHTML=reviewable.map(f=>{
  const source=(passport?.sources||[]).find(item=>item.id===f.sourceId);
  const evidence=(passport?.evidence||[]).find(item=>item.id===f.evidenceId);
  const url=passportSafeSourceUrl(source?.url);
  const sourceLabel=esc(source?.title||source?.id||"Источник не указан");
  const sourceLink=url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+sourceLabel+'</a>':sourceLabel;
  return '<article class="result" data-passport-fact="'+esc(f.id)+'"><div class="result-top"><strong>Проверка факта: '+esc(f.factKey)+'</strong><span class="verdict review">'+esc(f.status)+'</span></div>'+
   '<div class="muted">'+esc(f.scope)+' / '+esc(f.subjectId)+'</div><p>'+esc(String(f.normalizedValue??f.rawValue??""))+'</p>'+
   '<div class="photo-card"><strong>Источник и доказательство</strong><p class="photo-feedback">Источник: '+sourceLink+' · authority: '+esc(source?.authority||"—")+' · класс: '+esc(source?.evidenceClass||"—")+'</p>'+
   '<p class="photo-feedback">Локатор: '+esc(evidence?.locatorKind||"—")+' · '+esc(evidence?.locator||"—")+'</p>'+
   (evidence?.excerpt?'<blockquote>'+esc(evidence.excerpt)+'</blockquote>':'<p class="photo-feedback">Фрагмент доказательства не сохранён.</p>')+
   '<p class="photo-feedback">Наблюдение: '+esc(f.observedAt||"—")+' · повторная проверка: '+esc(f.checkedAt||"не проводилась")+'</p></div>'+
   '<div class="field"><label>Причина / источник решения</label><input data-review-rationale placeholder="Основание решения" maxlength="1000"></div><div class="field"><label>Исправленное значение (только для исправления)</label><input data-review-value placeholder="Новое значение"></div>'+
   '<div class="result-actions">'+((!f.checkedAt||f.status==="STALE")?'<button class="copy" type="button" data-fact-action="RECHECK">Проверить актуальность</button>':'')+'<button class="copy" type="button" data-fact-action="APPROVE">Подтвердить</button><button class="copy" type="button" data-fact-action="REJECT">Отклонить</button><button class="copy" type="button" data-fact-action="CORRECT">Исправить</button></div></article>';
 }).join("")||'<p class="muted">Нет фактов, ожидающих решения менеджера.</p>';
}
function passportRenderApplicability(){
 if(!passportWorkspaceState)return;
 const p=passportWorkspaceState.passport,select=document.getElementById("passport-app-fact"),scope=document.getElementById("passport-app-scope"),targets=document.getElementById("passport-app-targets"),targetStatus=document.getElementById("passport-app-target-status"),factEvidence=document.getElementById("passport-app-fact-evidence");
 const facts=(p.facts||[]).filter(f=>f.scope!=="LOT"&&["VERIFIED","OPERATOR_CONFIRMED"].includes(f.status));
 function factSubjectLabel(fact){
  if(fact.scope==="COMPLEX")return p.complex.name||fact.subjectId;
  if(fact.scope==="BUILDING")return (p.buildings||[]).find(item=>item.id===fact.subjectId)?.name||fact.subjectId;
  if(fact.scope==="LOT")return (p.lots||[]).find(item=>item.id===fact.subjectId)?.unitReference||fact.subjectId;
  return fact.subjectId;
 }
 select.innerHTML=facts.map(f=>'<option value="'+esc(f.id)+'">'+esc(f.factKey)+' · '+esc(String(f.normalizedValue??""))+' · '+esc(passportScopeLabel(f.scope))+' · '+esc(factSubjectLabel(f))+'</option>').join("")||'<option value="">Нет подтверждённых фактов ЖК/корпуса</option>';
 const existing=p.applicability||[];
 function currentLinkedIds(factId,targetScope){
  const now=Date.now();
  return new Set(existing.filter(a=>a.factId===factId&&a.targetScope===targetScope&&(!a.effectiveAt||Date.parse(a.effectiveAt)<=now)&&(!a.expiresAt||Date.parse(a.expiresAt)>now)).flatMap(a=>a.targetSubjectIds));
 }
 function updateStatus(eligibleCount,linkedCount){
  const selected=[...targets.selectedOptions].length;
  targetStatus.textContent=eligibleCount===0&&linkedCount===0
   ?"Для выбранного факта нет подходящих дочерних объектов."
   :eligibleCount===0
    ?"Все подходящие объекты уже связаны с этим фактом на выбранном уровне."
    :eligibleCount+" доступно для новой связи; "+linkedCount+" уже связано; выбрано "+selected+".";
 }
 function updateTargets(){
  const fact=facts.find(f=>f.id===select.value),allowedScope=fact?.scope==="BUILDING"?"LOT":scope.value;
  if(fact?.scope==="BUILDING"){scope.value="LOT";scope.disabled=true;}else{scope.disabled=false;}
  const rows=allowedScope==="BUILDING"?(p.buildings||[]):(p.lots||[]);
  const hierarchyEligible=rows.filter(x=>fact?.scope==="COMPLEX"?(allowedScope==="BUILDING"?x.complexId===fact.subjectId:(p.buildings||[]).some(b=>b.id===x.buildingId&&b.complexId===fact.subjectId)):x.buildingId===fact?.subjectId);
  const linkedIds=currentLinkedIds(fact?.id,allowedScope);
  const eligible=hierarchyEligible.filter(x=>!linkedIds.has(x.id));
  const renderTargetOption=x=>'<option value="'+esc(x.id)+'">'+esc(x.name||x.unitReference||x.id)+'</option>';
  targets.innerHTML=fact?.scope==="COMPLEX"&&allowedScope==="LOT"
   ?(p.buildings||[]).filter(building=>building.complexId===fact.subjectId).map(building=>{
     const buildingLots=eligible.filter(lot=>lot.buildingId===building.id);
     return buildingLots.length?'<optgroup label="'+esc(building.name)+'">'+buildingLots.map(renderTargetOption).join("")+'</optgroup>':"";
    }).join("")
   :eligible.map(renderTargetOption).join("");
  updateStatus(eligible.length,linkedIds.size);
 }
 function updateFactEvidence(){
  const fact=facts.find(f=>f.id===select.value);
  if(!fact){factEvidence.innerHTML='<p class="muted">Выберите подтверждённый факт, чтобы увидеть его источник и доказательство.</p>';return;}
  const source=(p.sources||[]).find(item=>item.id===fact.sourceId);
  const evidence=(p.evidence||[]).find(item=>item.id===fact.evidenceId);
  const sourceUrl=passportSafeSourceUrl(source?.url);
  const sourceLabel=esc(source?.title||source?.id||"Источник не указан");
  const sourceLink=sourceUrl?'<a href="'+esc(sourceUrl)+'" target="_blank" rel="noopener noreferrer">'+sourceLabel+'</a>':sourceLabel;
  factEvidence.innerHTML='<strong>'+esc(fact.factKey)+' · '+esc(String(fact.normalizedValue??fact.rawValue??""))+(fact.unit?' '+esc(fact.unit):"")+'</strong>'+
   '<p class="photo-feedback">Объект-источник: '+esc(passportScopeLabel(fact.scope))+' · '+esc(factSubjectLabel(fact))+'</p>'+
   '<p class="photo-feedback">Источник: '+sourceLink+' · authority: '+esc(source?.authority||"—")+' · класс: '+esc(source?.evidenceClass||"—")+'</p>'+
   '<p class="photo-feedback">Доказательство: '+esc(evidence?.locatorKind||"—")+' · '+esc(evidence?.locator||"—")+'</p>'+
   (evidence?.excerpt?'<blockquote>'+esc(evidence.excerpt)+'</blockquote>':'<p class="photo-feedback">Фрагмент доказательства не сохранён.</p>');
 }
 select.onchange=()=>{updateTargets();updateFactEvidence();};scope.onchange=updateTargets;
 targets.onchange=()=>updateStatus(targets.options.length,currentLinkedIds(select.value,facts.find(f=>f.id===select.value)?.scope==="BUILDING"?"LOT":scope.value).size);
 updateTargets();updateFactEvidence();
 document.getElementById("passport-app-select-all").onclick=()=>{for(const option of targets.options)option.selected=true;updateStatus(targets.options.length,currentLinkedIds(select.value,facts.find(f=>f.id===select.value)?.scope==="BUILDING"?"LOT":scope.value).size);};
 document.getElementById("passport-app-clear").onclick=()=>{for(const option of targets.options)option.selected=false;updateStatus(targets.options.length,currentLinkedIds(select.value,facts.find(f=>f.id===select.value)?.scope==="BUILDING"?"LOT":scope.value).size);};
 document.getElementById("passport-app-existing").innerHTML=existing.map(a=>{
  const fact=(p.facts||[]).find(f=>f.id===a.factId);
  const names=a.targetSubjectIds.map(id=>(p.buildings||[]).find(x=>x.id===id)?.name||(p.lots||[]).find(x=>x.id===id)?.unitReference||id);
  return '<article class="result"><strong>'+esc(fact?.factKey||a.factId)+'</strong><p>'+esc(a.targetScope)+': '+esc(names.join(", "))+'</p><p class="muted">'+esc(a.rationale)+' · '+esc(a.reviewedBy)+'</p><button class="copy" type="button" data-app-revoke="'+esc(a.id)+'">Отозвать связь</button></article>';
 }).join("")||'<p class="muted">Связей применимости пока нет.</p>';
}
document.getElementById("passport-app-create").addEventListener("click",async()=>{
 if(!passportWorkspaceState)return;
 const factId=document.getElementById("passport-app-fact").value,targetScope=document.getElementById("passport-app-scope").value;
 const targetSubjectIds=[...document.getElementById("passport-app-targets").selectedOptions].map(x=>x.value);
 const rationale=document.getElementById("passport-app-rationale").value.trim();
 if(!factId||!targetSubjectIds.length||!rationale){passportStatus.textContent="Выберите факт, конкретные объекты и укажите основание.";return;}
 await passportSaveApplicability({action:"CREATE",factId,targetScope,targetSubjectIds,rationale});
});
document.getElementById("passport-app-existing").addEventListener("click",async event=>{
 const button=event.target.closest("[data-app-revoke]");if(!button)return;
 const rationale=prompt("Почему связь нужно отозвать?");if(!rationale?.trim())return;
 await passportSaveApplicability({action:"REVOKE",applicabilityId:button.dataset.appRevoke,rationale:rationale.trim()});
});
async function passportSaveApplicability(payload){
 if(!passportWorkspaceState)return;
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 const button=document.getElementById("passport-app-create");button.disabled=true;
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/applicability",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...payload,expectedVersion})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить связь применимости");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status||"DRAFT";
  document.getElementById("passport-app-rationale").value="";
  passportRenderApplicability();await passportRefreshFactRegistry();if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==data.version.version)return;passportStatus.textContent="Связь применимости сохранена в новой DRAFT-версии v"+data.version.version+".";
  await passportRefreshVersions();
 }catch(error){if(passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion)passportStatus.textContent=error.message;}
 finally{button.disabled=false;}
}
async function passportRefreshVersions(){
 if(!passportWorkspaceState)return;
 const requestSequence=++passportVersionsRefreshSequence;
 const requestedPassportId=passportWorkspaceState.passportId;
 try{
  const response=await fetch('/api/property-passport/'+encodeURIComponent(requestedPassportId)+'/versions',{cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить версии паспорта");
  if(requestSequence!==passportVersionsRefreshSequence||passportWorkspaceState?.passportId!==requestedPassportId)return;
  passportInvalidateExportCardsForPassport(requestedPassportId,(data.versions||[])[0]?.version);
  const versionSelect=document.getElementById("passport-facts-version");
  versionSelect.innerHTML='<option value="">Последняя версия</option>'+(data.versions||[]).map(v=>'<option value="'+esc(String(v.version))+'">v'+esc(String(v.version))+' · '+esc(v.status)+' · '+esc(new Date(v.createdAt).toLocaleString("ru-RU"))+'</option>').join("");
  versionSelect.value="";
  passportVersionHistory.textContent="Версии: "+(data.versions||[]).map(v=>'v'+v.version+' · '+v.status+' · '+new Date(v.createdAt).toLocaleString("ru-RU")).join(" | ");
  await passportRefreshMarketingProfile();
 }catch(error){if(requestSequence===passportVersionsRefreshSequence&&passportWorkspaceState?.passportId===requestedPassportId)passportVersionHistory.textContent=error.message;}
}
async function passportRefreshSavedList(){
 const select=document.getElementById("passport-recent-list"),button=document.getElementById("passport-refresh-list");
 button.disabled=true;select.innerHTML='<option value="">Загружаем паспорта…</option>';
 try{
  const response=await fetch("/api/property-passports?limit=50",{cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить список паспортов");
  select.innerHTML='<option value="">Выберите ЖК</option>'+(data.items||[]).map(item=>'<option value="'+esc(item.passportId)+'">'+esc(item.complexName)+' · '+esc(item.city)+' · v'+esc(String(item.version))+' · квартир '+esc(String(item.lotCount))+'</option>').join("");
  if(!(data.items||[]).length)select.innerHTML='<option value="">Сохранённых паспортов пока нет</option>';
 }catch(error){select.innerHTML='<option value="">Список недоступен</option>';passportStatus.textContent=error instanceof Error?error.message:"Не удалось загрузить список паспортов";}
 finally{button.disabled=false;}
}
document.getElementById("passport-refresh-list").addEventListener("click",passportRefreshSavedList);
document.getElementById("passport-recent-list").addEventListener("change",event=>{
 const passportId=event.target.value;
 if(!passportId)return;
 document.getElementById("passport-open-id").value=passportId;
 document.getElementById("passport-open").click();
});
passportRefreshSavedList();
document.getElementById("passport-open").addEventListener("click",async()=>{
 const passportId=document.getElementById("passport-open-id").value.trim();
 if(!passportId){passportStatus.textContent="Введите ID паспорта.";return;}
 passportGenerationRequestSequence++;
 const button=document.getElementById("passport-open");button.disabled=true;passportStatus.textContent="Загружаем паспорт…";
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(passportId),{cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось открыть паспорт");
  passportWorkspaceState={passportId:data.version.passportId,passport:data.passport,version:data.version.version,status:data.version.status};document.getElementById("passport-copy-stage").value="";document.getElementById("passport-copy-results").innerHTML="";document.getElementById("passport-copy-status").textContent="";passportRenderDeveloperPageMappings([]);document.getElementById("passport-developer-collection-panel").hidden=!(data.passport.sources||[]).some(source=>source.kind==="DEVELOPER_WEBSITE"&&source.authority==="OFFICIAL_DEVELOPER"&&source.accessStatus==="ALLOWED"&&source.url);
  passportUploadFields.hidden=false;passportReviewFields.hidden=false;
  document.getElementById("passport-approval-actions").hidden=false;
  passportApproveButton.disabled=passportWorkspaceState.status==="APPROVED";
  passportApproveButton.textContent=passportWorkspaceState.status==="APPROVED"?"Версия паспорта утверждена":"Утвердить текущую версию паспорта";
  document.getElementById("passport-approval-status").textContent=passportWorkspaceState.status==="APPROVED"?"Текущая версия утверждена.":"Утверждение создаст отдельную неизменяемую версию.";
  passportRenderReviewCards(data.passport.facts||[]);
  passportRenderApplicability();
  passportRenderManualFactOptions();
  passportRenderCopyLotOptions(true);
  passportRenderDocxArtifactOptions();passportRenderLeadMagnetChoices();
  const restoredChangedLotIds=passportRestorePendingChangedLots(passportId,data.version.version,data.passport.lots||[]);
  if(restoredChangedLotIds.length)passportRenderPendingChangedLotAction("Восстановлен список изменившихся квартир из предыдущего сеанса.");
  else passportInventoryReport.textContent="";
  passportDocumentBlocks=[];passportMappingRows.innerHTML="";passportMapButton.disabled=true;
  passportStatus.textContent="Открыт паспорт "+passportId+" · версия "+data.version.version+" · фактов "+(data.passport.facts||[]).length+".";
  if(passportArtifactId){try{await passportLoadStoredDocxExtraction(passportArtifactId);}catch(error){passportStatus.textContent="Паспорт открыт, но структуру документа восстановить не удалось: "+(error instanceof Error?error.message:"ошибка чтения документа");}}
  await passportRefreshVersions();await passportRefreshFactRegistry();
  await passportRestoreLastBatch(passportId,data.version.version);
 }catch(error){passportStatus.textContent=error.message;}
 finally{button.disabled=false;}
});
const passportApproveButton=document.getElementById("passport-approve");
passportApproveButton.addEventListener("click",async()=>{
 if(!passportWorkspaceState){passportStatus.textContent="Сначала откройте паспорт.";return;}
 if(passportWorkspaceState.status==="APPROVED"){passportStatus.textContent="Текущая версия паспорта уже утверждена.";return;}
 const passportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 if(!window.confirm("Утвердить текущую версию паспорта ЖК? Будет создана новая неизменяемая версия. Продолжайте только после проверки фактов, источников и квартирного реестра."))return;
 passportApproveButton.disabled=true;
 const approvalStatus=document.getElementById("passport-approval-status");
 approvalStatus.textContent="Проверяем паспорт и утверждаем версию…";
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(passportId)+"/approve",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirmApproval:true,expectedVersion})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось утвердить паспорт.");
  if(passportWorkspaceState?.passportId!==passportId||passportWorkspaceState?.version!==expectedVersion)throw new Error("Паспорт изменился во время утверждения. Обновите рабочее пространство.");
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status;
  if(passportPendingChangedLotIdsPassportId===passportId&&passportPendingChangedLotIdsVersion===expectedVersion){passportPendingChangedLotIdsVersion=data.version.version;passportPersistPendingChangedLots();}
  passportRenderSubjectOptions();passportRenderApplicability();passportRenderManualFactOptions();passportRenderCopyLotOptions();passportRenderLeadMagnetChoices();
  await passportRefreshFactRegistry();await passportRefreshVersions();
  approvalStatus.textContent="Утверждена версия v"+data.version.version+".";
  passportStatus.textContent="Паспорт утверждён. Теперь можно запускать выборочную генерацию по изменившимся квартирам.";
  passportApproveButton.textContent="Версия паспорта утверждена";
  passportApproveButton.disabled=true;
 }catch(error){approvalStatus.textContent=error instanceof Error?error.message:"Ошибка утверждения паспорта.";passportApproveButton.disabled=false;}
});
document.getElementById("passport-auto-intake-button").addEventListener("click",async()=>{
 const input=document.getElementById("passport-auto-seed-url"),button=document.getElementById("passport-auto-intake-button"),status=document.getElementById("passport-auto-intake-status");
 const seedUrl=input.value.trim();
 if(!seedUrl){status.textContent="Введите публичную ссылку на страницу ЖК или проекта.";input.focus();return;}
 button.disabled=true;status.textContent="Проверяем страницу, определяем идентичность и собираем доступные сведения…";
 try{
  const response=await fetch("/api/property-passport/intake",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({seedUrl})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось автоматически создать паспорт");
  passportWorkspaceState={passportId:data.passportId,sourceId:data.passport.sources?.[0]?.id,passport:data.passport,version:data.persistence.version,status:"DRAFT"};
  document.getElementById("passport-copy-stage").value="";document.getElementById("passport-copy-results").innerHTML="";document.getElementById("passport-copy-status").textContent="";
  passportDocumentBlocks=[];passportMappingRows.innerHTML="";passportMapButton.disabled=true;
  passportUploadFields.hidden=false;passportReviewFields.hidden=false;
  passportRenderReviewCards(data.passport.facts||[]);passportRenderApplicability();passportRenderSubjectOptions();passportRenderManualFactOptions();passportRenderCopyLotOptions(true);passportRenderLeadMagnetChoices();
  passportRenderDeveloperPageMappings(data.collection?.unassignedPages||[]);
  await passportRefreshFactRegistry();await passportRefreshVersions();await passportRefreshSavedList();
  status.textContent="Создан DRAFT-паспорт «"+data.identity.name+"», "+data.identity.city+". Кандидатов фактов: "+(data.collection?.factCandidates||[]).length+". Страниц без безопасной привязки: "+(data.collection?.unassignedPages||[]).length+". Источник пока SECONDARY.";
  passportStatus.textContent="Автоматический сбор завершён. Проверьте паспорт и исключения.";
 }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка автоматического сбора";}
 finally{button.disabled=false;}
});
passportCreateButton.addEventListener("click",async()=>{
 const complexName=document.getElementById("passport-complex-name"),city=document.getElementById("passport-city"),sourceTitle=document.getElementById("passport-source-title");
 if(!complexName.value.trim()){passportStatus.textContent="Укажите название ЖК.";complexName.focus();return;}
 if(!city.value.trim()){passportStatus.textContent="Укажите город.";city.focus();return;}
 if(!sourceTitle.value.trim()){passportStatus.textContent="Укажите название документа или источника.";sourceTitle.focus();return;}
 passportGenerationRequestSequence++;
 passportCreateButton.disabled=true;passportStatus.textContent="Создаём паспорт ЖК…";
 try{
  const payload={
   complexName:document.getElementById("passport-complex-name").value,
   city:document.getElementById("passport-city").value,
   sourceTitle:document.getElementById("passport-source-title").value,
   buildingName:document.getElementById("passport-building-name").value,
   lotReference:document.getElementById("passport-lot-reference").value,
   developerWebsiteUrl:document.getElementById("passport-developer-website").value.trim()
  };
  const response=await fetch("/api/property-passport",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось создать паспорт");
  passportWorkspaceState={passportId:data.passportId,sourceId:data.sourceId,passport:data.passport,version:data.version.version,status:data.version.status};document.getElementById("passport-copy-stage").value="";document.getElementById("passport-copy-results").innerHTML="";document.getElementById("passport-copy-status").textContent="";passportRenderDeveloperPageMappings([]);document.getElementById("passport-developer-collection-panel").hidden=!(data.passport.sources||[]).some(source=>source.kind==="DEVELOPER_WEBSITE"&&source.authority==="OFFICIAL_DEVELOPER"&&source.accessStatus==="ALLOWED"&&source.url);
  passportDocumentBlocks=[];passportMappingRows.innerHTML="";passportMapButton.disabled=true;passportRenderDocxArtifactOptions();
  passportUploadFields.hidden=false;passportReviewFields.hidden=false;
  passportRenderReviewCards(data.passport.facts||[]);passportRenderApplicability();passportRenderSubjectOptions();passportRenderManualFactOptions();passportRenderCopyLotOptions(true);passportRenderLeadMagnetChoices();
  passportStatus.textContent="Паспорт создан: "+data.passportId+". Теперь загрузите DOCX или RTF. Версия 1 сохранена как DRAFT.";
  await passportRefreshFactRegistry();
  await passportRefreshVersions();
  await passportRefreshSavedList();
 }catch(error){passportStatus.textContent=error.message;}
 finally{passportCreateButton.disabled=false;}
});
function passportRenderDeveloperPageMappings(pages){
 const container=document.getElementById("passport-developer-page-mapping");
 if(!container||!Array.isArray(pages)||!pages.length){if(container){container.hidden=true;container.innerHTML="";}return;}
 container.hidden=false;
 container.innerHTML='<h4>Исключения автоматического сбора ('+pages.length+')</h4><p class="hint">Эти страницы найдены, но система не смогла надёжно подтвердить, что они относятся именно к этому ЖК, корпусу или квартире. Они исключены из паспорта: факты не будут приписаны объекту наугад. Ручное сопоставление не требуется.</p>'+
 pages.map((page,index)=>'<article class="result" style="margin:10px 0;padding:12px"><strong>'+esc(page.title||("Страница "+(index+1)))+'</strong><p class="hint">'+esc(page.url)+'</p><p class="hint">Кандидатов на странице: '+esc(String(page.candidateCount??0))+' · статус: исключено до подтверждения scope</p></article>').join("");
}
document.getElementById("passport-developer-collect").addEventListener("click",async()=>{
 const state=passportWorkspaceState,button=document.getElementById("passport-developer-collect"),status=document.getElementById("passport-developer-collection-status");
 if(!state){status.textContent="Сначала откройте паспорт.";return;}
 const source=(state.passport.sources||[]).find(item=>item.kind==="DEVELOPER_WEBSITE"&&item.authority==="OFFICIAL_DEVELOPER"&&item.accessStatus==="ALLOWED"&&item.url);
 if(!source){status.textContent="В паспорте нет зарегистрированного официального сайта застройщика.";return;}
 const requestedPassportId=state.passportId,expectedVersion=state.version;button.disabled=true;status.textContent="Собираем страницы и загружаем найденные DOCX/RTF-документы…";
 try{
  const response=await fetch("/api/property-passport/collect",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({passport:state.passport,seedUrl:source.url,sourceId:source.id,versionNumber:expectedVersion+1,pageAssignments:[]})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось собрать сайт застройщика");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState={...state,passport:data.passport,version:data.persistence.version,status:"DRAFT"};
  
  passportRenderReviewCards(data.passport.facts||[]);passportRenderApplicability();passportRenderCopyLotOptions();passportRenderDocxArtifactOptions(data.collection.downloadedDocuments?.[0]?.artifactId);passportRenderLeadMagnetChoices();
  await passportRefreshVersions();await passportRefreshFactRegistry();
  const collectedDocxId=data.collection.downloadedDocuments?.[0]?.artifactId;
  if(collectedDocxId)await passportLoadStoredDocxExtraction(collectedDocxId);
  passportRenderDeveloperPageMappings(data.collection.unassignedPages||[]);
  status.textContent="Сохранена версия v"+data.persistence.version+": кандидатов фактов "+(data.collection.factCandidates||[]).length+", DOCX/RTF загружено "+(data.collection.downloadedDocuments||[]).length+", документов обнаружено "+(data.collection.discoveredDocuments||[]).length+", страниц без привязки "+(data.collection.unassignedPages||[]).length+". Проверьте извлечённые фрагменты и кандидаты.";
  passportStatus.textContent="Сбор сайта завершён. Создана новая DRAFT-версия паспорта.";
 }catch(error){status.textContent=error instanceof Error?error.message:"Ошибка сбора сайта";}
 finally{button.disabled=false;}
});
passportUploadButton.addEventListener("click",async()=>{
 if(!passportWorkspaceState){passportStatus.textContent="Сначала создайте паспорт.";return;}
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 let nextExpectedVersion=expectedVersion;
 const fileInput=document.getElementById("passport-docx-file");
 const files=Array.from(fileInput.files||[]);
 if(!files.length){passportStatus.textContent="Выберите один или несколько DOCX- или RTF-файлов.";return;}
 if(files.length>10){passportStatus.textContent="За один раз можно загрузить не более 10 документов.";return;}
 const invalid=files.find(file=>(!file.name.toLowerCase().endsWith(".docx")&&!file.name.toLowerCase().endsWith(".rtf"))||file.size<1||file.size>5*1024*1024);
 if(invalid){passportStatus.textContent="Проверьте файл "+invalid.name+": нужен DOCX или RTF размером от 1 байта до 5 МБ.";return;}
 passportUploadButton.disabled=true;
 let uploaded=0,serverCommitted=0,lastData=null;
 try{
  for(const file of files){
   if(passportWorkspaceState?.passportId!==requestedPassportId)throw new Error("Паспорт изменился во время загрузки. Оставшиеся файлы не отправлены.");
   const expectedVersion=uploaded?nextExpectedVersion:passportWorkspaceState.version,fileExpectedVersion=expectedVersion;
   passportStatus.textContent="Загружаем документ "+(uploaded+1)+" из "+files.length+": "+file.name+"…";
   const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
   for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
   const contentBase64=btoa(binary);
   const response=await fetch('/api/property-passport/'+encodeURIComponent(requestedPassportId)+'/documents',{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify((()=>{const requestBody={fileName:file.name,contentBase64,expectedVersion};if(uploaded)requestBody.expectedVersion=fileExpectedVersion;return requestBody;})())});
   const data=await response.json();if(!response.ok)throw new Error(data.error||("Не удалось обработать "+file.name));
   serverCommitted++;
   if(!uploaded&&(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion))throw new Error("Паспорт изменился во время загрузки.");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==fileExpectedVersion)throw new Error("Версия паспорта изменилась во время загрузки. Повторите загрузку оставшихся файлов.");
   passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;nextExpectedVersion=data.version.version;passportWorkspaceState.status=data.version.status||"DRAFT";
   if(passportWorkspaceState?.version!==data.version.version)return;
   
   passportRenderDocxArtifactOptions(data.artifactId);
   passportDocumentBlocks=data.extraction.blocks||[];
   passportRenderMappingRows(passportDocumentBlocks);
   passportReviewFields.hidden=false;
   document.getElementById("passport-extraction-meta").textContent=(data.extraction.diagnostics?.blockCount||0)+" блоков · "+(data.extraction.diagnostics?.tableCount||0)+" таблиц · "+(data.extraction.diagnostics?.cellCount||0)+" ячеек · "+file.name;
   document.getElementById("passport-download-original").href='/api/property-passport/'+encodeURIComponent(requestedPassportId)+'/artifacts/'+encodeURIComponent(data.artifactId);
   if(data.extraction.warnings?.length)passportCandidateResults.innerHTML='<article class="result"><strong>Замечания парсера</strong><ul class="issues">'+data.extraction.warnings.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul></article>';
   uploaded++;lastData=data;
  }
  await passportRefreshFactRegistry();
  await passportRefreshVersions();
  if(passportWorkspaceState?.passportId!==requestedPassportId)return;
  fileInput.value="";
  passportStatus.textContent="Загружено документов: "+uploaded+". Последний документ выбран для сопоставления; остальные доступны в списке документов. Однозначные поля предложены автоматически; проверьте их и вручную сопоставьте только оставшиеся фрагменты. Все значения остаются кандидатами до проверки.";
 }catch(error){
  if(passportWorkspaceState?.passportId===requestedPassportId){
   if(serverCommitted)fileInput.value="";
   try{
    if(serverCommitted){
     const latestResponse=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId),{cache:"no-store"});
     const latestData=await latestResponse.json();
     if(latestResponse.ok&&passportWorkspaceState?.passportId===requestedPassportId){
      passportWorkspaceState.passport=latestData.passport;passportWorkspaceState.version=latestData.version.version;passportWorkspaceState.status=latestData.version.status||"DRAFT";
      passportRenderSubjectOptions();passportRenderApplicability();passportRenderManualFactOptions();passportRenderCopyLotOptions();passportRenderDocxArtifactOptions(lastData?.artifactId);
      if(lastData?.artifactId)await passportLoadStoredDocxExtraction(lastData.artifactId);
      await passportRefreshFactRegistry();await passportRefreshVersions();
     }
    }
   }catch{}
   passportStatus.textContent=(serverCommitted?"Сохранено документов: "+serverCommitted+" из "+files.length+". Состояние паспорта обновлено; выберите только оставшиеся документы для повторной загрузки. ":"")+ (error instanceof Error?error.message:"Не удалось загрузить документы");
  }
 }finally{passportUploadButton.disabled=false;}
});
const passportInventoryImportButton=document.getElementById("passport-inventory-csv-import"),passportInventoryFileInput=document.getElementById("passport-inventory-csv-file"),passportInventoryReport=document.getElementById("passport-inventory-csv-report");
passportInventoryReport.addEventListener("click",async(event)=>{
 if(!(event.target instanceof Element))return;
 const action=event.target.closest("button[data-generate-changed-lots]");
 if(!action)return;
 const changedIds=[...passportPendingChangedLotIds];
 if(!changedIds.length){passportInventoryReport.textContent="Нет актуального списка изменившихся квартир.";return;}
 if(passportWorkspaceState?.status!=="APPROVED"){passportInventoryReport.textContent="Сначала утвердите текущую версию паспорта. После утверждения этот список изменившихся квартир сохранится.";return;}
 action.disabled=true;
 try{await passportGenerateBatch(changedIds);}finally{action.disabled=false;}
});
passportInventoryImportButton.addEventListener("click",async()=>{
 if(!passportWorkspaceState){passportInventoryReport.textContent="Сначала откройте паспорт ЖК.";return;}
 const file=passportInventoryFileInput.files?.[0];if(!file){passportInventoryReport.textContent="Выберите CSV- или XLSX-файл.";return;}
 const lowerName=file.name.toLowerCase();if((!lowerName.endsWith(".csv")&&!lowerName.endsWith(".xlsx"))||file.size<1||file.size>5*1024*1024){passportInventoryReport.textContent="Нужен CSV или XLSX размером от 1 байта до 5 МБ.";return;}
 const passportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 passportInventoryImportButton.disabled=true;passportInventoryReport.textContent="Проверяем строки и импортируем квартиры…";
 try{
  const bytes=new Uint8Array(await file.arrayBuffer());let binary="";
  for(let offset=0;offset<bytes.length;offset+=0x8000)binary+=String.fromCharCode(...bytes.subarray(offset,offset+0x8000));
  const response=await fetch("/api/property-passport/"+encodeURIComponent(passportId)+"/inventory-file",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fileName:file.name,contentBase64:btoa(binary),expectedVersion})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось импортировать квартирный реестр.");
  if(data.duplicateFile){
   const restoredChangedIds=passportRestorePendingChangedLots(passportId,passportWorkspaceState.version,passportWorkspaceState.passport?.lots||[]);
   passportRenderPendingChangedLotAction(restoredChangedIds.length?"Файл уже импортирован. Восстановлен список изменившихся квартир; повторный импорт не требуется.":"Этот файл уже импортирован в паспорт. Новая версия не создавалась; актуального списка для выборочной генерации нет.");
   return;
  }
  if(passportWorkspaceState?.passportId!==passportId||passportWorkspaceState?.version!==expectedVersion)throw new Error("Паспорт изменился во время импорта. Обновите рабочее пространство.");
  passportApproveButton.disabled=false;passportApproveButton.textContent="Утвердить текущую версию паспорта";document.getElementById("passport-approval-status").textContent="Импорт создал новую DRAFT-версию. Проверьте и утвердите её перед массовой генерацией.";
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status||"DRAFT";
  passportRenderSubjectOptions();passportRenderApplicability();passportRenderManualFactOptions();passportRenderCopyLotOptions();
  await passportRefreshFactRegistry();await passportRefreshVersions();
  passportInventoryFileInput.value="";
  const errorHtml=(data.errors||[]).map(item=>"<li>Строка "+esc(item.row)+": "+esc(item.message)+"</li>").join("");
  const warningHtml=(data.warnings||[]).map(item=>"<li>"+esc(item)+"</li>").join("");
  const changedIds=(data.changedLotIds||[]).map(id=>String(id));
  passportPendingChangedLotIds=changedIds;passportPendingChangedLotIdsVersion=data.version.version;passportPendingChangedLotIdsPassportId=passportId;passportPersistPendingChangedLots();
  const changedSummary=changedIds.length
   ?"<p><strong>Квартиры с изменениями:</strong> "+esc(changedIds.join(", "))+"</p><button class='copy' type='button' data-generate-changed-lots>Сгенерировать объявления только для изменившихся квартир ("+esc(changedIds.length)+")</button>"
   :"<p>Изменений в характеристиках существующих квартир нет. Повторная генерация не требуется.</p>";
  passportInventoryReport.innerHTML="<strong>Импорт завершён.</strong> Строк обработано: "+esc(data.importedRows)+"; новых корпусов: "+esc(data.createdBuildings)+"; новых квартир: "+esc(data.createdLots)+"; изменившихся существующих квартир: "+esc(data.updatedLots)+"; без изменений: "+esc(data.unchangedLots)+"; пропущено строк: "+esc(data.skippedRows)+
   changedSummary+(errorHtml?"<ul class='issues'>"+errorHtml+"</ul>":"")+(warningHtml?"<ul class='issues'>"+warningHtml+"</ul>":"")+
   "<p>Импортированные значения подтверждены владельцем загрузки и доступны генератору. Автор, дата и исходные ячейки сохранены; для цены и наличия дата загрузки фиксируется как дата проверки. Файл не подтверждает право агентства на продажу.</p>";
  passportStatus.textContent="Квартирный реестр сохранён в новой версии паспорта v"+data.version.version+".";
 }catch(error){passportInventoryReport.textContent=error instanceof Error?error.message:"Ошибка импорта квартир.";}
 finally{passportInventoryImportButton.disabled=false;}
});
passportMapButton.addEventListener("click",async()=>{
 if(!passportWorkspaceState||!passportArtifactId)return;
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version,requestedArtifactId=passportArtifactId;
 const mappings=[];
 passportMappingRows.querySelectorAll("[data-passport-mapping]").forEach(select=>{
  if(!select.value)return;
  const [scope,fieldKey,subjectId]=select.value.split("|");
  if(scope&&fieldKey&&subjectId)mappings.push({locator:select.dataset.locator,fieldKey,scope,subjectId,...(select.dataset.unit&&select.dataset.unitFieldKey===fieldKey?{unit:select.dataset.unit}:{})});
 });
 if(!mappings.length){passportStatus.textContent="Выберите хотя бы одно сопоставление.";return;}
 passportMapButton.disabled=true;passportStatus.textContent="Сохраняем выбранные характеристики как кандидаты…";
 try{
  const response=await fetch('/api/property-passport/'+encodeURIComponent(requestedPassportId)+'/artifacts/'+encodeURIComponent(requestedArtifactId)+'/map',{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mappings,expectedVersion})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сопоставить факты");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion||passportArtifactId!==requestedArtifactId)return;
  const latestResponse=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId),{cache:"no-store"});const latestData=await latestResponse.json();if(!latestResponse.ok)throw new Error(latestData.error||"Не удалось обновить паспорт");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion||passportArtifactId!==requestedArtifactId)return;
  passportWorkspaceState.passport=latestData.passport;passportWorkspaceState.version=latestData.version.version;
  passportCandidateResults.innerHTML=(data.factCandidates||[]).length?"":'<p class="muted">Ни одно сопоставление не прошло проверку. Проверьте локаторы и ключи.</p>';
  passportRenderReviewCards(data.factCandidates||[]);
  passportRenderApplicability();
  await passportRefreshFactRegistry();
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==latestData.version.version||passportArtifactId!==requestedArtifactId)return;
  passportStatus.textContent="Создана новая DRAFT-версия. Кандидатов: "+(data.factCandidates||[]).length+". Ничего не подтверждено автоматически.";
  await passportRefreshVersions();
 }catch(error){if(passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion&&passportArtifactId===requestedArtifactId)passportStatus.textContent=error.message;}
 finally{passportMapButton.disabled=false;}
});
document.getElementById("passport-refresh-versions").addEventListener("click",passportRefreshVersions);
function passportRenderLeadMagnetChoices(){
 const passport=passportWorkspaceState?.passport,artifactSelect=document.getElementById("passport-lead-magnet-artifact"),subjectSelect=document.getElementById("passport-lead-magnet-subject"),saveButton=document.getElementById("passport-lead-magnet-save");
 if(!passport){artifactSelect.innerHTML='<option value="">Откройте паспорт</option>';subjectSelect.innerHTML='<option value="">Откройте паспорт</option>';saveButton.disabled=true;return;}
 const used=new Set((passport.media||[]).filter(item=>item.leadMagnet&&item.artifactId).map(item=>item.artifactId));
 const artifacts=(passport.artifacts||[]).filter(item=>!used.has(item.id));
 artifactSelect.innerHTML='<option value="">Выберите артефакт</option>'+artifacts.map(item=>'<option value="'+esc(item.id)+'">'+esc(item.mediaType)+' · '+esc(item.id)+'</option>').join("");
 const subjects=[{scope:"COMPLEX",id:passport.complex.id,label:"ЖК · "+passport.complex.name},...(passport.buildings||[]).map(item=>({scope:"BUILDING",id:item.id,label:"Корпус · "+item.name})),...(passport.lots||[]).map(item=>({scope:"LOT",id:item.id,label:"Квартира · "+item.unitReference}))];
 subjectSelect.innerHTML='<option value="">Выберите объект</option>'+subjects.map(item=>'<option value="'+esc(item.scope+"|"+item.id)+'">'+esc(item.label)+'</option>').join("");
 saveButton.disabled=artifacts.length===0;
}
document.getElementById("passport-lead-magnet-save").addEventListener("click",async()=>{
 if(!passportWorkspaceState)return;
 const artifactId=document.getElementById("passport-lead-magnet-artifact").value;
 const [subjectScope,subjectId]=document.getElementById("passport-lead-magnet-subject").value.split("|");
 const payload={
  expectedVersion:passportWorkspaceState.version,artifactId,subjectScope,subjectId,
  kind:document.getElementById("passport-lead-magnet-kind").value,
  title:document.getElementById("passport-lead-magnet-title").value.trim(),
  deliverableSummary:document.getElementById("passport-lead-magnet-summary").value.trim(),
 };
 if(!artifactId||!subjectScope||!subjectId||!payload.title||!payload.deliverableSummary){document.getElementById("passport-lead-magnet-status").textContent="Выберите существующий материал, объект и укажите конкретную пользу для покупателя.";return;}
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version,button=document.getElementById("passport-lead-magnet-save"),status=document.getElementById("passport-lead-magnet-status");
 button.disabled=true;status.textContent="Сохраняем выбранное предложение в паспорте…";
 try{
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/lead-magnet",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось привязать презентацию.");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status;passportWorkspaceState.passport=data.passport;
  status.textContent=data.note;passportStatus.textContent="Создана версия v"+data.version.version+". Выбранное предложение доступно генератору объявлений.";
  passportRenderLeadMagnetChoices();await passportRefreshVersions();await passportRefreshFactRegistry();
 }catch(error){if(passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion)status.textContent=error instanceof Error?error.message:"Не удалось привязать выбранный материал.";}
 finally{if(passportWorkspaceState?.passportId===requestedPassportId)passportRenderLeadMagnetChoices();}
});
document.getElementById("passport-candidate-results").addEventListener("click",async event=>{
 const button=event.target.closest("[data-fact-action]");if(!button||!passportWorkspaceState)return;
 const card=button.closest("[data-passport-fact]"),action=button.dataset.factAction;
 const rationale=card.querySelector("[data-review-rationale]").value.trim(),value=card.querySelector("[data-review-value]").value.trim();
 if(action!=="APPROVE"&&!rationale){passportStatus.textContent="Укажите основание решения.";return;}
 if(action==="CORRECT"&&!value){passportStatus.textContent="Укажите исправленное значение.";return;}
 const requestedPassportId=passportWorkspaceState.passportId,expectedVersion=passportWorkspaceState.version;
 button.disabled=true;passportStatus.textContent="Сохраняем решение менеджера в новую версию…";
 try{
  const payload={expectedVersion,factId:card.dataset.passportFact,action,...(action!=="APPROVE"?{rationale}:{}),...(action==="CORRECT"?{value}: {})};
  const response=await fetch("/api/property-passport/"+encodeURIComponent(requestedPassportId)+"/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось сохранить решение");
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==expectedVersion)return;
  passportWorkspaceState.passport=data.passport;passportWorkspaceState.version=data.version.version;passportWorkspaceState.status=data.version.status||"DRAFT";
  passportRenderReviewCards(data.passport.facts||[]);
  passportRenderApplicability();
  await passportRefreshFactRegistry();
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==data.version.version)return;
  passportStatus.textContent=(action==="RECHECK"?"Актуальность перепроверена, факт остался кандидатом. ":action==="CORRECT"?"Исправление добавлено как отдельное наблюдение. ":"Решение сохранено. ")+"Создана DRAFT-версия v"+data.version.version+". Остальные факты нужно проверить отдельно.";
  if(passportWorkspaceState?.passportId!==requestedPassportId||passportWorkspaceState?.version!==data.version.version)return;
  await passportRefreshVersions();
 }catch(error){if(typeof requestedPassportId==="string"&&passportWorkspaceState?.passportId===requestedPassportId&&passportWorkspaceState?.version===expectedVersion)passportStatus.textContent=error.message;button.disabled=false;}
});



const avitoReadSyncRefresh=document.getElementById("avito-read-sync-refresh");
if(avitoReadSyncRefresh){
 const output=document.getElementById("avito-read-sync-output");
 const statusText=document.getElementById("avito-read-sync-updated");
 const errorText=document.getElementById("avito-read-sync-error");
 const safe=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const count=value=>value===null||value===undefined?"нет данных":Number(value).toLocaleString("ru-RU");
 const date=value=>value?new Date(value).toLocaleString("ru-RU"):"нет данных";
 const rubles=value=>value===null||value===undefined?"нет данных":(Number(value)/100).toLocaleString("ru-RU",{maximumFractionDigits:2})+" ₽";
 const stageLabel=value=>({SUCCEEDED:"Успешно",INCOMPLETE:"Неполный снимок",FAILED:"Ошибка",RUNNING:"Выполняется"}[value]||"Нет сохранённого запуска");
 const card=(title,status,details)=>'<article class="analytics-kpi" style="grid-column:span 1"><strong style="font-size:15px">'+safe(title)+'</strong><span style="display:block;margin:6px 0;font-weight:750;color:#354634">'+safe(stageLabel(status))+'</span><span>'+details+'</span></article>';
 const refresh=async()=>{
  avitoReadSyncRefresh.disabled=true;errorText.textContent="";statusText.textContent="Читаем сохранённое состояние…";
  try{
   const response=await fetch("/api/avito/read-sync/status",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin"});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось прочитать статус.");
   const inventory=data.inventory;
   const stats=data.statistics;
   const inventoryDetails=inventory
    ?'Последняя попытка: '+safe(date(inventory.completedAt||inventory.startedAt))+'<br>Страниц: '+count(inventory.pagesRead)+' · объявлений: '+count(inventory.recordsSeen)+' · сохранено наблюдений: '+count(inventory.observationsSaved)+'<br>'+(inventory.snapshotComplete?"Снимок полный.":"Отсутствие объявлений не подтверждено.")+(inventory.errorCode?"<br>Код: "+safe(inventory.errorCode):"")
    :"Попыток синхронизации пока нет.";
   const statsMetrics=stats?.metrics;
   const statsDetails=stats
    ?'Последняя попытка: '+safe(date(stats.completedAt||stats.startedAt))+'<br>Окно: '+safe(date(stats.windowFrom))+' — '+safe(date(stats.windowTo))+'<br>Получено: '+count(stats.received)+' / '+count(stats.requested)+' · сохранено: '+count(stats.saved)+'<br>Окон метрик: '+count(statsMetrics?.windows)+' · показы: '+count(statsMetrics?.impressions)+' · просмотры: '+count(statsMetrics?.views)+' · контакты: '+count(statsMetrics?.contacts)+'<br>Расход: '+rubles(statsMetrics?.spendKopecks)+' · продвижение: '+rubles(statsMetrics?.promoSpendKopecks)+(stats.errorCode?"<br>Код: "+safe(stats.errorCode):"")
    :"Попыток синхронизации статистики для этого аккаунта пока нет.";
   output.innerHTML=card("Инвентарь",inventory?.status,inventoryDetails)+card("Статистика",stats?.status,statsDetails);
   statusText.textContent="Обновлено: "+new Date().toLocaleString("ru-RU")+". Источники: сохранённые записи PostgreSQL.";
  }catch(error){output.innerHTML="";statusText.textContent="Состояние не загружено.";errorText.textContent=error instanceof Error?error.message:"Ошибка чтения статуса.";}
  finally{avitoReadSyncRefresh.disabled=false;}
 };
 avitoReadSyncRefresh.addEventListener("click",refresh);
}
const analyticsForm=document.getElementById("listing-analytics-form");
if(analyticsForm){
 const analyticsStatus=document.getElementById("analytics-status");
 const analyticsError=document.getElementById("analytics-error");
 const analyticsOutput=document.getElementById("analytics-output");
 const analyticsText=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 const analyticsNumber=id=>{const value=document.getElementById(id).value.trim();return value===""?undefined:Number(value);};
 const analyticsPercent=value=>(value*100).toLocaleString("ru-RU",{maximumFractionDigits:2})+"%";
 const analyticsFeatureNames={
  TITLE_HAS_NUMERIC_DETAIL:"Числовая конкретика в заголовке",
  TITLE_HAS_LOCATION_SIGNAL:"Указание локации в заголовке",
  DESCRIPTION_HAS_CTA:"Призыв к действию в описании",
  DESCRIPTION_HAS_HOOK:"Сильное начало описания",
  DESCRIPTION_HAS_STRUCTURE:"Структура описания",
  SEMANTIC_DIVERSITY_HIGH:"Семантическое разнообразие",
  VERIFIED_FACT_COVERAGE_HIGH:"Покрытие подтверждёнными фактами",
  COVER_STRONG:"Сильная обложка",
  PHOTO_COUNT_HIGH:"Количество фотографий",
 };
 const runListingAnalytics=async()=>{
  analyticsError.textContent="";analyticsOutput.hidden=true;analyticsStatus.textContent="Загружаем выборку и рассчитываем сопоставимые группы…";
  const params=new URLSearchParams();
  const complex=document.getElementById("analytics-complex").value.trim();
  const propertyType=document.getElementById("analytics-property-type").value;
  if(complex)params.set("complex",complex);
  if(propertyType)params.set("propertyType",propertyType);
  for(const option of document.getElementById("analytics-rooms").selectedOptions)params.append("rooms",option.value);
  const fields=[["minAreaM2","analytics-min-area"],["maxAreaM2","analytics-max-area"],["minPricePerM2Rubles","analytics-min-sqm"],["maxPricePerM2Rubles","analytics-max-sqm"],["minTotalPriceRubles","analytics-min-total"],["maxTotalPriceRubles","analytics-max-total"]];
  for(const [key,id] of fields){const value=analyticsNumber(id);if(value!==undefined){if(!Number.isFinite(value)||value<0)throw new Error("Проверьте числовые границы фильтров.");params.set(key,String(value));}}
  const response=await fetch("/api/listing-conversion-intelligence?"+params.toString(),{headers:{Accept:"application/json"},cache:"no-store"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить аналитику.");
  document.getElementById("analytics-loaded").textContent=String(data.sample.loaded);
  document.getElementById("analytics-filtered").textContent=String(data.sample.filteredListings);
  document.getElementById("analytics-with-conversion").textContent=String(data.sample.withConversion);
  const adjusted=(data.signals||[]).filter(signal=>typeof signal.adjustedDelta==="number");
  const target=document.getElementById("analytics-adjusted-signals");
  if(adjusted.length){
   target.innerHTML=adjusted.map(signal=>{
    const delta=signal.adjustedDelta,sign=delta>0?"+":"";
    const direction=delta>0?"связано с более высокой конверсией":delta<0?"связано с более низкой конверсией":"разницы не обнаружено";
    const sample=(signal.matchedListingsWithFeature||0)+(signal.matchedListingsWithoutFeature||0);
    return '<div class="analytics-signal"><div><strong>'+analyticsText(analyticsFeatureNames[signal.feature]||signal.feature)+'</strong><small>'+direction+' · '+sample+' объявлений · '+signal.matchedCohorts+' сопоставленных групп</small></div><div class="analytics-delta">'+sign+analyticsPercent(delta)+'</div></div>';
   }).join("");
  }else{
   target.innerHTML='<div class="empty" style="padding:24px"><strong>Пока недостаточно сопоставимых данных</strong>В этой выборке нет признаков, прошедших минимальные требования по числу объявлений и группам сравнения. Расширьте период или сегмент, не смешивая несопоставимые объекты.</div>';
  }

  const diagnosticTarget=document.getElementById("analytics-listing-diagnostics");
  const diagnosticRows=(data.diagnostics||[]).slice().sort((a,b)=>{
   const rank={VIEW_TO_CONTACT:0,IMPRESSION_TO_VIEW:1,INSUFFICIENT_DATA:2,NO_CLEAR_GAP:3};
   return rank[a.weakestStage]-rank[b.weakestStage];
  }).slice(0,30);
  diagnosticTarget.innerHTML=diagnosticRows.length?diagnosticRows.map(item=>{
   const pct=value=>value===undefined?"—":analyticsPercent(value);
   const stage=item.weakestStage==="VIEW_TO_CONTACT"?"Просмотр → контакт":item.weakestStage==="IMPRESSION_TO_VIEW"?"Показ → просмотр":item.weakestStage==="NO_CLEAR_GAP"?"Явного отставания нет":"Недостаточно данных";
   return '<article class="analytics-listing"><div class="analytics-listing-head"><strong>'+analyticsText(item.listingId)+'</strong><span>'+analyticsText(stage)+'</span></div><div class="analytics-listing-metrics"><span>Показы: <b>'+analyticsText(item.impressions??"—")+'</b></span><span>Просмотры: <b>'+analyticsText(item.views??"—")+'</b></span><span>Контакты: <b>'+analyticsText(item.contacts??"—")+'</b></span><span>Показ → просмотр: <b>'+pct(item.impressionToViewRate)+'</b></span><span>Просмотр → контакт: <b>'+pct(item.viewToContactRate)+'</b></span><span>Похожих объявлений: <b>'+analyticsText(item.peerListings)+'</b></span></div><p>'+analyticsText(item.interpretation)+'</p><small>'+analyticsText(item.recommendation)+'</small></article>';
  }).join(""):'<p class="hint">В выбранном сегменте пока нет объявлений для индивидуальной диагностики.</p>';
  document.getElementById("analytics-evidence-note").textContent="Загружено "+data.sample.loaded+" снимков; фильтрам соответствуют "+data.sample.filteredListings+" уникальных объявлений; измеренная view-to-contact конверсия есть у "+data.sample.withConversion+" объявлений. Скорректированные различия показываются только при наличии всех шести характеристик и минимум двух сопоставленных групп. Даже такой результат остаётся наблюдательной ассоциацией: он не доказывает, что именно текст вызвал изменение конверсии. Не учитываются автоматически все возможные внешние факторы — продвижение, позиция в выдаче, сезонность и скорость обработки.";
  analyticsOutput.hidden=false;analyticsStatus.textContent="Анализ завершён. Показываем только выводы, прошедшие правила сопоставимости.";
 };
 analyticsForm.addEventListener("submit",event=>{event.preventDefault();runListingAnalytics().catch(error=>{analyticsOutput.hidden=true;analyticsStatus.textContent="Анализ не выполнен.";analyticsError.textContent=error instanceof Error?error.message:"Неизвестная ошибка аналитики.";});});
 document.getElementById("analytics-reset").addEventListener("click",()=>{analyticsForm.reset();analyticsError.textContent="";analyticsOutput.hidden=true;analyticsStatus.textContent="Фильтры сброшены. Запустите анализ, чтобы увидеть общую выборку.";});
}
</script></body></html>`;

const avitoConversationsHtml = String.raw`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Переписки Авито · Content Studio</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f4f5f1;color:#20231f;font:14px Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
header{display:flex;justify-content:space-between;align-items:center;padding:20px 28px;background:#fff;border-bottom:1px solid #e5e8e1}
a{color:#405a43;text-decoration:none;font-weight:650}.wrap{max-width:1180px;margin:26px auto;padding:0 20px}
h1{font-size:26px;margin:0 0 6px;letter-spacing:-.03em}.muted{color:#788075;font-size:12px}
.layout{display:grid;grid-template-columns:360px 1fr;gap:16px;margin-top:20px;align-items:start}
.panel{background:#fff;border:1px solid #e5e8e1;border-radius:14px;overflow:hidden}.panel h2{font-size:14px;margin:0;padding:16px;border-bottom:1px solid #edf0e9}
#list{max-height:72vh;overflow:auto}.chat{display:block;width:100%;text-align:left;background:#fff;border:0;border-bottom:1px solid #edf0e9;border-radius:0;padding:14px 16px;cursor:pointer;color:inherit}.chat:hover,.chat.active{background:#f1f5ee}.chat strong{display:block;margin-bottom:6px}.chat small{display:block;color:#788075;margin-top:5px}
#messages{padding:16px;min-height:320px;max-height:72vh;overflow:auto}.message{border:1px solid #e6e9e2;border-radius:12px;padding:12px;margin:0 0 10px;max-width:88%;white-space:pre-wrap;overflow-wrap:anywhere;background:#fafbf9}.message.out{margin-left:auto;background:#edf3e9}.message small{display:block;color:#788075;margin-bottom:7px}.empty{padding:28px;color:#788075;text-align:center}.toolbar{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 16px;border-top:1px solid #edf0e9}.toolbar button{border:1px solid #dfe4da;background:#f7f8f5;border-radius:8px;padding:8px 12px;cursor:pointer}.toolbar button:disabled{opacity:.4;cursor:default}
.status{padding:10px 14px;background:#edf2e9;border-radius:9px;color:#4b6047;font-size:12px;margin-top:12px}.error{background:#fff0ed;color:#9a4037}
@media(max-width:760px){header{padding:16px}.wrap{padding:0 12px}.layout{grid-template-columns:1fr}.panel #list{max-height:36vh}#messages{max-height:55vh}.message{max-width:96%}}
</style></head><body>
<header><a href="/">← Content Studio</a><strong>Переписки Авито · только чтение</strong></header>
<main class="wrap"><h1>Переписки с покупателями</h1><div class="muted">История из защищённого хранилища. Сообщения не отправляются, статус прочтения не меняется.</div>
<div id="status" class="status">Загружаю переписки…</div>
<div class="layout"><section class="panel"><h2>Диалоги</h2><div id="list"></div><div class="toolbar"><button id="prev">Назад</button><span id="list-page" class="muted">Страница 1</span><button id="next">Далее</button></div></section>
<section class="panel"><h2 id="conversation-title">Выберите диалог</h2><div id="messages"><div class="empty">Выберите диалог слева, чтобы открыть историю сообщений.</div></div><div class="toolbar"><span id="history-status" class="muted">—</span><button id="more" disabled>Загрузить ещё</button></div></section></div></main>
<script>
const statusNode=document.getElementById("status"),listNode=document.getElementById("list"),messagesNode=document.getElementById("messages");
let listOffset=0,selectedId=null,messageOffset=0,selectedHistoryComplete=false;
const limit=50;
function status(text,error=false){statusNode.textContent=text;statusNode.className=error?"status error":"status";}
function formatDate(value){if(!value)return "Дата неизвестна";const date=new Date(value);return Number.isNaN(date.getTime())?"Дата неизвестна":date.toLocaleString("ru-RU");}
function addText(parent,tag,className,value){const node=document.createElement(tag);if(className)node.className=className;node.textContent=value;parent.append(node);return node;}
async function loadList(){
 status("Загружаю переписки…");
 try{
  const response=await fetch("/api/avito/conversations?limit="+limit+"&offset="+listOffset,{credentials:"same-origin"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить переписки");
  listNode.replaceChildren();
  for(const chat of data.conversations){
   const button=document.createElement("button");button.className="chat"+(chat.id===selectedId?" active":"");button.type="button";
   const title=chat.listingExternalItemId?"Объявление №"+chat.listingExternalItemId:"Диалог Авито";
   addText(button,"strong","",title);
   addText(button,"span","muted",formatDate(chat.lastMessageAt||chat.updatedAt||chat.createdAt));
   addText(button,"small","",chat.historyComplete?"История синхронизирована полностью":"История может быть неполной");
   button.addEventListener("click",()=>openConversation(chat));listNode.append(button);
  }
  if(!data.conversations.length)addText(listNode,"div","empty","Переписок пока нет.");
  document.getElementById("list-page").textContent="Страница "+(Math.floor(listOffset/limit)+1);
  document.getElementById("prev").disabled=listOffset===0;
  document.getElementById("next").disabled=data.conversations.length<limit;
  status("Загружено диалогов: "+data.conversations.length);
 }catch(error){status(error instanceof Error?error.message:"Ошибка загрузки",true);}
}
async function loadMessages(append=false){
 if(!selectedId)return;
 const offset=append?messageOffset:0;
 try{
  const response=await fetch("/api/avito/conversations/"+encodeURIComponent(selectedId)+"/messages?limit="+limit+"&offset="+offset,{credentials:"same-origin"});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Не удалось загрузить сообщения");
  if(!append)messagesNode.replaceChildren();
  const cards=[];
  for(const message of data.messages.slice().reverse()){
   const card=document.createElement("article");card.className="message "+message.direction;
   addText(card,"small","",formatDate(message.occurredAt)+" · "+(message.direction==="in"?"Покупатель":"Исходящее"));
   const content=message.content===undefined?"[Содержимое сообщения не сохранено]":typeof message.content==="string"?message.content:JSON.stringify(message.content,null,2);
   addText(card,"div","",content);cards.push(card);
  }
  if(append)messagesNode.prepend(...cards);else messagesNode.append(...cards);
  messageOffset=offset+data.messages.length;
  selectedHistoryComplete=data.conversation.historyComplete;
  document.getElementById("history-status").textContent=selectedHistoryComplete?"Полная история":"История неполная или требует досинхронизации";
  document.getElementById("more").disabled=data.messages.length<limit;
  if(!data.messages.length&&!append)addText(messagesNode,"div","empty","В этой переписке пока нет сохранённых сообщений.");
  status("Сообщения загружены из локального хранилища.");
 }catch(error){status(error instanceof Error?error.message:"Ошибка чтения сообщений",true);}
}
function openConversation(chat){
 selectedId=chat.id;messageOffset=0;
 document.getElementById("conversation-title").textContent=chat.listingExternalItemId?"Объявление №"+chat.listingExternalItemId:"Диалог Авито";
 document.getElementById("history-status").textContent=chat.historyComplete?"Полная история":"История неполная или требует досинхронизации";
 loadList();loadMessages(false);
}
document.getElementById("prev").addEventListener("click",()=>{listOffset=Math.max(0,listOffset-limit);loadList();});
document.getElementById("next").addEventListener("click",()=>{listOffset+=limit;loadList();});
document.getElementById("more").addEventListener("click",()=>loadMessages(true));
loadList();
</script></body></html>`;

function sendJson(res: import("node:http").ServerResponse, status: number, value: unknown): void {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(value));
}
function readRawBody(req: import("node:http").IncomingMessage, maxBytes = 10 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks:Buffer[]=[];let total=0,tooLarge=false;
    req.on("data",(chunk:Buffer)=>{total+=chunk.length;if(total>maxBytes){tooLarge=true;chunks.length=0;return;}if(!tooLarge)chunks.push(chunk);});
    req.on("end",()=>tooLarge?reject(new Error("Файл превышает допустимый размер 10 МБ")):resolve(Buffer.concat(chunks,total)));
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
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(name + " должен быть положительным числом");
  return parsed;
}
function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const result = value.trim();
  return result || undefined;
}
function parseBuyerBriefInput(raw: Record<string, unknown>): BuyerBriefInput | undefined {
  const audienceContext = optionalText(raw.buyerAudienceContext);
  const primaryGoal = optionalText(raw.buyerPrimaryGoal);
  const parseLines = (value: unknown, label: string): string[] => {
    if (typeof value !== "string") return [];
    const items = value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (items.length > 10 || items.some((item) => item.length > 240)) {
      throw new Error(label + ": не более 10 пунктов, каждый до 240 символов");
    }
    return items;
  };
  const hardRequirements = parseLines(raw.buyerHardRequirements, "Обязательные требования");
  const preferences = parseLines(raw.buyerPreferences, "Предпочтения");
  const concerns = parseLines(raw.buyerConcerns, "Опасения и возражения");
  const situation = optionalText(raw.buyerSituation);
  const trigger = optionalText(raw.buyerTrigger);
  const financialContext = optionalText(raw.buyerFinancialContext);
  const decisionProgress = optionalText(raw.buyerDecisionProgress);
  const decisionCriteria = parseLines(raw.buyerDecisionCriteria, "Критерии выбора");
  const alternativesConsidered = parseLines(raw.buyerAlternativesConsidered, "Альтернативы");
  const reportedStatements = parseLines(raw.buyerReportedStatements, "Слова покупателя");
  const observedActions = parseLines(raw.buyerObservedActions, "Наблюдавшиеся действия");
  const inferences = parseLines(raw.buyerInferences, "Выводы менеджера");
  const hypotheses = parseLines(raw.buyerHypotheses, "Гипотезы");
  const evidenceSources = new Set(["BUYER_INTERVIEW", "CRM_RECORD", "AVITO_CHAT", "CALL", "VIEWING_FEEDBACK", "MANAGER_NOTE", "SEGMENT_RESEARCH", "MULTIPLE", "UNSPECIFIED"]);
  const evidenceSource = typeof raw.buyerEvidenceSource === "string" && evidenceSources.has(raw.buyerEvidenceSource)
    ? raw.buyerEvidenceSource as BuyerBriefInput["evidenceSource"] : undefined;
  const rawEvidenceDate = optionalText(raw.buyerEvidenceCapturedAt);
  const evidenceCapturedAt = rawEvidenceDate && /^\d{4}-\d{2}-\d{2}$/.test(rawEvidenceDate) &&
    Number.isFinite(Date.parse(rawEvidenceDate + "T12:00:00.000Z"))
    ? new Date(rawEvidenceDate + "T12:00:00.000Z").toISOString() : undefined;
  const freeText = [audienceContext, primaryGoal, situation, trigger, financialContext, decisionProgress];
  if (freeText.some((value) => (value?.length ?? 0) > 480)) {
    throw new Error("Текстовые поля Buyer Brief не должны превышать 480 символов");
  }
  if (!freeText.some(Boolean) && !hardRequirements.length && !preferences.length && !concerns.length &&
      !decisionCriteria.length && !alternativesConsidered.length && !reportedStatements.length &&
      !observedActions.length && !inferences.length && !hypotheses.length && !evidenceSource) {
    return undefined;
  }
  return {
    ...(audienceContext ? { audienceContext } : {}),
    ...(situation ? { situation } : {}),
    ...(trigger ? { trigger } : {}),
    ...(primaryGoal ? { primaryGoal } : {}),
    ...(financialContext ? { financialContext } : {}),
    ...(decisionProgress ? { decisionProgress } : {}),
    ...(hardRequirements.length ? { hardRequirements } : {}),
    ...(preferences.length ? { preferences } : {}),
    ...(decisionCriteria.length ? { decisionCriteria } : {}),
    ...(concerns.length ? { concerns } : {}),
    ...(alternativesConsidered.length ? { alternativesConsidered } : {}),
    ...(reportedStatements.length ? { reportedStatements } : {}),
    ...(observedActions.length ? { observedActions } : {}),
    ...(inferences.length ? { inferences } : {}),
    ...(hypotheses.length ? { hypotheses } : {}),
    ...(evidenceSource ? { evidenceSource } : {}),
    ...(evidenceCapturedAt ? { evidenceCapturedAt } : {}),
  };
}
function makeInput(raw: unknown): { property: Property; facts: VerifiedPropertyFact[]; audience: string; buyerBrief?: BuyerBriefInput; searchIntent?: string; maxTitleLength?: number; city: string; district?: string } {
  if (!isObject(raw)) throw new Error("Некорректная карточка объекта");
  const rooms = optionalNumber(raw.rooms, "Комнатность");
  const area = optionalNumber(raw.area, "Площадь");
  const floor = optionalNumber(raw.floor, "Этаж");
  const floorsTotal = optionalNumber(raw.floorsTotal, "Этажность");
  const price = optionalNumber(raw.price, "Цена");
  const kitchenArea = optionalNumber(raw.kitchenArea, "Площадь кухни");
  if (floor && floorsTotal && floor > floorsTotal) throw new Error("Этаж не может быть выше этажности дома");
  const city = optionalText(raw.city) ?? "";
  const district = optionalText(raw.district);
  if (city.length > 120 || (district?.length ?? 0) > 120) throw new Error("Город и район не должны превышать 120 символов");
  const buyerAudienceContext = optionalText(raw.buyerAudienceContext);
  const buyerPrimaryGoal = optionalText(raw.buyerPrimaryGoal);
  const parseBuyerLines = (value: unknown, label: string): string[] => {
    if (typeof value !== "string") return [];
    const items = value.split(/\r?\n/).map((item) => item.trim()).filter(Boolean);
    if (items.length > 10 || items.some((item) => item.length > 240)) throw new Error(label + ": не более 10 пунктов, каждый до 240 символов");
    return items;
  };
  const buyerHardRequirements = parseBuyerLines(raw.buyerHardRequirements, "Обязательные требования");
  const buyerPreferences = parseBuyerLines(raw.buyerPreferences, "Предпочтения");
  const buyerConcerns = parseBuyerLines(raw.buyerConcerns, "Опасения и возражения");
  if ((buyerAudienceContext?.length ?? 0) > 240 || (buyerPrimaryGoal?.length ?? 0) > 240) throw new Error("Контекст и цель покупателя не должны превышать 240 символов");
  const buyerBrief: BuyerBriefInput | undefined =
    buyerAudienceContext || buyerPrimaryGoal || buyerHardRequirements.length || buyerPreferences.length || buyerConcerns.length
      ? {
          ...(buyerAudienceContext ? { audienceContext: buyerAudienceContext } : {}),
          ...(buyerPrimaryGoal ? { primaryGoal: buyerPrimaryGoal } : {}),
          ...(buyerHardRequirements.length ? { hardRequirements: buyerHardRequirements } : {}),
          ...(buyerPreferences.length ? { preferences: buyerPreferences } : {}),
          ...(buyerConcerns.length ? { concerns: buyerConcerns } : {}),
        }
      : undefined;
  const searchIntent = optionalText(raw.searchIntent);
  if (searchIntent && searchIntent.length > 200) throw new Error("Поисковая фраза не должна превышать 200 символов");
  const maxTitleLength = raw.maxTitleLength === undefined || raw.maxTitleLength === "" ? undefined : Number(raw.maxTitleLength);
  if (maxTitleLength !== undefined && (!Number.isInteger(maxTitleLength) || maxTitleLength < 10 || maxTitleLength > 100)) throw new Error("Некорректный лимит заголовка");
  const observedAt = new Date().toISOString();
  const provenance: Provenance = { source: "operator", sourceRecordId: "content-studio-form", observedAt, verifiedAt: observedAt };
  const facts: VerifiedPropertyFact[] = [];
  const add = (key: string, value: string | number | undefined): void => {
    if (value !== undefined && String(value).trim()) facts.push({ key, value, provenance });
  };
  add("rooms", rooms); add("areaM2", area); add("complex", optionalText(raw.complex));
  add("address", optionalText(raw.address)); add("floor", floor); add("floorsTotal", floorsTotal);
  add("priceRubles", price); add("kitchenAreaM2", kitchenArea);
  const features = typeof raw.features === "string" ? raw.features.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  const transport = typeof raw.transport === "string" ? raw.transport.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  features.forEach((value, i) => add("feature" + (i + 1), value));
  transport.forEach((value, i) => add("transport" + (i + 1), value));
  const id = typeof raw.propertyId === "string" && /^[0-9a-f-]{36}$/i.test(raw.propertyId) ? raw.propertyId : randomUUID();
  const property: Property = {
    id, propertyType: "apartment", status: "UNKNOWN",
    ...(rooms !== undefined ? { rooms } : {}), ...(area !== undefined ? { areaM2: area } : {}),
    ...(kitchenArea !== undefined ? { kitchenAreaM2: kitchenArea } : {}),
    ...(floor !== undefined ? { floor } : {}), ...(floorsTotal !== undefined ? { floorsTotal } : {}),
    ...(price !== undefined ? { priceKopecks: Math.round(price * 100) } : {}),
    ...(optionalText(raw.complex) ? { complex: optionalText(raw.complex) } : {}),
    ...(optionalText(raw.address) ? { address: optionalText(raw.address) } : {}),
    features, advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: transport,
    targetAudiences: [String(raw.audience ?? "Покупатели квартир")], provenance: {},
    createdAt: observedAt, updatedAt: observedAt,
  };
  if (!facts.length) throw new Error("Добавьте хотя бы одну характеристику объекта");
  return { property, facts, audience: String(raw.audience ?? ""), ...(buyerBrief ? { buyerBrief } : {}), city, ...(district ? { district } : {}), ...(searchIntent ? { searchIntent } : {}), ...(maxTitleLength !== undefined ? { maxTitleLength } : {}) };
}


async function executeNewBuildBatch(batchId: string): Promise<void> {
  if (!pool || !contentStore || !newBuildBatchStore) throw new Error("Batch generation storage is unavailable.");
  const batchStore = newBuildBatchStore;
  const run = await batchStore.getRun(batchId);
  if (!run) throw new Error("Batch run not found.");
  const passportStore = new PostgresPropertyPassportStore(pool);
  // A durable batch is bound to the immutable snapshot captured at creation.
  // Resume must load that exact historical version even if a newer passport exists.
  const pinnedPassport = await passportStore.getVersion(run.passportId, run.passportVersion);
  if (!pinnedPassport) {
    throw new Error("Зафиксированная версия паспорта для партии не найдена.");
  }
  if (pinnedPassport.status !== "APPROVED") {
    throw new Error("Массовая генерация разрешена только из утверждённой версии паспорта.");
  }
  const fixtureMode = process.env.CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE === "1" && process.env.NODE_ENV !== "production";
  if (!apiKey && !fixtureMode) throw new Error("На сервере не задан OPENAI_API_KEY");
  const model: CopywriterModel = fixtureMode ? {
    async generate(input) {
      const usedFactKeys = Object.keys(input.allowedFacts).slice(0, 3);
      return input.requiredAngles.map((angle) => ({
        angle,
        title: "Квартира в выбранном корпусе",
        description: "Объявление сформировано из подтверждённых фактов выбранной квартиры.",
        usedFactKeys,
      }));
    },
  } : new OpenAICopywriterModel(apiKey!, modelName);
  const generationContext = run.generationContext;
  const buyerBrief = isObject(generationContext.buyerBrief)
    ? generationContext.buyerBrief as BuyerBriefInput : undefined;
  const brokerPersona = isObject(generationContext.brokerPersona)
    ? generationContext.brokerPersona as unknown as import("../src/application/content/ai-copywriter.js").BrokerPersona : undefined;
  let performanceObservations: Awaited<ReturnType<PostgresListingConversionIntelligenceStore["loadRecent"]>> = [];
  try {
    performanceObservations = listingConversionIntelligenceStore
      ? [...await listingConversionIntelligenceStore.loadRecent(5000)]
      : [];
  } catch {
    // The existing single-lot route also treats conversion context as optional.
  }
  // Pin every lot to the exact passport snapshot captured for this batch.
  const leaseHeartbeats = new Map<string, ReturnType<typeof setInterval>>();
  const pinnedPassportStore = {
    getLatestVersion: async (passportId: string) => passportId === run.passportId ? pinnedPassport : undefined,
    ...(passportStore.getUploadArtifact
      ? { getUploadArtifact: passportStore.getUploadArtifact.bind(passportStore) }
      : {}),
  };
  try {
    await generateNewBuildBatch({
      passportId: run.passportId,
      passportVersion: run.passportVersion,
      selectedLotIds: run.selectedLotIds,
      constructionStage: run.constructionStage,
      generationContextHash: run.generationContextHash,
      concurrency: 4,
      previousResults: await batchStore.loadResumeCheckpoints(batchId),
      claimLot: ({ lotId }) => batchStore.claimLot(batchId, lotId),
      generateLot: async (lotId, leaseToken) => {
        const batchLotIdempotencyKey = newBuildBatchIdempotencyKey(
          run.passportId, run.passportVersion, lotId, run.constructionStage, run.generationContextHash,
        );
        if (!leaseToken) throw new Error("Batch worker lease token is missing.");
        const heartbeat = setInterval(() => {
          void batchStore.heartbeatLot(batchId, lotId, leaseToken).catch((error) => {
            console.error("New-build batch lease refresh failed:", error);
          });
        }, 60_000);
        leaseHeartbeats.set(leaseToken, heartbeat);
        const result = await generateNewBuildVariantsFromLatestPassport(pinnedPassportStore, model, {
          passportId: run.passportId,
          selectedLotId: lotId,
          constructionStage: run.constructionStage,
          ...(typeof generationContext.audience === "string" && generationContext.audience.trim() ? { audience: generationContext.audience.trim() } : {}),
          ...(buyerBrief ? { buyerBrief } : {}),
          ...(brokerPersona ? { brokerPersona } : {}),
        }, performanceObservations);
        if (!brokerPersona) result.issues.push({ code: "agent_profile_missing", severity: "REVIEW", message: "Профиль ответственного агента не настроен. Объявление сохранено как черновик, но не готово к публикации." });
        if (result.status === "BLOCKED") return { result, contentVersionIds: [] as string[], property: undefined, versions: undefined };
        if (!brokerPersona) {
          result.issues.push({ code: "agent_profile_missing", severity: "REVIEW", message: "Профиль ответственного агента не настроен. Черновики партии сохранены, но не готовы к публикации." });
          for (const variant of result.variants) variant.content.complianceStatus = "REVIEW";
        }
        const versions = result.variants.map(({ angle, content, newBuildAcceptance }, batchVariantRank) => ({
          ...content,
          generator: {
            ...content.generator,
            agentProfileConfigured: !!brokerPersona,
            ...(brokerPersona ? { brokerPersona } : {}),
            provider: fixtureMode ? "test" : "openai",
            model: fixtureMode ? "fixture" : modelName,
            angle,
            batchVariantRank,
            batchLotIdempotencyKey,
            passportId: result.passportId,
            passportVersion: result.passportVersion,
            selectedLotId: result.selectedLotId,
            constructionStage: run.constructionStage,
            displayedCharacteristics: [...(result.input?.displayedCharacteristics ?? [])],
            leadMagnetAttestations: [...(result.input?.leadMagnetAssets ?? [])],
            ...(typeof generationContext.audience === "string" && generationContext.audience.trim() ? { audience: generationContext.audience.trim() } : {}),
            ...(buyerBrief ? { buyerBrief } : {}),
            ...(newBuildAcceptance ? { newBuildAcceptance } : {}),
          },
        }));
        return { result, contentVersionIds: [] as string[], property: result.input!.property, versions };
      },
      isBlocked: (value) => value.result.status === "BLOCKED",
      persistLot: async ({ lotId, idempotencyKey, leaseToken, status, result }) => {
        if (!leaseToken) throw new Error("Batch worker lease token is missing.");
        if (status === "GENERATED") {
          if (!result.property || !result.versions?.length) throw new Error("Generated batch draft is missing its persistence payload.");
          result.contentVersionIds = await contentStore.saveBatchDraftWithLease({
            property: result.property,
            versions: result.versions,
            batchId,
            lotId,
            idempotencyKey,
            leaseToken,
          });
          return;
        }
        await batchStore.persistLotResult({
          batchId, lotId, idempotencyKey, leaseToken, status,
          contentVersionIds: [],
          errorMessage: result.result.issues.map((issue) => issue.code + ": " + issue.message).join("; "),
        });
      },
      recordFailure: ({ lotId, leaseToken, error }) => {
        if (!leaseToken) throw new Error("Batch worker lease token is missing.");
        return batchStore.recordLotFailure(batchId, lotId, leaseToken, error);
      },
      releaseLot: ({ leaseToken }) => {
        if (!leaseToken) return;
        const heartbeat = leaseHeartbeats.get(leaseToken);
        if (heartbeat) clearInterval(heartbeat);
        leaseHeartbeats.delete(leaseToken);
      },
    });
  } finally {
    await batchStore.finalizeRun(batchId);
  }
}


function startNewBuildBatchWorker(batchId: string): void {
  if (!newBuildBatchStore || activeNewBuildBatches.has(batchId)) return;
  activeNewBuildBatches.add(batchId);
  void executeNewBuildBatch(batchId).catch(async (error) => {
    const message = error instanceof Error ? error.message : String(error);
    try {
      // A batch-level preflight failure must terminate unclaimed work so the UI
      // does not poll RUNNING forever. Lots with active leases belong to their
      // current workers and are deliberately left untouched.
      await newBuildBatchStore!.failPendingLots(batchId, message);
    } catch (checkpointError) {
      console.error("New-build batch pending-lot failure checkpoint failed:", checkpointError);
    }
    try {
      // Do not mark arbitrary RUNNING lots failed here: this process may no
      // longer own their leases. Expired leases are reclaimed by recovery.
      await newBuildBatchStore!.finalizeRun(batchId);
    } catch (checkpointError) {
      console.error("New-build batch finalization failure:", checkpointError);
    }
    console.error("New-build batch failed:", error);
  }).finally(() => activeNewBuildBatches.delete(batchId));
}

const server = createServer(async (req, res) => {
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  res.setHeader("referrer-policy", "no-referrer");
  res.setHeader("cache-control", "no-store");
  try {
    if (req.method === "GET" && req.url === "/health") {
      sendJson(res, 200, { status: "ok" });
      return;
    }
    // Avito webhook ingress is the only public callback and uses its own secret-path authentication.
    // It must be handled before the operator's Basic Auth gate; the route is inert unless configured.
    if (avitoWebhookIngressConfig && avitoWebhookInboxStore &&
        await handleAvitoWebhookIngress(req, res, avitoWebhookIngressConfig, avitoWebhookInboxStore)) return;
    if (authConfigured && !isValidBasicAuth(req.headers.authorization, accessUsername, accessPassword!)) {
      res.writeHead(401, {
        "content-type": "text/plain; charset=utf-8",
        "www-authenticate": 'Basic realm="Content Studio", charset="UTF-8"',
        "cache-control": "no-store",
      });
      res.end("Требуется авторизация");
      return;
    }
    if (req.method === "GET" && req.url === "/conversations") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(avitoConversationsHtml);
      return;
    }
    const avitoConversationUrl = new URL(req.url ?? "/", "http://content-studio.local");
    const avitoConversationAccountId = Number(process.env.AVITO_USER_ID);
    if (req.method === "GET" && avitoConversationUrl.pathname === "/api/avito/conversations") {
      if (!avitoConversationStore || !Number.isSafeInteger(avitoConversationAccountId) || avitoConversationAccountId <= 0) {
        sendJson(res, 503, { error: "Хранилище переписок или AVITO_USER_ID не настроены." }); return;
      }
      const limit = Number(avitoConversationUrl.searchParams.get("limit") ?? 50);
      const offset = Number(avitoConversationUrl.searchParams.get("offset") ?? 0);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
          !Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) {
        sendJson(res, 400, { error: "Некорректная пагинация переписок." }); return;
      }
      try {
        const conversations = await avitoConversationStore.listConversations({ avitoAccountId: avitoConversationAccountId, limit, offset });
        sendJson(res, 200, {
          conversations: conversations.map(conversation => ({
            id: conversation.id,
            ...(conversation.listingId ? { listingId: conversation.listingId } : {}),
            ...(conversation.listingExternalItemId ? { listingExternalItemId: conversation.listingExternalItemId } : {}),
            ...(conversation.chatType ? { chatType: conversation.chatType } : {}),
            ...(conversation.providerCreatedAt ? { createdAt: conversation.providerCreatedAt } : {}),
            ...(conversation.providerUpdatedAt ? { updatedAt: conversation.providerUpdatedAt } : {}),
            ...(conversation.lastMessageAt ? { lastMessageAt: conversation.lastMessageAt } : {}),
            historyComplete: conversation.historyComplete === true,
          })),
          limit, offset,
        });
      } catch {
        sendJson(res, 503, { error: "Не удалось безопасно загрузить переписки. Проверьте состояние хранилища." });
      }
      return;
    }
    const avitoConversationMessagesMatch = req.method === "GET"
      ? /^\/api\/avito\/conversations\/([A-Za-z0-9_-]+)\/messages$/.exec(avitoConversationUrl.pathname)
      : null;
    if (avitoConversationMessagesMatch) {
      if (!avitoConversationStore || !Number.isSafeInteger(avitoConversationAccountId) || avitoConversationAccountId <= 0) {
        sendJson(res, 503, { error: "Хранилище переписок или AVITO_USER_ID не настроены." }); return;
      }
      const limit = Number(avitoConversationUrl.searchParams.get("limit") ?? 50);
      const offset = Number(avitoConversationUrl.searchParams.get("offset") ?? 0);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
          !Number.isSafeInteger(offset) || offset < 0 || offset > 100_000) {
        sendJson(res, 400, { error: "Некорректная пагинация сообщений." }); return;
      }
      let crypto;
      try { crypto = loadAvitoConversationCryptoConfig(process.env); }
      catch {
        sendJson(res, 503, { error: "Ключи шифрования переписок не настроены." }); return;
      }
      try {
        const page = await readAvitoConversationPage({
          store: avitoConversationStore,
          avitoAccountId: avitoConversationAccountId,
          conversationId: avitoConversationMessagesMatch[1]!,
          encryptionKey: crypto.encryptionKey,
          encryptionKeyVersion: crypto.encryptionKeyVersion,
          encryptionKeys: crypto.encryptionKeys,
          limit, offset,
        });
        if (!page) { sendJson(res, 404, { error: "Переписка не найдена." }); return; }
        sendJson(res, 200, page);
      } catch {
        sendJson(res, 503, { error: "Не удалось безопасно прочитать переписку. Проверьте ключи и состояние хранилища." });
      }
      return;
    }
    if (req.method === "GET" && req.url === "/api/agent-profile") {
      if (!agentProfileStore) { sendJson(res, 503, { error: "Для хранения профиля настройте DATABASE_URL и примените миграцию 0067." }); return; }
      sendJson(res, 200, { profile: await agentProfileStore.get() ?? null });
      return;
    }
    if (req.method === "PUT" && req.url === "/api/agent-profile") {
      if (!agentProfileStore) { sendJson(res, 503, { error: "Для хранения профиля настройте DATABASE_URL и примените миграцию 0067." }); return; }
      const raw = await readBody(req, 10_000);
      try { sendJson(res, 200, { profile: await agentProfileStore.save(raw) }); }
      catch (error) { sendJson(res, 400, { error: error instanceof Error ? error.message : "Не удалось сохранить профиль." }); }
      return;
    }
    if (req.method === "GET" && new URL(req.url ?? "/", "http://content-studio.local").pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(html);
      return;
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

    const avitoReadSyncStatusUrl = new URL(req.url ?? "/", "http://content-studio.local");
    if (req.method === "GET" && avitoReadSyncStatusUrl.pathname === "/api/avito/read-sync/status") {
      if (!avitoReadSyncStatusStore) {
        sendJson(res, 503, { error: "Для статуса синхронизации Avito настройте DATABASE_URL и примените миграции." });
        return;
      }
      const accountValue = process.env.AVITO_USER_ID?.trim() || process.env.AVITO_PROFILE_ID?.trim();
      const accountId = Number(accountValue);
      if (!accountValue || !Number.isSafeInteger(accountId) || accountId <= 0) {
        sendJson(res, 503, { error: "Для статуса статистики Avito настройте AVITO_USER_ID или AVITO_PROFILE_ID." });
        return;
      }
      try {
        sendJson(res, 200, await avitoReadSyncStatusStore.getLatest(accountId));
      } catch {
        sendJson(res, 503, { error: "Не удалось прочитать историю синхронизации Avito. Проверьте применённые миграции и доступность БД." });
      }
      return;
    }

    const listingConversionUrl=new URL(req.url??"/","http://content-studio.local");
    if(req.method==="GET"&&listingConversionUrl.pathname==="/api/listing-conversion-intelligence"){
      if(!listingConversionIntelligenceStore){sendJson(res,503,{error:"Для аналитики конверсии настройте DATABASE_URL и примените миграции."});return;}
      try{
        const numeric=(name:string):number|undefined=>{
          const raw=listingConversionUrl.searchParams.get(name);
          if(raw===null||raw.trim()==="")return undefined;
          const value=Number(raw);
          if(!Number.isFinite(value)||value<0)throw new Error("Некорректный фильтр "+name);
          return value;
        };
        const propertyType=listingConversionUrl.searchParams.get("propertyType")?.trim();
        const complex=listingConversionUrl.searchParams.get("complex")?.trim();
        if((propertyType&&propertyType.length>100)||(complex&&complex.length>160))throw new Error("Слишком длинное значение фильтра");
        const roomValues=listingConversionUrl.searchParams.getAll("rooms");
        if(roomValues.length>10)throw new Error("Можно указать не более 10 значений комнатности");
        const rooms=roomValues.map(value=>Number(value));
        if(rooms.some(value=>!Number.isSafeInteger(value)||value<0||value>10))throw new Error("Некорректный фильтр rooms");
        const minAreaM2=numeric("minAreaM2"),maxAreaM2=numeric("maxAreaM2");
        const minPricePerM2Rubles=numeric("minPricePerM2Rubles"),maxPricePerM2Rubles=numeric("maxPricePerM2Rubles");
        const minTotalPriceRubles=numeric("minTotalPriceRubles"),maxTotalPriceRubles=numeric("maxTotalPriceRubles");
        if(minAreaM2!==undefined&&maxAreaM2!==undefined&&minAreaM2>maxAreaM2)throw new Error("minAreaM2 больше maxAreaM2");
        if(minPricePerM2Rubles!==undefined&&maxPricePerM2Rubles!==undefined&&minPricePerM2Rubles>maxPricePerM2Rubles)throw new Error("Минимальная цена за м² больше максимальной");
        if(minTotalPriceRubles!==undefined&&maxTotalPriceRubles!==undefined&&minTotalPriceRubles>maxTotalPriceRubles)throw new Error("Минимальная общая цена больше максимальной");
        const toKopecks=(value:number|undefined):number|undefined=>{
          if(value===undefined)return undefined;
          const kopecks=Math.round(value*100);
          if(!Number.isSafeInteger(kopecks))throw new Error("Слишком большое значение цены");
          return kopecks;
        };
        const minPricePerM2Kopecks=toKopecks(minPricePerM2Rubles),maxPricePerM2Kopecks=toKopecks(maxPricePerM2Rubles);
        const minPriceKopecks=toKopecks(minTotalPriceRubles),maxPriceKopecks=toKopecks(maxTotalPriceRubles);
        const filters:ListingConversionFilters={
          ...(propertyType?{propertyType}:{}),...(complex?{complex}:{}),
          ...(rooms.length===1?{rooms:rooms[0]!}:rooms.length?{rooms}:{}),
          ...(minAreaM2===undefined?{}:{minAreaM2}),...(maxAreaM2===undefined?{}:{maxAreaM2}),
          ...(minPricePerM2Kopecks===undefined?{}:{minPricePerM2Kopecks}),
          ...(maxPricePerM2Kopecks===undefined?{}:{maxPricePerM2Kopecks}),
          ...(minPriceKopecks===undefined?{}:{minPriceKopecks}),
          ...(maxPriceKopecks===undefined?{}:{maxPriceKopecks}),
        };
        let observations:Awaited<ReturnType<PostgresListingConversionIntelligenceStore["loadRecent"]>>;
        try{observations=await listingConversionIntelligenceStore.loadRecent(5000);}
        catch(error){sendJson(res,503,{error:error instanceof Error?error.message:"Не удалось загрузить аналитику конверсии"});return;}
        const filtered=filterListingConversionObservations(observations,filters);
        const signals=compareConversionFeatures(observations,10,filters);
        const interactions=compareConversionInteractions(observations,10,filters);
        const hypotheses=buildConversionHypotheses(signals);
        const diagnostics=buildListingPerformanceDiagnostics(filtered);
        sendJson(res,200,{
          filters:{...(propertyType?{propertyType}:{}),...(complex?{complex}:{}),...(rooms.length?{rooms}:{}),
            ...(minAreaM2===undefined?{}:{minAreaM2}),...(maxAreaM2===undefined?{}:{maxAreaM2}),
            ...(minPricePerM2Rubles===undefined?{}:{minPricePerM2Rubles}),...(maxPricePerM2Rubles===undefined?{}:{maxPricePerM2Rubles}),
            ...(minTotalPriceRubles===undefined?{}:{minTotalPriceRubles}),...(maxTotalPriceRubles===undefined?{}:{maxTotalPriceRubles})},
          sample:{loaded:observations.length,filtered:filtered.length,filteredListings:latestListingConversionObservations(filtered).length,withConversion:latestListingConversionObservations(filtered).filter(item=>item.performance.viewToContactRate!==undefined).length},
          signals,interactions,hypotheses,diagnostics,
          evidencePolicy:{causalClaimsAllowed:false,rawDeltaIsDescriptiveOnly:true,adjustedRequiresAllPropertyDimensions:true,interactionsAreUnadjustedDescriptiveOnly:true},
        });
      }catch(error){
        sendJson(res,400,{error:error instanceof Error?error.message:"Некорректные фильтры аналитики"});
      }
      return;
    }

    if(req.method==="GET"&&req.url==="/api/creative-experiments"){
      if(!titleExperimentStore&&!descriptionExperimentStore){sendJson(res,503,{error:"Для сводного центра экспериментов настройте DATABASE_URL и примените миграции"});return;}
      try{
        const [titles,descriptions]=await Promise.all([
          titleExperimentStore?titleExperimentStore.list():Promise.resolve([]),
          descriptionExperimentStore?descriptionExperimentStore.list():Promise.resolve([]),
        ]);
        const descriptionsWithLatest=descriptionExperimentStore?await Promise.all(descriptions.map(async experiment=>{
          const history=await descriptionExperimentStore.evaluationHistory(experiment.id);
          const latest=history[0];
          return {...experiment,latestEvaluation:latest?{
            evaluatedAt:latest.evaluatedAt,integrity:latest.integrity,result:latest.result,
          }:null};
        })): [];
        const experiments=buildCreativeExperimentReadModel({titles,descriptions:descriptionsWithLatest});
        sendJson(res,200,{experiments,summary:{
          total:experiments.length,
          title:experiments.filter(x=>x.component==="TITLE").length,
          description:experiments.filter(x=>x.component==="DESCRIPTION").length,
          causalClaimsAllowed:false,
        }});
      }catch(error){
        sendJson(res,503,{error:error instanceof Error?error.message:"Не удалось собрать сводку экспериментов. Проверьте миграции 0050–0053."});
      }
      return;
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
      sendJson(res, 200, { enabled: true, objects: await contentStore.listObjects() }); return;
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
      const result = await assignmentStore.assignVersion({
        propertyId: assignmentMatch[1]!, listingId: assignmentMatch[2]!,
        contentVersionId: assignmentMatch[3]!, assignedAt: new Date().toISOString(),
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
      const selected = await contentStore.selectVersion(selectMatch[1]!,selectMatch[2]!);
      if (!selected) { sendJson(res, 404, { error: "Версия не найдена у этого объекта" }); return; }
      sendJson(res, 200, { selected: true }); return;
    }

    const operatorReviewMatch = /^\/api\/versions\/([0-9a-f-]{36})\/operator-review$/.exec(req.url ?? "");
    if (operatorReviewMatch && req.method === "POST") {
      if (!contentStore) { sendJson(res, 503, { error: "Для фиксации решения менеджера настройте DATABASE_URL и примените миграции, включая 0059_content_operator_reviews.sql." }); return; }
      const raw = await readBody(req, 5_000);
      if (!isObject(raw) ||
          !["APPROVED", "REJECTED", "NEEDS_CHANGES"].includes(String(raw.decision)) ||
          typeof raw.rationale !== "string" || raw.rationale.trim().length < 8 || raw.rationale.length > 1_500 ||
          typeof raw.reviewerLabel !== "string" || raw.reviewerLabel.trim().length < 2 || raw.reviewerLabel.length > 120) {
        sendJson(res, 400, { error: "Укажите решение, пояснение от 8 до 1500 символов и подпись проверяющего от 2 до 120 символов." }); return;
      }
      try {
        const operatorReview = await contentStore.recordOperatorReview({
          contentVersionId: operatorReviewMatch[1]!,
          decision: raw.decision as "APPROVED" | "REJECTED" | "NEEDS_CHANGES",
          rationale: raw.rationale.trim(),
          reviewerLabel: raw.reviewerLabel.trim(),
        });
        sendJson(res, 201, { saved: true, operatorReview });
      } catch (error) {
        sendJson(res, 409, { error: error instanceof Error ? error.message : "Не удалось сохранить решение менеджера." });
      }
      return;
    }

    const criticFeedbackMatch = /^\/api\/versions\/([0-9a-f-]{36})\/critic-feedback$/.exec(req.url ?? "");
    if (criticFeedbackMatch && req.method === "POST") {
      if (!contentStore) { sendJson(res, 503, { error: "Для сохранения обратной связи настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 12_000);
      const routes = ["FACT","BUYER_STRATEGY","STRUCTURE","EXPRESSION","COMPLIANCE"];
      const severities = ["INFO","REVIEW","BLOCK"];
      if (!isObject(raw) ||
          typeof raw.issueCode !== "string" || !raw.issueCode.trim() || raw.issueCode.length > 160 ||
          typeof raw.route !== "string" || !routes.includes(raw.route) ||
          typeof raw.severity !== "string" || !severities.includes(raw.severity) ||
          typeof raw.reason !== "string" || !raw.reason.trim() || raw.reason.length > 3000 ||
          typeof raw.suggestedAction !== "string" || !raw.suggestedAction.trim() || raw.suggestedAction.length > 3000 ||
          (raw.excerpt !== undefined && (typeof raw.excerpt !== "string" || raw.excerpt.length > 1200)) ||
          !["ACCEPTED","REJECTED"].includes(String(raw.decision)) ||
          typeof raw.rationale !== "string" || raw.rationale.trim().length < 8 || raw.rationale.length > 1500 ||
          typeof raw.reviewerLabel !== "string" || raw.reviewerLabel.trim().length < 2 || raw.reviewerLabel.length > 120) {
        sendJson(res, 400, { error: "Для фиксации обратной связи укажите замечание, маршрут, решение, пояснение (от 8 символов) и подпись проверяющего." }); return;
      }
      try {
        const feedback = await contentStore.recordCriticFeedback({
          contentVersionId: criticFeedbackMatch[1]!,
          issueCode: raw.issueCode.trim(),
          route: raw.route as "FACT" | "BUYER_STRATEGY" | "STRUCTURE" | "EXPRESSION" | "COMPLIANCE",
          severity: raw.severity as "INFO" | "REVIEW" | "BLOCK",
          ...(typeof raw.excerpt === "string" && raw.excerpt ? { excerpt: raw.excerpt } : {}),
          reason: raw.reason.trim(),
          suggestedAction: raw.suggestedAction.trim(),
          decision: raw.decision as "ACCEPTED" | "REJECTED",
          rationale: raw.rationale.trim(),
          reviewerLabel: raw.reviewerLabel.trim(),
        });
        sendJson(res, 201, { saved: true, feedback });
      } catch (error) {
        sendJson(res, 404, { error: error instanceof Error ? error.message : "Не удалось сохранить обратную связь. Проверьте версию объявления и миграцию." });
      }
      return;
    }
    if (criticFeedbackMatch && req.method === "GET") {
      if (!contentStore) { sendJson(res, 503, { error: "Для чтения обратной связи настройте DATABASE_URL и примените миграции." }); return; }
      sendJson(res, 200, { feedback: await contentStore.listCriticFeedback(criticFeedbackMatch[1]!) });
      return;
    }

    if (req.method === "GET" && req.url === "/api/critic-feedback/patterns") {
      if (!contentStore) { sendJson(res, 503, { error: "Для просмотра повторяющихся замечаний настройте DATABASE_URL и примените миграции." }); return; }
      const patterns = await contentStore.listCriticFeedbackPatterns();
      sendJson(res, 200, {
        patterns,
        minimumRecords: 3,
        minimumDistinctContentVersions: 2,
        note: "Это повторяющиеся редакторские сигналы для ручного разбора. Они не доказывают качество, эффективность или конверсию и не изменяют skills/prompts автоматически.",
      });
      return;
    }

    const updateMatch = req.method === "PUT" ? /^\/api\/versions\/([0-9a-f-]+)$/.exec(req.url ?? "") : null;
    if (updateMatch) {
      if (!contentStore) { sendJson(res, 503, { error: "Для сохранения настройте DATABASE_URL" }); return; }
      const raw = await readBody(req);
      if (!isObject(raw) || typeof raw.title !== "string" || typeof raw.description !== "string" || !raw.title.trim() || !raw.description.trim() || raw.title.length > 200 || raw.description.length > 20000) {
        sendJson(res, 400, { error: "Проверьте заголовок и описание (не более 200 и 20 000 символов)" }); return;
      }
      const versionId = await contentStore.updateVersion(updateMatch[1]!, raw.title.trim(), raw.description.trim());
      if (!versionId) { sendJson(res, 404, { error: "Версия не найдена" }); return; }
      sendJson(res, 200, { saved: true, versionId, complianceStatus: "REVIEW", historyPreserved: true }); return;
    }

    if (req.method === "GET" && req.url === "/api/avito/autoload/category-tree") {
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const categories=await avitoMcpAutoloadSchemaSource.autoloadCategoryTree();
        sendJson(res,200,{categories,source:"avito-mcp",readOnly:true});
      } catch (error) {
        const detail = error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 500) : "unknown error";
        console.error("Avito Autoload category tree read failed:", detail);
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito Autoload category tree is temporarily unavailable"});
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/avito/autoload/category-fields") {
      const raw=await readBody(req,5_000);
      if (!isObject(raw)||!Array.isArray(raw.categoryPath)||raw.categoryPath.length<1||raw.categoryPath.length>10||
          raw.categoryPath.some((part:unknown)=>typeof part!=="string"||!part.trim()||part.length>120)) {
        sendJson(res,400,{status:"ERROR",error:"Укажите точный путь категории: массив из 1–10 названий"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const result=await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        sendJson(res,200,{...result,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito Autoload category fields are unavailable for the requested exact path"});
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/avito/autoload/catalog-diagnostic") {
      const contentType = req.headers["content-type"] ?? "";
      if (!/^application\/json(?:\s*;|\s*$)/i.test(contentType)) {
        sendJson(res,415,{status:"ERROR",error:"Ожидается Content-Type: application/json"});
        return;
      }
      const requestHost = req.headers.host;
      const origin = req.headers.origin;
      if (typeof origin === "string") {
        try {
          if (new URL(origin).host !== requestHost) {
            sendJson(res,403,{status:"ERROR",error:"Cross-origin request rejected"});
            return;
          }
        } catch {
          sendJson(res,403,{status:"ERROR",error:"Invalid request origin"});
          return;
        }
      }
      const fetchSite = req.headers["sec-fetch-site"];
      if (typeof fetchSite === "string" && fetchSite !== "same-origin" && fetchSite !== "none") {
        sendJson(res,403,{status:"ERROR",error:"Cross-site request rejected"});
        return;
      }
      const raw=await readBody(req,5_000);
      if (!isObject(raw)||!Array.isArray(raw.categoryPath)||raw.categoryPath.length<1||raw.categoryPath.length>10||
          raw.categoryPath.some((part:unknown)=>typeof part!=="string"||!part.trim()||part.length>120)) {
        sendJson(res,400,{status:"ERROR",error:"Укажите точный путь категории: массив из 1–10 названий"});
        return;
      }
      if (!avitoReadOnlyApi) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID и AVITO_CLIENT_SECRET на сервере"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const schema=await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        const candidates:Array<{tag:string;label?:string;url:string}>=[];
        const visit=(fields:typeof schema.fields):void=>{
          for (const field of fields) {
            for (const rule of field.content) {
              if (typeof rule.valuesLinkJson==="string"&&rule.valuesLinkJson.trim()) {
                candidates.push({tag:field.tag,...(field.label?{label:field.label}:{}),url:rule.valuesLinkJson});
              }
            }
            visit(field.children);
          }
        };
        visit(schema.fields);
        const uniqueCandidates=[...new Map(candidates.map((item)=>[item.url,item])).values()];
        if (!uniqueCandidates.length) {
          sendJson(res,404,{status:"NO_JSON_CATALOG",error:"В выбранной категории Avito не найдено поле с внешним JSON-каталогом значений"});
          return;
        }
        const selected=uniqueCandidates[0]!;
        const catalog=await avitoReadOnlyApi.autoloadJsonCatalog(selected.url);
        sendJson(res,200,{
          status:"AVAILABLE",
          readOnly:true,
          categoryPath:raw.categoryPath,
          category:schema.node.name,
          field:{tag:selected.tag,...(selected.label?{label:selected.label}:{})},
          catalogUrlPath:new URL(selected.url).pathname,
          catalog,
          catalogCount:uniqueCandidates.length,
          note:"Получен один реальный JSON-каталог. Ответ предназначен для анализа структуры; публикация не выполняется.",
        });
      } catch (error) {
        const status=error instanceof AvitoIntegrationError&&error.status===403?403:
          error instanceof AvitoIntegrationError&&error.status===401?401:502;
        sendJson(res,status,{status:"UNAVAILABLE",error:"Не удалось безопасно получить JSON-каталог Avito. Проверьте права API и настройки подключения."});
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/avito/autoload/preview/batch") {
      const raw = await readBody(req, 5_000);
      if (!isObject(raw) || typeof raw.batchId !== "string" || !/^[0-9a-f-]{36}$/i.test(raw.batchId) ||
          !Array.isArray(raw.categoryPath) || raw.categoryPath.length < 1 || raw.categoryPath.length > 10 ||
          raw.categoryPath.some((part: unknown) => typeof part !== "string" || !part.trim() || part.length > 120)) {
        sendJson(res, 400, { status: "ERROR", error: "Передайте ID партии и точный путь категории Avito" });
        return;
      }
      if (!newBuildBatchStore || !contentStore || !pool) {
        sendJson(res, 503, { status: "NOT_CONFIGURED", error: "Хранилище массовой генерации и Content Studio недоступно" });
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res, 503, { status: "NOT_CONFIGURED", error: "Avito MCP Autoload category metadata tools are unavailable" });
        return;
      }
      try {
        const batchId = raw.batchId;
        const run = await newBuildBatchStore.getRun(batchId);
        if (!run) {
          sendJson(res, 404, { status: "BATCH_NOT_FOUND", error: "Партия генерации не найдена" });
          return;
        }
        const passportStore = new PostgresPropertyPassportStore(pool);
        const passportVersion = await passportStore.getVersion(run.passportId, run.passportVersion);
        const passportVersions = await passportStore.listVersions(run.passportId);
        const latestApprovedPassportVersion = passportVersions
          .filter((item) => item.status === "APPROVED")
          .reduce((latest, item) => Math.max(latest, item.version), 0);
        if (!passportVersion || passportVersion.status !== "APPROVED") {
          sendJson(res, 409, {
            status: "PASSPORT_NOT_APPROVED",
            error: "Для XML нужна утверждённая версия паспорта, совпадающая с версией, использованной при генерации партии",
            passportVersion: run.passportVersion,
          });
          return;
        }
        const schema = await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        const checkpoints = await newBuildBatchStore.loadCheckpoints(batchId);
        const contentVersionIds = checkpoints.flatMap((item) => item.contentVersionIds);
        const contentVersions = await contentStore.listBatchLotContentVersions(contentVersionIds);
        const configuredValues: Record<string, unknown> = {};
        if (process.env.AVITO_AUTOLOAD_OPERATION_TYPE?.trim()) configuredValues.OperationType = process.env.AVITO_AUTOLOAD_OPERATION_TYPE.trim();
        if (process.env.AVITO_AUTOLOAD_MARKET_TYPE?.trim()) configuredValues.MarketType = process.env.AVITO_AUTOLOAD_MARKET_TYPE.trim();
        const preview = buildAvitoNewBuildBatchXmlFeed({
          passport: passportVersion,
          latestApprovedPassportVersion,
          checkpoints,
          contentVersions,
          category: schema.node.name,
          fields: schema.fields,
          configuredValues,
        });
        const categoryAlert = schema.alert;
        const alertType = categoryAlert?.type;
        const alertTitle = typeof categoryAlert?.title === "string" ? categoryAlert.title : "Avito category alert";
        const alertDetail = typeof categoryAlert?.description === "string" ? categoryAlert.description : "";
        const alertIssue = categoryAlert
          ? { code: "AVITO_CATEGORY_ALERT", tag: "", message: alertDetail ? alertTitle + ": " + alertDetail : alertTitle }
          : undefined;
        const errors = [...preview.errors, ...(alertIssue && alertType === "error" ? [alertIssue] : [])];
        const warnings = [...preview.warnings, ...(alertIssue && alertType !== "error" ? [alertIssue] : [])];
        const complete = errors.length === 0 && warnings.length === 0 && preview.complete;
        sendJson(res, 200, {
          valid: errors.length === 0,
          complete,
          batchId,
          passportId: run.passportId,
          passportVersion: run.passportVersion,
          category: schema.node,
          requestedCount: preview.requestedCount,
          generatedCount: preview.generatedCount,
          recordsValidated: preview.recordsValidated,
          ...(complete && preview.xml ? { xml: preview.xml } : {}),
          errors,
          warnings,
          categoryAlert: categoryAlert ?? null,
          format: "avito-xml-v3",
          readOnly: true,
          published: false,
        });
      } catch {
        sendJson(res, 502, { status: "UNAVAILABLE", error: "Не удалось подготовить XML для массовой партии" });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/avito/autoload/preview/passport") {
      const raw=await readBody(req,500_000);
      if(!isObject(raw)||typeof raw.passportId!=="string"||!raw.passportId.trim()||raw.passportId.length>128||
        typeof raw.lotId!=="string"||!raw.lotId.trim()||raw.lotId.length>128||
        typeof raw.title!=="string"||!raw.title.trim()||raw.title.length>200||
        typeof raw.description!=="string"||!raw.description.trim()||raw.description.length>20_000||
        !Array.isArray(raw.categoryPath)||raw.categoryPath.length<1||raw.categoryPath.length>10||
        raw.categoryPath.some((part:unknown)=>typeof part!=="string"||!part.trim()||part.length>120)) {
        sendJson(res,400,{status:"ERROR",error:"Передайте ID паспорта, лота, готовые заголовок и описание, а также точный путь категории Avito"});
        return;
      }
      if(!pool) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Для загрузки утверждённого паспорта требуется DATABASE_URL"});
        return;
      }
      await avitoMcpRuntimeReady;
      if(!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const passportStore=new PostgresPropertyPassportStore(pool);
        const versions=await passportStore.listVersions(raw.passportId);
        const approved=versions.find(item=>item.status==="APPROVED");
        if(!approved) {
          sendJson(res,409,{status:"PASSPORT_NOT_APPROVED",error:"Для подготовки XML нужна утверждённая версия паспорта ЖК"});
          return;
        }
        const version=await passportStore.getVersion(raw.passportId,approved.version);
        if(!version) {
          sendJson(res,404,{status:"PASSPORT_VERSION_NOT_FOUND",error:"Утверждённая версия паспорта не найдена"});
          return;
        }
        const intake=buildNewBuildIntakeFromApprovedPassport(version,raw.lotId);
        if(!intake.valid||!intake.profile) {
          sendJson(res,422,{status:"PASSPORT_NOT_READY",passportVersion:version.version,issues:intake.issues});
          return;
        }
        const schema=await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        const configuredValues:Record<string,unknown>={};
        if(process.env.AVITO_AUTOLOAD_OPERATION_TYPE?.trim())configuredValues.OperationType=process.env.AVITO_AUTOLOAD_OPERATION_TYPE.trim();
        if(process.env.AVITO_AUTOLOAD_MARKET_TYPE?.trim())configuredValues.MarketType=process.env.AVITO_AUTOLOAD_MARKET_TYPE.trim();
        const mapped=mapNewBuildLotToAvitoAutoloadRecord({
          profile:intake.profile,
          lotId:raw.lotId,
          category:schema.node.name,
          title:raw.title,
          description:raw.description,
          images:intake.imageUrls,
          fields:schema.fields,
          configuredValues,
        });
        const preview=mapped.record?buildAvitoAutoloadXmlFeed(schema.fields,[mapped.record]):undefined;
        const categoryAlert=schema.alert;
        const alertType=categoryAlert?.type;
        const alertTitle=typeof categoryAlert?.title==="string"?categoryAlert.title:"Avito category alert";
        const alertDetail=typeof categoryAlert?.description==="string"?categoryAlert.description:"";
        const alertIssue=categoryAlert?{code:"AVITO_CATEGORY_ALERT",tag:"",message:alertDetail?alertTitle+": "+alertDetail:alertTitle}:undefined;
        const errors=[...intake.issues.filter(item=>item.severity==="ERROR"),...mapped.errors,...(preview?.errors??[]),...(alertIssue&&alertType==="error"?[alertIssue]:[])];
        const warnings=[...intake.issues.filter(item=>item.severity==="WARNING"),...mapped.warnings,...(preview?.warnings??[]),...(alertIssue&&alertType!=="error"?[alertIssue]:[])];
        const complete=errors.length===0&&warnings.length===0&&preview?.complete===true;
        sendJson(res,200,{
          valid:errors.length===0,
          complete,
          passportId:version.passportId,
          passportVersion:version.version,
          lotId:raw.lotId,
          category:schema.node,
          record:mapped.record??null,
          imageCount:intake.imageUrls.length,
          ...(complete&&preview?.xml?{xml:preview.xml}:{}),
          errors,
          warnings,
          categoryAlert:categoryAlert??null,
          format:"avito-xml-v3",
          readOnly:true,
          published:false,
        });
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Не удалось подготовить XML из утверждённого паспорта и схемы категории Avito"});
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/avito/autoload/preview") {
      const raw=await readBody(req,2_000_000);
      if (!isObject(raw)||!Array.isArray(raw.categoryPath)||raw.categoryPath.length<1||raw.categoryPath.length>10||
          raw.categoryPath.some((part:unknown)=>typeof part!=="string"||!part.trim()||part.length>120)||
          !Array.isArray(raw.records)||raw.records.length<1||raw.records.length>100||
          raw.records.some((record:unknown)=>!isObject(record)||typeof record.id!=="string"||!record.id.trim()||record.id.length>100||
            !isObject(record.values)||(record.images!==undefined&&(!Array.isArray(record.images)||record.images.length>100||record.images.some((url:unknown)=>typeof url!=="string"||url.length>2048)))||
            Object.keys(record.values).length>200)) {
        sendJson(res,400,{status:"ERROR",error:"Передайте точный путь категории и от 1 до 100 записей с ID, значениями и ссылками на фото"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const schema=await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        const records=(raw.records as Array<Record<string,unknown>>).map(record=>({
          id:record.id as string,
          category:schema.node.name,
          values:record.values as Record<string,unknown>,
          ...(Array.isArray(record.images)?{images:record.images as string[]}:{}),
        }));
        const preview=buildAvitoAutoloadXmlFeed(schema.fields,records);
        const categoryAlert=schema.alert;
        const alertType=categoryAlert?.type;
        const alertTitle=typeof categoryAlert?.title==="string"?categoryAlert.title:"Avito category alert";
        const alertDetail=typeof categoryAlert?.description==="string"?categoryAlert.description:"";
        const alertIssue=categoryAlert?{code:"AVITO_CATEGORY_ALERT",tag:"",message:alertDetail?alertTitle+": "+alertDetail:alertTitle}:undefined;
        const errors=[...preview.errors,...(alertIssue&&alertType==="error"?[alertIssue]:[])];
        const warnings=[...preview.warnings,...(alertIssue&&alertType!=="error"?[alertIssue]:[])];
        const complete=errors.length===0&&warnings.length===0;
        sendJson(res,200,{
          valid:errors.length===0,
          complete,
          recordsValidated:preview.recordsValidated,
          ...(complete&&preview.xml?{xml:preview.xml}:{}),
          errors,
          warnings,
          category:schema.node,
          categoryAlert:categoryAlert??null,
          format:"avito-xml-v3",
          readOnly:true,
          published:false,
        });
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito category schema is temporarily unavailable for feed preview"});
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/avito/autoload/validate") {
      const raw=await readBody(req,100_000);
      if (!isObject(raw)||!Array.isArray(raw.categoryPath)||raw.categoryPath.length<1||raw.categoryPath.length>10||
          raw.categoryPath.some((part:unknown)=>typeof part!=="string"||!part.trim()||part.length>120)||
          !isObject(raw.values)||Object.keys(raw.values).length>200) {
        sendJson(res,400,{status:"ERROR",error:"Укажите точный путь категории и объект значений полей"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpAutoloadSchemaSource) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload category metadata tools are unavailable"});
        return;
      }
      try {
        const schema=await avitoMcpAutoloadSchemaSource.autoloadCategoryFieldsByPath(raw.categoryPath as string[]);
        const validation=validateAvitoAutoloadXmlRecord(schema.fields,raw.values);
        const categoryAlert=schema.alert;
        const alertType=categoryAlert?.type;
        const alertTitle=typeof categoryAlert?.title==="string"?categoryAlert.title:"Avito category alert";
        const alertDetail=typeof categoryAlert?.description==="string"?categoryAlert.description:"";
        const alertIssue=categoryAlert?{
          code:"AVITO_CATEGORY_ALERT",
          tag:"",
          message:alertDetail?alertTitle+": "+alertDetail:alertTitle,
        }:undefined;
        const errors=[...validation.errors,...(alertIssue&&alertType==="error"?[alertIssue]:[])];
        const warnings=[...validation.warnings,...(alertIssue&&alertType!=="error"?[alertIssue]:[])];
        sendJson(res,200,{
          valid:errors.length===0,
          complete:errors.length===0&&warnings.length===0,
          errors,
          warnings,
          category:schema.node,
          categoryAlert:categoryAlert??null,
          format:"xml",
          source:"avito-mcp",
          readOnly:true,
        });
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito category schema is temporarily unavailable for validation"});
      }
      return;
    }

    if (req.method === "GET" && req.url === "/api/avito/autoload/profile") {
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_profile_v2")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload profile read tool is unavailable"});
        return;
      }
      try {
        const profile=await avitoMcpRuntime.client.autoloadProfile();
        sendJson(res,200,{profile,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito Autoload profile is temporarily unavailable"});
      }
      return;
    }
    if (req.method === "GET" && req.url === "/api/avito/autoload/reports/last-completed") {
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_last_completed_report_v3")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload report tool is unavailable"});
        return;
      }
      try {
        const report=await avitoMcpRuntime.client.autoloadLastCompletedReport();
        sendJson(res,200,{report,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Last completed Autoload report is temporarily unavailable"});
      }
      return;
    }
    if (req.method === "GET" && avitoConversationUrl.pathname === "/api/avito/autoload/reports") {
      const url=new URL(req.url??"/","http://content-studio.local");
      const page=Number(url.searchParams.get("page")??1);
      const perPage=Number(url.searchParams.get("perPage")??50);
      const dateFrom=url.searchParams.get("dateFrom")??undefined;
      const dateTo=url.searchParams.get("dateTo")??undefined;
      if (!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(perPage)||perPage<1||perPage>100||
          (dateFrom!==undefined&&!Number.isFinite(Date.parse(dateFrom)))||
          (dateTo!==undefined&&!Number.isFinite(Date.parse(dateTo)))||
          (dateFrom!==undefined&&dateTo!==undefined&&Date.parse(dateFrom)>Date.parse(dateTo))) {
        sendJson(res,400,{status:"ERROR",error:"Некорректные параметры пагинации или периода отчётов Autoload"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_reports_v2")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload reports tool is unavailable"});
        return;
      }
      try {
        const reports=await avitoMcpRuntime.client.autoloadReports({page,perPage,...(dateFrom?{dateFrom}:{}),...(dateTo?{dateTo}:{})});
        sendJson(res,200,{reports,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito Autoload reports are temporarily unavailable"});
      }
      return;
    }
    const autoloadReportMatch=req.method==="GET"?/^\/api\/avito\/autoload\/reports\/(\d+)$/.exec(avitoConversationUrl.pathname):null;
    if (autoloadReportMatch) {
      const reportId=Number(autoloadReportMatch[1]);
      if (!Number.isSafeInteger(reportId)||reportId<=0) {
        sendJson(res,400,{status:"ERROR",error:"Некорректный идентификатор отчёта Autoload"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_report_by_id_v3")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload report details tool is unavailable"});
        return;
      }
      try {
        const report=await avitoMcpRuntime.client.autoloadReport(reportId);
        sendJson(res,200,{report,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Requested Autoload report is unavailable"});
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/avito/autoload/items/status") {
      const raw=await readBody(req,10_000);
      if (!isObject(raw)||!Array.isArray(raw.ids)||raw.ids.length<1||raw.ids.length>100||
          raw.ids.some((id:unknown)=>typeof id!=="string"||id.trim()!==id||!/^[A-Za-z0-9_-]{1,128}$/.test(id))||
          new Set(raw.ids as string[]).size!==raw.ids.length) {
        sendJson(res,400,{status:"ERROR",error:"Укажите от 1 до 100 уникальных ID объявлений из файла Autoload"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_autoload_items_info_v2")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Autoload item status tool is unavailable"});
        return;
      }
      try {
        const items=await avitoMcpRuntime.client.autoloadItemsInfo(raw.ids as string[]);
        sendJson(res,200,{items,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Autoload item status lookup is temporarily unavailable"});
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/avito/autoload/id-mapping/by-avito-ids") {
      const raw=await readBody(req,10_000);
      if (!isObject(raw)||!Array.isArray(raw.avitoIds)||raw.avitoIds.length<1||raw.avitoIds.length>100||
          raw.avitoIds.some((id:unknown)=>typeof id!=="number"||!Number.isSafeInteger(id)||id<=0)||
          new Set(raw.avitoIds as number[]).size!==raw.avitoIds.length) {
        sendJson(res,400,{status:"ERROR",error:"Укажите от 1 до 100 уникальных положительных Avito ID"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_ad_ids_by_avito_ids")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP feed ID mapping tool is unavailable"});
        return;
      }
      try {
        const items=await avitoMcpRuntime.client.autoloadAdIdsByAvitoIds(raw.avitoIds as number[]);
        sendJson(res,200,{items,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Autoload feed ID mapping is temporarily unavailable"});
      }
      return;
    }
    if (req.method === "POST" && req.url === "/api/avito/autoload/id-mapping/by-feed-ids") {
      const raw=await readBody(req,20_000);
      if (!isObject(raw)||!Array.isArray(raw.feedIds)||raw.feedIds.length<1||raw.feedIds.length>100||
          raw.feedIds.some((id:unknown)=>typeof id!=="string"||id.trim()!==id||!id.length||id.length>100||id.includes("|"))||
          new Set(raw.feedIds as string[]).size!==raw.feedIds.length) {
        sendJson(res,400,{status:"ERROR",error:"Укажите от 1 до 100 уникальных ID из файла без разделителя |"});
        return;
      }
      await avitoMcpRuntimeReady;
      if (!avitoMcpRuntime?.availableTools.includes("autoload_get_avito_ids_by_ad_ids")) {
        sendJson(res,503,{status:"NOT_CONFIGURED",error:"Avito MCP Avito ID mapping tool is unavailable"});
        return;
      }
      try {
        const items=await avitoMcpRuntime.client.autoloadAvitoIdsByAdIds(raw.feedIds as string[]);
        sendJson(res,200,{items,source:"avito-mcp",readOnly:true});
      } catch {
        sendJson(res,502,{status:"UNAVAILABLE",error:"Avito ID mapping is temporarily unavailable"});
      }
      return;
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
      await avitoMcpRuntimeReady;
      if(!avitoMcpVasPriceSource){sendJson(res,503,{status:"NOT_CONFIGURED",error:"Настройте AVITO_CLIENT_ID, AVITO_CLIENT_SECRET и AVITO_PROFILE_ID (или AVITO_USER_ID) для Avito MCP"});return;}
      try{
        const result=await avitoMcpVasPriceSource.vasPrices([itemId]);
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
    if (req.method === "GET" && req.url === "/api/competitors/report") {
      if (!competitorStore) { sendJson(res, 503, { error: "Для конкурентной разведки настройте DATABASE_URL и примените миграции" }); return; }
      const items = await competitorStore.listLatest(200);
      const cohorts = analyzeCompetitorCohorts(items as unknown as CompetitorObservation[]);
      const marketContent = analyzeMarketContentPatterns(items.map((item: any) => ({
        ...item,
        observedAt: item.observedAt ?? item.lastObservedAt ?? null,
      })) as unknown as import("../src/application/competitive-intelligence/market-content-patterns.js").MarketContentRow[]);
      const titlePerformance = analyzeTitlePerformance(items.map((item: any) => ({ ...item, impressions: null, metricsWindowDays: null, metricsSourceVerified: false })));
      sendJson(res, 200, { generatedAt: new Date().toISOString(), observations: items.length, cohorts, marketContent, titlePerformance });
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

    if (req.method === "POST" && req.url === "/api/property-passport/intake") {
      if (!pool) { sendJson(res, 503, { error: "Для автоматического создания паспорта настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 12_000);
      if (!isObject(raw) || typeof raw.seedUrl !== "string" || !raw.seedUrl.trim() || raw.seedUrl.length > 2_000) {
        sendJson(res, 400, { error: "Передайте одну публичную ссылку на страницу проекта.", code: "SEED_URL_REQUIRED" }); return;
      }
      const seedUrl = raw.seedUrl.trim();
      let parsedSeedUrl: URL;
      try {
        parsedSeedUrl = new URL(seedUrl);
      } catch {
        sendJson(res, 422, {
          code: "NEEDS_SOURCE_URL",
          error: "Поиск ЖК только по названию пока не подключён: нет подтверждённого бесплатного источника с разрешённым коммерческим использованием. Вставьте публичную ссылку на страницу нужного ЖК.",
          input: seedUrl,
        });
        return;
      }
      if (parsedSeedUrl.protocol !== "http:" && parsedSeedUrl.protocol !== "https:") {
        sendJson(res, 400, { code: "INVALID_PUBLIC_URL", error: "Поддерживаются только публичные HTTP- и HTTPS-ссылки." });
        return;
      }
      const started = propertyResearchStore
        ? await propertyResearchStore.startOrClaimRun({
            runId: randomUUID(),
            inputKind: "PUBLIC_URL",
            inputValue: seedUrl,
            status: "RUNNING",
            checkpoint: { phase: "STARTED", seedUrl },
            sourceCount: 0,
            fetchCount: 0,
            cacheHitCount: 0,
          }, new Date(Date.now() - 2 * 60 * 1000))
        : null;
      if (started?.disposition === "IN_PROGRESS") {
        sendJson(res, 202, { runId: started.run.runId, status: "RUNNING", note: "Исследование этого URL уже выполняется." });
        return;
      }
      const recoveredRun = started?.disposition === "RECOVERED" ? started.run : null;
      const claimedCheckpoint = started?.run.checkpoint ?? {};
      const previousCheckpoint = claimedCheckpoint.lastSafeCheckpoint &&
        typeof claimedCheckpoint.lastSafeCheckpoint === "object" &&
        !Array.isArray(claimedCheckpoint.lastSafeCheckpoint)
          ? claimedCheckpoint.lastSafeCheckpoint as Record<string, unknown>
          : claimedCheckpoint;
      const runId = started?.run.runId ?? randomUUID();
      let fetchCount = started?.run.fetchCount ?? 0;
      let cacheHitCount = started?.run.cacheHitCount ?? 0;
      let lastSafeCheckpoint: Record<string, unknown> = previousCheckpoint;
      const fetchMetrics = {
        onCacheHit: async () => {
          cacheHitCount += 1;
          if (propertyResearchStore) await propertyResearchStore.touchRun(runId, { fetchCount, cacheHitCount });
        },
        onNetworkFetch: async () => {
          fetchCount += 1;
          if (propertyResearchStore) await propertyResearchStore.touchRun(runId, { fetchCount, cacheHitCount });
        },
      };
      const researchRun = {
        runId,
        inputKind: "PUBLIC_URL" as const,
        inputValue: seedUrl,
        status: "RUNNING" as const,
        checkpoint: recoveredRun
          ? { ...previousCheckpoint, phase: "RESUMING", resumedFrom: previousCheckpoint.phase ?? "UNKNOWN", seedUrl }
          : { phase: "STARTED", seedUrl },
        sourceCount: recoveredRun?.sourceCount ?? 0,
        fetchCount,
        cacheHitCount,
        ...(recoveredRun?.passportId || typeof previousCheckpoint.passportId === "string"
          ? { passportId: typeof previousCheckpoint.passportId === "string" ? previousCheckpoint.passportId : recoveredRun?.passportId }
          : {}),
        ...(recoveredRun?.resolvedComplexName ? { resolvedComplexName: recoveredRun.resolvedComplexName } :
          typeof previousCheckpoint.resolvedComplexName === "string" ? { resolvedComplexName: previousCheckpoint.resolvedComplexName } : {}),
        ...(recoveredRun?.resolvedCity ? { resolvedCity: recoveredRun.resolvedCity } :
          typeof previousCheckpoint.resolvedCity === "string" ? { resolvedCity: previousCheckpoint.resolvedCity } : {}),
      };
      try {
        const pendingVersionId = typeof previousCheckpoint.versionId === "string" ? previousCheckpoint.versionId : "";
        if (recoveredRun && ["PERSISTENCE_PENDING", "PASSPORT_DRAFT_SAVED"].includes(String(previousCheckpoint.phase)) && pendingVersionId &&
            propertyResearchStore && await propertyResearchStore.hasPassportVersion(pendingVersionId)) {
          const recoveredPassportId = typeof previousCheckpoint.passportId === "string"
            ? previousCheckpoint.passportId
            : recoveredRun.passportId;
          const recoveredVersion = recoveredPassportId
            ? await new PostgresPropertyPassportStore(pool).getLatestVersion(recoveredPassportId)
            : undefined;
          if (recoveredVersion?.id === pendingVersionId) {
            await propertyResearchStore.saveRun({
              ...researchRun,
              passportId: recoveredPassportId,
              status: "COMPLETED",
              checkpoint: { ...previousCheckpoint, phase: "RECOVERED_AFTER_COMMIT", recoveredAt: new Date().toISOString() },
            });
            sendJson(res, 200, {
              runId,
              passportId: recoveredPassportId,
              passport: recoveredVersion.snapshot,
              version: { id: recoveredVersion.id, version: recoveredVersion.version, status: recoveredVersion.status },
              persistence: { versionId: recoveredVersion.id, passportId: recoveredPassportId, version: recoveredVersion.version },
              identity: {
                name: recoveredVersion.snapshot.complex.name,
                city: recoveredVersion.snapshot.complex.city,
              },
              collection: { factCandidates: [], unassignedPages: [], pages: [], skipped: [] },
              recovered: true,
              note: "Паспорт уже был сохранён до остановки процесса. Рабочее пространство восстановлено без повторной записи.",
            });
            return;
          }
        }
        const seed = await fetchPublicHtml(seedUrl, {
          hostLimiter: new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 }),
          maxBytes: 2 * 1024 * 1024,
          maxRedirects: 4,
          ...(propertyResearchStore ? { researchStore: propertyResearchStore, cacheTtlMs: 6 * 60 * 60 * 1000 } : {}),
          ...fetchMetrics,
        });
        if (propertyResearchStore) {
          lastSafeCheckpoint = { phase: "SEED_FETCHED", seedUrl, finalUrl: seed.finalUrl, contentType: seed.contentType };
          await propertyResearchStore.saveRun({
            ...researchRun,
            checkpoint: lastSafeCheckpoint,
            fetchCount,
            cacheHitCount,
          });
        }
        const extraction = extractStructuredPropertyPage(seed.body, seed.finalUrl);
        const identity = resolveComplexSeedIdentity(extraction, seed.finalUrl);
        if (identity.status !== "RESOLVED") {
          if (propertyResearchStore) {
            lastSafeCheckpoint = { phase: "IDENTITY_REVIEW_REQUIRED", seedUrl, finalUrl: seed.finalUrl, missing: identity.missing, diagnostics: extraction.diagnostics };
            await propertyResearchStore.saveRun({
              ...researchRun,
              status: "PAUSED",
              checkpoint: lastSafeCheckpoint,
              fetchCount,
              cacheHitCount,
            });
          }
          sendJson(res, 422, {
            code: "IDENTITY_NOT_RESOLVED",
            runId,
            error: identity.reason,
            missing: identity.missing,
            diagnostics: extraction.diagnostics,
            nextStep: "Нужна страница проекта с однозначной структурированной сущностью ApartmentComplex / ResidentialComplex и городом. Паспорт не создан, чтобы не записать ошибочную идентичность.",
          });
          return;
        }

        const now = new Date().toISOString();
        const complexId = typeof previousCheckpoint.complexId === "string" ? previousCheckpoint.complexId : randomUUID();
        const sourceId = typeof previousCheckpoint.sourceId === "string" ? previousCheckpoint.sourceId : randomUUID();
        const passportId = typeof previousCheckpoint.passportId === "string" ? previousCheckpoint.passportId : randomUUID();
        const versionId = typeof previousCheckpoint.versionId === "string" ? previousCheckpoint.versionId : randomUUID();
        const sourceUrl = seed.finalUrl;
        const source: PropertyPassportDraft["sources"][number] = {
          id: sourceId,
          kind: "SECONDARY",
          authority: "SECONDARY",
          evidenceClass: "D",
          title: "Публичный источник (официальность не подтверждена): " + new URL(sourceUrl).hostname,
          url: sourceUrl,
          accessStatus: "ALLOWED",
          registeredAt: now,
        };
        const passport: PropertyPassportDraft = {
          schemaVersion: "1.1",
          passportId,
          createdAt: now,
          complex: { id: complexId, name: identity.identity.name, city: identity.identity.city },
          buildings: [],
          lots: [],
          sources: [source],
          artifacts: [],
          evidence: [],
          facts: [],
          applicability: [],
          media: [],
        };
        const result = await ingestDeveloperSiteIntoPassport({
          seedUrl: sourceUrl,
          passport,
          source,
          observedAt: now,
          versionId,
          versionNumber: 1,
          createdBy: accessUsername,
          createId: () => randomUUID(),
          seedPageAssignment: { scope: "COMPLEX", subjectId: complexId },
          assignPage: ({ url: pageUrl, extraction: pageExtraction }) => {
            if (!pageExtraction) return undefined;
            const pathScoped = isWithinComplexSeedPath(seed.finalUrl, pageUrl);
            return isClearlyComplexScopedPage(
              pageExtraction,
              { name: identity.identity.name, city: identity.identity.city },
              { seedUrl: seed.finalUrl, pageUrl },
            )
              ? { scope: "COMPLEX", subjectId: complexId, basis: pathScoped ? "PROJECT_PATH" : "IDENTITY_MATCH" }
              : undefined;
          },
          strictSubjectHints: true,
          allowSecondarySource: true,
          maxHtmlPages: 8,
          seedPageSnapshot: {
            finalUrl: seed.finalUrl,
            body: seed.body,
            bodyBytes: seed.bodyBytes,
            contentType: seed.contentType,
          },
          beforePersist: async ({ passportId: persistedPassportId, versionId: persistedVersionId, versionNumber }) => {
            if (!propertyResearchStore) return;
            lastSafeCheckpoint = {
              phase: "PERSISTENCE_PENDING",
              seedUrl,
              finalUrl: seed.finalUrl,
              passportId: persistedPassportId,
              complexId,
              sourceId,
              versionId: persistedVersionId,
              versionNumber,
              resolvedComplexName: identity.identity.name,
              resolvedCity: identity.identity.city,
            };
            await propertyResearchStore.saveRun({
              ...researchRun,
              passportId: persistedPassportId,
              resolvedComplexName: identity.identity.name,
              resolvedCity: identity.identity.city,
              checkpoint: lastSafeCheckpoint,
              fetchCount,
              cacheHitCount,
            });
          },
          fetchOptions: {
            hostLimiter: new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 }),
            maxBytes: 2 * 1024 * 1024,
            maxRedirects: 4,
            ...(propertyResearchStore ? { researchStore: propertyResearchStore, cacheTtlMs: 6 * 60 * 60 * 1000 } : {}),
            ...fetchMetrics,
          },
        }, new PostgresPropertyPassportStore(pool));
        if (propertyResearchStore) {
          lastSafeCheckpoint = { phase: "PASSPORT_DRAFT_SAVED", seedUrl, finalUrl: seed.finalUrl, passportId: result.passport.passportId, versionId: result.persistence.versionId, version: result.persistence.version, factCandidateCount: result.collection.factCandidates.length, unassignedPageCount: result.collection.unassignedPages.length };
          await propertyResearchStore.saveRun({
            ...researchRun,
            passportId: result.passport.passportId,
            resolvedComplexName: identity.identity.name,
            resolvedCity: identity.identity.city,
            status: "COMPLETED",
            checkpoint: lastSafeCheckpoint,
            sourceCount: result.collection.pages.length,
            fetchCount,
            cacheHitCount,
          });
        }
        sendJson(res, 201, {
          runId,
          passportId: result.passport.passportId,
          passport: result.passport,
          version: { id: result.persistence.versionId, version: result.persistence.version, status: "DRAFT" },
          persistence: result.persistence,
          identity: identity.identity,
          collection: {
            pages: result.collection.pages.map((page) => ({ url: page.url, title: page.title, diagnostics: page.extraction.diagnostics })),
            factCandidates: result.collection.factCandidates,
            discoveredDocuments: result.collection.discoveredDocuments,
            unassignedPages: result.collection.unassignedPages,
            skipped: result.collection.skipped,
          },
          note: "Паспорт создан автоматически. Источник пока классифицирован как SECONDARY: его официальность не подтверждена. Все извлечённые сведения остаются CANDIDATE; страницы без явного структурированного scope не привязаны.",
        });
      } catch (error) {
        const possiblyCommittedVersionId = typeof lastSafeCheckpoint.versionId === "string" ? lastSafeCheckpoint.versionId : "";
        if (propertyResearchStore && possiblyCommittedVersionId) {
          try {
            if (await propertyResearchStore.hasPassportVersion(possiblyCommittedVersionId)) {
              const recoveredPassportId = typeof lastSafeCheckpoint.passportId === "string"
                ? lastSafeCheckpoint.passportId
                : "";
              const recoveredVersion = recoveredPassportId
                ? await new PostgresPropertyPassportStore(pool).getLatestVersion(recoveredPassportId)
                : undefined;
              if (recoveredVersion?.id === possiblyCommittedVersionId) {
                await propertyResearchStore.saveRun({
                  ...researchRun,
                  passportId: recoveredPassportId,
                  status: "COMPLETED",
                  checkpoint: { ...lastSafeCheckpoint, phase: "RECOVERED_AFTER_COMMIT", recoveredAt: new Date().toISOString() },
                  fetchCount,
                  cacheHitCount,
                });
                sendJson(res, 200, {
                  runId,
                  passportId: recoveredPassportId,
                  passport: recoveredVersion.snapshot,
                  version: { id: recoveredVersion.id, version: recoveredVersion.version, status: recoveredVersion.status },
                  persistence: { versionId: recoveredVersion.id, passportId: recoveredPassportId, version: recoveredVersion.version },
                  identity: {
                    name: recoveredVersion.snapshot.complex.name,
                    city: recoveredVersion.snapshot.complex.city,
                  },
                  collection: { factCandidates: [], unassignedPages: [], pages: [], skipped: [] },
                  recovered: true,
                  note: "Версия паспорта уже сохранена. Рабочее пространство восстановлено без повторной записи.",
                });
                return;
              }
            }
          } catch {
            // Preserve the original intake failure; the durable run can be inspected later.
          }
        }
        if (propertyResearchStore) {
          await propertyResearchStore.saveRun({
            ...researchRun,
            status: "FAILED",
            checkpoint: { phase: "FAILED", lastSafeCheckpoint, seedUrl, message: error instanceof Error ? error.message : "Unknown intake failure" },
            fetchCount,
            cacheHitCount,
          }).catch(() => undefined);
        }
        sendJson(res, 422, { runId, error: error instanceof Error ? error.message : "Автоматический сбор паспорта не выполнен.", code: "INTAKE_FAILED" });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport") {
      if (!pool) { sendJson(res, 503, { error: "Для создания паспорта настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req);
      if (!isObject(raw) || typeof raw.complexName !== "string" || typeof raw.city !== "string" ||
          typeof raw.sourceTitle !== "string" || !raw.complexName.trim() || !raw.city.trim() || !raw.sourceTitle.trim() ||
          (raw.buildingName !== undefined && typeof raw.buildingName !== "string") ||
          (raw.lotReference !== undefined && typeof raw.lotReference !== "string")) {
        sendJson(res, 400, { error: "Укажите название ЖК, город и название документа/источника." });
        return;
      }
      const now = new Date().toISOString();
      const complexId = randomUUID();
      const buildingName = typeof raw.buildingName === "string" ? raw.buildingName.trim().slice(0, 200) : "";
      const lotReference = typeof raw.lotReference === "string" ? raw.lotReference.trim().slice(0, 80) : "";
      if (lotReference && !buildingName) { sendJson(res, 400, { error: "Для номера квартиры сначала укажите корпус." }); return; }
      const buildingId = buildingName ? randomUUID() : "";
      const lotId = lotReference ? randomUUID() : "";
      let developerWebsiteSource: PropertyPassportDraft["sources"][number] | undefined;
      if (typeof raw.developerWebsiteUrl === "string" && raw.developerWebsiteUrl.trim()) {
        try {
          const website = new URL(raw.developerWebsiteUrl.trim());
          if (!["http:", "https:"].includes(website.protocol) || website.username || website.password) throw new Error("invalid");
          developerWebsiteSource = { id: randomUUID(), kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER", evidenceClass: "B", title: "Официальная страница ЖК на сайте застройщика", url: website.toString(), accessStatus: "ALLOWED", registeredAt: now };
        } catch { sendJson(res, 400, { error: "Укажите корректный публичный URL официального сайта застройщика (HTTP или HTTPS)." }); return; }
      }
      const passport: PropertyPassportDraft = {
        schemaVersion: "1.1",
        passportId: randomUUID(),
        createdAt: now,
        complex: { id: complexId, name: raw.complexName.trim().slice(0, 200), city: raw.city.trim().slice(0, 120) },
        buildings: buildingName ? [{ id: buildingId, complexId, name: buildingName }] : [],
        lots: lotReference ? [{ id: lotId, buildingId, unitReference: lotReference }] : [],
        sources: [{
          id: randomUUID(),
          kind: "OPERATOR",
          authority: "OPERATOR_CONFIRMATION",
          evidenceClass: "C",
          title: raw.sourceTitle.trim().slice(0, 255),
          accessStatus: "ALLOWED",
          registeredAt: now,
        }, ...(developerWebsiteSource ? [developerWebsiteSource] : [])],
        artifacts: [],
        evidence: [],
        facts: [],
        applicability: [],
        media: [],
      };
      const validation = validatePropertyPassportDraft(passport);
      if (validation.status === "BLOCKED") { sendJson(res, 422, { error: "Паспорт содержит некорректные исходные данные.", validation }); return; }
      const version = {
        id: randomUUID(),
        passportId: passport.passportId,
        version: 1,
        status: "DRAFT" as const,
        snapshot: passport,
        createdAt: now,
        createdBy: accessUsername,
      };
      try {
        const persistence = await new PostgresPropertyPassportStore(pool).saveVersion({ version, rawArtifacts: [] });
        sendJson(res, 201, { passportId: passport.passportId, sourceId: passport.sources[0]?.id, developerWebsiteSourceId: developerWebsiteSource?.id ?? null, subjectIds: { complexId, buildingId: buildingId || null, lotId: lotId || null }, version, passport, validation, persistence });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось создать паспорт." });
      }
      return;
    }

    const passportSubjectsMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/subjects$/.exec(req.url ?? "")
      : null;
    if (passportSubjectsMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 12_000);
      if (!isObject(raw) || !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          (raw.buildingId !== undefined && (typeof raw.buildingId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.buildingId))) ||
          (raw.buildingName !== undefined && typeof raw.buildingName !== "string") ||
          (raw.lotReference !== undefined && typeof raw.lotReference !== "string")) {
        sendJson(res, 400, { error: "Передайте номер текущей версии и корпус или название нового корпуса." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportSubjectsMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion) || latest.status !== "DRAFT") {
        sendJson(res, 409, { error: "Паспорт изменился или уже утверждён. Откройте актуальную DRAFT-версию.", latestVersion: latest.version }); return;
      }
      try {
        const result = addPassportSubject({
          passport: latest.snapshot,
          ...(typeof raw.buildingId === "string" ? { buildingId: raw.buildingId } : {}),
          ...(typeof raw.buildingName === "string" ? { buildingName: raw.buildingName } : {}),
          ...(typeof raw.lotReference === "string" ? { lotReference: raw.lotReference } : {}),
          createId: () => randomUUID(),
        });
        const now = new Date().toISOString();
        const version = {
          id: randomUUID(), passportId: latest.passportId, version: latest.version + 1,
          status: "DRAFT" as const, snapshot: result.passport, createdAt: now, createdBy: accessUsername,
        };
        const persistence = await store.saveVersion({ version, rawArtifacts: [] });
        sendJson(res, 201, {
          version: { id: version.id, passportId: version.passportId, version: version.version, status: version.status },
          passport: result.passport, buildingId: result.buildingId, lotId: result.lotId ?? null,
          persistence, validation: validatePropertyPassportDraft(result.passport),
          note: result.lotId
            ? "Квартира добавлена в паспорт. Добавьте и проверьте факты именно для этого лота."
            : "Корпус добавлен в паспорт. Добавьте квартиры, когда их номера станут известны.",
        });
      } catch (error) {
        const code = isObject(error) && typeof error.code === "string" ? error.code : "";
        if (code === "23505") {
          sendJson(res, 409, { error: "Паспорт изменился во время добавления структуры. Обновите его и повторите действие." }); return;
        }
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось добавить корпус или квартиру." });
      }
      return;
    }

    const passportLeadMagnetMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/lead-magnet$/.exec(req.url ?? "")
      : null;
    if (passportLeadMagnetMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 12_000);
      if (!isObject(raw) ||
          !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          typeof raw.artifactId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.artifactId) ||
          !["COMPLEX", "BUILDING", "LOT"].includes(String(raw.subjectScope)) ||
          typeof raw.subjectId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.subjectId) ||
          !["UNIT_PLAN", "MASTER_PLAN", "REAL_PHOTO", "VISUALIZATION", "CONSTRUCTION_PROGRESS", "VIDEO", "PRESENTATION", "DOCUMENT", "OTHER"].includes(String(raw.kind)) ||
          typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 200 ||
          typeof raw.deliverableSummary !== "string" || !raw.deliverableSummary.trim() || raw.deliverableSummary.length > 1000) {
        sendJson(res, 400, { error: "Выберите существующий материал и объект, укажите название и конкретную пользу для покупателя." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportLeadMagnetMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) {
        sendJson(res, 409, { error: "Паспорт уже изменился. Обновите рабочее пространство и повторите действие.", latestVersion: latest.version }); return;
      }
      const artifact = latest.snapshot.artifacts.find((item) => item.id === raw.artifactId);
      const source = artifact && latest.snapshot.sources.find((item) => item.id === artifact.sourceId);
      const subjectExists = raw.subjectScope === "COMPLEX"
        ? latest.snapshot.complex.id === raw.subjectId
        : raw.subjectScope === "BUILDING"
          ? latest.snapshot.buildings.some((item) => item.id === raw.subjectId)
          : latest.snapshot.lots.some((item) => item.id === raw.subjectId);
      if (!artifact || !source || source.accessStatus !== "ALLOWED" || !subjectExists ||
          latest.snapshot.media.some((item) => item.artifactId === artifact.id && item.leadMagnet)) {
        sendJson(res, 422, { error: "Артефакт, источник или объект не подходят для привязки; проверьте паспорт и отсутствие дубликата." }); return;
      }
      const now = new Date().toISOString();
      const media: PassportMediaAsset = {
        id: randomUUID(),
        subjectScope: raw.subjectScope as PassportScope,
        subjectId: raw.subjectId,
        kind: raw.kind as PassportMediaAsset["kind"],
        sourceId: artifact.sourceId,
        artifactId: artifact.id,
        rightsStatus: "CONFIRMED",
        rightsConfirmedBy: accessUsername,
        rightsConfirmedAt: now,
        capturedAt: artifact.capturedAt,
        displayLabel: raw.title.trim(),
        leadMagnet: {
          deliverableSummary: raw.deliverableSummary.trim(),
          primary: true,
          ownerId: accessUsername,
          approvalStatus: "APPROVED",
          approvedBy: accessUsername,
          approvedAt: now,
          deliveryChannels: ["AVITO_CHAT"],
        },
      };
      const mediaWithOwnerSelection = latest.snapshot.media.map((existing) =>
        existing.leadMagnet &&
        existing.subjectScope === media.subjectScope &&
        existing.subjectId === media.subjectId
          ? { ...existing, leadMagnet: { ...existing.leadMagnet, primary: false } }
          : existing,
      );
      const version = {
        id: randomUUID(),
        passportId: latest.passportId,
        version: latest.version + 1,
        status: "DRAFT" as const,
        snapshot: { ...latest.snapshot, media: [...mediaWithOwnerSelection, media] },
        createdAt: now,
        createdBy: accessUsername,
      };
      try {
        const persistence = await store.saveVersion({ version, rawArtifacts: [] });
        sendJson(res, 201, {
          version: { id: version.id, passportId: version.passportId, version: version.version, status: version.status },
          passport: version.snapshot,
          validation: persistence.validation,
          note: "Выбранный материал привязан к новой версии паспорта и доступен генератору объявлений. Отдельное утверждение не требуется.",
        });
      } catch (error) {
        const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code?: unknown }).code) : "";
        if (code === "23505") {
          sendJson(res, 409, { error: "Паспорт изменился во время привязки презентации. Обновите его и повторите действие." }); return;
        }
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось привязать презентацию." });
      }
      return;
    }

    const passportApprovalMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/approve$/.exec(req.url ?? "")
      : null;
    if (passportApprovalMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 4_000);
      if (!isObject(raw) || raw.confirmApproval !== true ||
          !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1) {
        sendJson(res, 400, { error: "Подтвердите утверждение и передайте номер текущей версии паспорта." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportApprovalMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) {
        sendJson(res, 409, { error: "Паспорт уже изменился. Обновите рабочее пространство перед утверждением.", latestVersion: latest.version }); return;
      }
      try {
        const now = new Date().toISOString();
        const approved = approvePropertyPassportVersion({
          current: latest,
          reviewerId: accessUsername,
          approvedAt: now,
          createId: () => randomUUID(),
        });
        const persistence = await store.saveVersion({ version: approved.version, rawArtifacts: [] });
        sendJson(res, 201, {
          version: {
            id: approved.version.id,
            passportId: approved.version.passportId,
            version: approved.version.version,
            status: approved.version.status,
            createdAt: approved.version.createdAt,
            createdBy: approved.version.createdBy,
            approvedBy: approved.version.approvedBy,
            approvedAt: approved.version.approvedAt,
          },
          passport: approved.version.snapshot,
          validation: approved.validation,
          persistence,
          note: "Утверждена новая неизменяемая версия паспорта. Предыдущие версии сохранены без изменений.",
        });
      } catch (error) {
        const code = typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
        if (code === "23505") {
          sendJson(res, 409, { error: "Паспорт изменился во время утверждения. Обновите его и повторите действие.", status: "PASSPORT_VERSION_STALE" });
          return;
        }
        sendJson(res, 422, {
          error: error instanceof Error ? error.message : "Не удалось утвердить паспорт.",
          status: "PASSPORT_APPROVAL_BLOCKED",
        });
      }
      return;
    }

    const passportManualFactMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/facts$/.exec(req.url ?? "")
      : null;
    if (passportManualFactMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 12_000);
      if (!isObject(raw) || !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          typeof raw.scope !== "string" || !["COMPLEX", "BUILDING", "LOT"].includes(raw.scope) ||
          typeof raw.factKey !== "string" || typeof raw.subjectId !== "string" ||
          (typeof raw.value !== "string" && typeof raw.value !== "number") ||
          (typeof raw.value === "number" && !Number.isFinite(raw.value)) ||
          (raw.unit !== undefined && typeof raw.unit !== "string") || typeof raw.rationale !== "string") {
        sendJson(res, 400, { error: "Передайте версию, характеристику, уровень объекта, значение и происхождение факта." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportManualFactMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion) || latest.status !== "DRAFT") {
        sendJson(res, 409, { error: "Паспорт изменился или уже утверждён. Откройте актуальную DRAFT-версию.", latestVersion: latest.version }); return;
      }
      try {
        const result = addPassportFact({
          passport: latest.snapshot,
          scope: raw.scope as PassportScope,
          factKey: raw.factKey,
          subjectId: raw.subjectId,
          value: raw.value,
          ...(typeof raw.unit === "string" ? { unit: raw.unit } : {}),
          rationale: raw.rationale,
          reviewerId: accessUsername,
          observedAt: new Date().toISOString(),
          createId: (kind) => randomUUID(),
        });
        const now = new Date().toISOString();
        const version = {
          id: randomUUID(), passportId: latest.passportId, version: latest.version + 1,
          status: "DRAFT" as const, snapshot: result.passport, createdAt: now, createdBy: accessUsername,
        };
        const persistence = await store.saveVersion({ version, rawArtifacts: [] });
        sendJson(res, 201, {
          version: { id: version.id, passportId: version.passportId, version: version.version, status: version.status },
          passport: result.passport, fact: result.fact, validation: result.validation, persistence,
          note: "Факт сохранён как CANDIDATE. Он не будет использоваться в объявлении до отдельной проверки и подтверждения.",
        });
      } catch (error) {
        const code = isObject(error) && typeof error.code === "string" ? error.code : "";
        if (code === "23505") {
          sendJson(res, 409, { error: "Паспорт изменился во время добавления факта. Обновите его и повторите действие." }); return;
        }
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось добавить факт." });
      }
      return;
    }

    const passportReviewMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/review$/.exec(req.url ?? "")
      : null;
    if (passportReviewMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 16_000);
      if (!isObject(raw) || !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          typeof raw.factId !== "string" || !["APPROVE", "RECHECK", "REJECT", "CORRECT"].includes(String(raw.action))) {
        sendJson(res, 400, { error: "Передайте expectedVersion, factId и action: APPROVE / RECHECK / REJECT / CORRECT." }); return;
      }
      let decision: PassportFactDecision;
      if (raw.action === "APPROVE") decision = { action: "APPROVE" };
      else if (raw.action === "RECHECK") {
        if (typeof raw.rationale !== "string") { sendJson(res, 400, { error: "Для повторной проверки укажите основание." }); return; }
        decision = { action: "RECHECK", rationale: raw.rationale };
      } else if (raw.action === "REJECT") {
        if (typeof raw.rationale !== "string") { sendJson(res, 400, { error: "Для отклонения укажите причину." }); return; }
        decision = { action: "REJECT", rationale: raw.rationale };
      } else {
        if ((typeof raw.value !== "string" && typeof raw.value !== "number") || typeof raw.rationale !== "string" ||
            (raw.unit !== undefined && typeof raw.unit !== "string")) {
          sendJson(res, 400, { error: "Для исправления укажите новое значение и основание." }); return;
        }
        decision = { action: "CORRECT", value: raw.value, rationale: raw.rationale,
          ...(typeof raw.unit === "string" ? { unit: raw.unit } : {}) };
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportReviewMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) {
        sendJson(res, 409, { error: "Паспорт уже изменился. Обновите версию и повторите решение.", latestVersion: latest.version }); return;
      }
      try {
        const now = new Date().toISOString();
        const result = reviewPassportFact({
          passport: latest.snapshot,
          factId: raw.factId,
          decision,
          reviewerId: accessUsername,
          reviewedAt: now,
          createId: () => randomUUID(),
        });
        const version = {
          id: randomUUID(),
          passportId: latest.passportId,
          version: latest.version + 1,
          status: "DRAFT" as const,
          snapshot: result.passport,
          createdAt: now,
          createdBy: accessUsername,
        };
        const persistence = await store.saveVersion({ version, rawArtifacts: [] });
        sendJson(res, 201, {
          version: { id: version.id, version: version.version, status: version.status },
          passport: result.passport,
          reviewedFact: result.reviewedFact,
          correctedFact: result.correctedFact,
          validation: result.validation,
          persistence,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Не удалось сохранить решение менеджера.";
        sendJson(res, 422, { error: message });
      }
      return;
    }

    const passportApplicabilityMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/applicability$/.exec(req.url ?? "")
      : null;
    if (passportApplicabilityMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 24_000);
      if (!isObject(raw) || !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          typeof raw.action !== "string" || !["CREATE", "REVOKE"].includes(raw.action) || typeof raw.rationale !== "string") {
        sendJson(res, 400, { error: "Передайте expectedVersion, action и основание решения." }); return;
      }
      let decision: ApplicabilityDecision;
      if (raw.action === "REVOKE") {
        if (typeof raw.applicabilityId !== "string") { sendJson(res, 400, { error: "Укажите ID связи для отзыва." }); return; }
        decision = { action: "REVOKE", applicabilityId: raw.applicabilityId, rationale: raw.rationale };
      } else {
        if (typeof raw.factId !== "string" || (raw.targetScope !== "BUILDING" && raw.targetScope !== "LOT") ||
            !Array.isArray(raw.targetSubjectIds) || raw.targetSubjectIds.some((id) => typeof id !== "string") ||
            (raw.effectiveAt !== undefined && typeof raw.effectiveAt !== "string") ||
            (raw.expiresAt !== undefined && typeof raw.expiresAt !== "string")) {
          sendJson(res, 400, { error: "Для создания укажите факт, тип цели и конкретные ID корпусов/квартир." }); return;
        }
        decision = { action: "CREATE", factId: raw.factId, targetScope: raw.targetScope,
          targetSubjectIds: raw.targetSubjectIds as string[], rationale: raw.rationale,
          ...(typeof raw.effectiveAt === "string" ? { effectiveAt: raw.effectiveAt } : {}),
          ...(typeof raw.expiresAt === "string" ? { expiresAt: raw.expiresAt } : {}) };
      }
      try {
        const now = new Date().toISOString();
        const result = await persistPassportApplicabilityDecision({
          store: new PostgresPropertyPassportStore(pool),
          passportId: passportApplicabilityMatch[1]!,
          expectedVersion: Number(raw.expectedVersion),
          decision,
          reviewerId: accessUsername,
          reviewedAt: now,
          createId: () => randomUUID(),
        });
        if (result.status === "NOT_FOUND") { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
        if (result.status === "CONFLICT") {
          sendJson(res, 409, { error: "Паспорт уже изменился. Обновите версию.", latestVersion: result.latestVersion }); return;
        }
        sendJson(res, 201, result);
      } catch (error) {
        const dbCode = isObject(error) && typeof error.code === "string" ? error.code : "";
        if (dbCode === "23505") {
          sendJson(res, 409, { error: "Версия паспорта уже создана параллельным запросом. Обновите паспорт." }); return;
        }
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось изменить применимость факта." });
      }
      return;
    }

    const passportCollectionUrl = new URL(req.url ?? "/", "http://content-studio.local");
    const researchRunMatch = req.method === "GET"
      ? /^\/api\/property-research-runs\/([A-Za-z0-9_-]{1,160})$/.exec(passportCollectionUrl.pathname)
      : null;
    if (researchRunMatch) {
      if (!propertyResearchStore) { sendJson(res, 503, { error: "Хранилище исследований недоступно: настройте DATABASE_URL и примените миграцию 0060." }); return; }
      const run = await propertyResearchStore.loadRun(researchRunMatch[1]!);
      if (!run) { sendJson(res, 404, { error: "Исследование не найдено." }); return; }
      sendJson(res, 200, { run });
      return;
    }

    if (req.method === "GET" && passportCollectionUrl.pathname === "/api/property-passports") {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const limit = Number(passportCollectionUrl.searchParams.get("limit") ?? 50);
      const offset = Number(passportCollectionUrl.searchParams.get("offset") ?? 0);
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 || !Number.isSafeInteger(offset) || offset < 0) {
        sendJson(res, 400, { error: "Некорректные параметры списка паспортов." }); return;
      }
      try {
        const items = await new PostgresPropertyPassportStore(pool).listLatestPassports(limit, offset);
        sendJson(res, 200, { items, limit, offset });
      } catch (error) {
        const dbCode = isObject(error) && typeof error.code === "string" ? error.code : "";
        if (dbCode === "42P01") { sendJson(res, 503, { error: "Хранилище паспортов ещё не подготовлено: примените миграции 0055–0057." }); return; }
        throw error;
      }
      return;
    }
    const passportFactsUrl = new URL(req.url ?? "/", "http://content-studio.local");
    const passportFactsMatch = req.method === "GET"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/facts$/.exec(passportFactsUrl.pathname)
      : null;
    if (passportFactsMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const url = passportFactsUrl;
      const scopeValue = url.searchParams.get("scope");
      const statusValue = url.searchParams.get("status");
      const subjectId = url.searchParams.get("subjectId")?.trim() || undefined;
      const rawVersion = url.searchParams.get("version");
      const requestedVersion = rawVersion === null ? undefined : Number(rawVersion);
      const allowedStatuses = ["CANDIDATE", "VERIFIED", "OPERATOR_CONFIRMED", "CONFLICTED", "STALE", "REJECTED", "UNKNOWN"];
      if (scopeValue && !["COMPLEX", "BUILDING", "LOT"].includes(scopeValue)) {
        sendJson(res, 400, { error: "scope должен быть COMPLEX, BUILDING или LOT." }); return;
      }
      if (statusValue && !allowedStatuses.includes(statusValue)) {
        sendJson(res, 400, { error: "Недопустимый статус факта." }); return;
      }
      if (rawVersion !== null && (!Number.isSafeInteger(requestedVersion) || requestedVersion! < 1)) {
        sendJson(res, 400, { error: "version должен быть положительным целым номером версии." }); return;
      }
      const rawLimit = Number(url.searchParams.get("limit") ?? 50);
      const rawOffset = Number(url.searchParams.get("offset") ?? 0);
      if (!Number.isSafeInteger(rawLimit) || rawLimit < 1 || rawLimit > 100 ||
          !Number.isSafeInteger(rawOffset) || rawOffset < 0 ||
          (subjectId !== undefined && subjectId.length > 160)) {
        sendJson(res, 400, { error: "Некорректные параметры пагинации или subjectId." }); return;
      }
      try {
        const store = new PostgresPropertyPassportStore(pool);
        if (requestedVersion !== undefined) {
          const versions = await store.listVersions(passportFactsMatch[1]!);
          if (!versions.some((item) => item.version === requestedVersion)) {
            sendJson(res, 404, { error: "Версия паспорта не найдена." }); return;
          }
        }
        const page = await store.listNormalizedFacts(passportFactsMatch[1]!, {
          ...(requestedVersion !== undefined ? { version: requestedVersion } : {}),
          ...(scopeValue ? { scope: scopeValue as "COMPLEX" | "BUILDING" | "LOT" } : {}),
          ...(subjectId ? { subjectId } : {}),
          ...(statusValue ? { status: statusValue } : {}),
          limit: rawLimit,
          offset: rawOffset,
        });
        sendJson(res, 200, page);
      } catch (error) {
        const dbCode = isObject(error) && typeof error.code === "string" ? error.code : "";
        if (dbCode === "42P01") {
          sendJson(res, 503, { error: "Нормализованный реестр ещё не доступен: примените миграцию 0057 после резервного копирования.", code: "PASSPORT_FACT_REGISTRY_NOT_READY" }); return;
        }
        throw error;
      }
      return;
    }

    const passportVersionsMatch = req.method === "GET"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/versions$/.exec(req.url ?? "")
      : null;
    if (passportVersionsMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const store = new PostgresPropertyPassportStore(pool);
      sendJson(res, 200, { versions: await store.listVersions(passportVersionsMatch[1]!) });
      return;
    }

    const passportMarketingProfileMatch = req.method === "GET"
       ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/marketing-profile$/.exec(new URL(req.url ?? "/", "http://content-studio.local").pathname)
       : null;
     if (passportMarketingProfileMatch) {
       if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
       try {
         const latest = await new PostgresPropertyPassportStore(pool).getLatestVersion(passportMarketingProfileMatch[1]!);
         if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
         const profile = buildComplexMarketingProfile(latest.snapshot, {
           passportVersion: latest.version,
           nearbyDestinations: deriveNearbyDestinationsFromPassportFacts(latest.snapshot),
         });
         sendJson(res, 200, { profile });
       } catch (error) {
         sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось построить маркетинговый профиль." });
       }
       return;
     }

     const passportLatestMatch = req.method === "GET"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)$/.exec(req.url ?? "")
      : null;
    if (passportLatestMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const latest = await new PostgresPropertyPassportStore(pool).getLatestVersion(passportLatestMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      sendJson(res, 200, { version: latest, passport: latest.snapshot });
      return;
    }

    const passportArtifactExtractionMatch = req.method === "GET"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/artifacts\/([A-Za-z0-9_-]+)\/extract$/.exec(req.url ?? "")
      : null;
    if (passportArtifactExtractionMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      try {
        const store = new PostgresPropertyPassportStore(pool);
        const passportId = passportArtifactExtractionMatch[1]!;
        const artifactId = passportArtifactExtractionMatch[2]!;
        const latest = await store.getLatestVersion(passportId);
        if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
        const metadata = latest.snapshot.artifacts.find((item) => item.id === artifactId);
        const artifact = await store.getUploadArtifact(passportId, artifactId);
        if (!metadata || !artifact) { sendJson(res, 404, { error: "Документ не найден в актуальном паспорте." }); return; }
        if (metadata.sourceId !== artifact.sourceId || metadata.mediaType !== artifact.mediaType ||
            metadata.sha256 !== artifact.sha256 || metadata.byteSize !== artifact.byteSize ||
            metadata.storageRef !== `artifact:${artifactId}`) {
          sendJson(res, 409, { error: "Метаданные документа не совпадают с сохранённым оригиналом." }); return;
        }
        const extraction = artifact.mediaType === "application/rtf" || artifact.mediaType === "text/rtf"
          ? await extractRtfDocument(artifact.content)
          : await extractDocxDocument(artifact.content);
        sendJson(res, 200, { passportId, artifactId, fileName: artifact.fileName, sha256: artifact.sha256, extraction });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось восстановить структуру документа." });
      }
      return;
    }

    const passportArtifactMatch = req.method === "GET"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/artifacts\/([A-Za-z0-9_-]+)$/.exec(req.url ?? "")
      : null;
    if (passportArtifactMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const artifact = await new PostgresPropertyPassportStore(pool).getUploadArtifact(passportArtifactMatch[1]!, passportArtifactMatch[2]!);
      if (!artifact) { sendJson(res, 404, { error: "Файл паспорта не найден." }); return; }
      const fallbackName = artifact.fileName.replace(/[^A-Za-z0-9._-]/g, "_");
      res.writeHead(200, {
        "Content-Type": artifact.mediaType,
        "Content-Length": artifact.byteSize,
        "Content-Disposition": `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodeURIComponent(artifact.fileName)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(artifact.content);
      return;
    }

    const passportUploadMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/(?:documents|docx)$/.exec(req.url ?? "")
      : null;
    if (passportUploadMatch) {
      if (!pool) { sendJson(res, 503, { error: "Для загрузки документов настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 7_100_000);
      if (!isObject(raw) || typeof raw.fileName !== "string" || typeof raw.contentBase64 !== "string" ||
          !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          raw.contentBase64.length > 7_000_000 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw.contentBase64) ||
          (!raw.fileName.toLowerCase().endsWith(".csv") && !raw.fileName.toLowerCase().endsWith(".xlsx"))) {
        sendJson(res, 400, { error: "Передайте имя файла и корректный Base64 документа." }); return;
      }
      const bytes = Buffer.from(raw.contentBase64, "base64");
      if (bytes.length < 1 || bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== raw.contentBase64) {
        sendJson(res, 400, { error: "DOCX или RTF должен занимать от 1 байта до 5 МБ." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportUploadMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) { sendJson(res, 409, { error: "Паспорт изменился после выбора файла. Обновите рабочее пространство и повторите загрузку." }); return; }
      const source = latest.snapshot.sources.find((item) =>
        item.kind === "OPERATOR" && item.authority === "OPERATOR_CONFIRMATION" && item.accessStatus === "ALLOWED");
      if (!source) { sendJson(res, 422, { error: "В паспорте не зарегистрирован разрешённый источник OPERATOR_CONFIRMATION." }); return; }
      let artifactId = "";
      try {
        const result = await ingestDocxIntoPassport({
          passport: latest.snapshot,
          sourceId: source.id,
          versionNumber: latest.version + 1,
          fileName: raw.fileName,
          uploadedBy: accessUsername,
          bytes,
          mappings: [],
          capturedAt: new Date().toISOString(),
          createId: (kind) => {
            const id = randomUUID();
            if (kind === "artifact") artifactId = id;
            return id;
          },
        }, store);
        sendJson(res, 201, {
          passportId: result.passport.passportId,
          artifactId,
          artifact: result.passport.artifacts.find((item) => item.id === artifactId),
          passport: result.passport,
          version: { id: result.version.id, version: result.version.version, status: result.version.status },
          extraction: result.extraction,
          validation: result.validation,
          persistence: result.persistence,
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось обработать документ." });
      }
      return;
    }

    const passportInventoryCsvMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/inventory-(?:csv|file)$/.exec(req.url ?? "")
      : null;
    if (passportInventoryCsvMatch) {
      if (!pool) { sendJson(res, 503, { error: "Для импорта квартир настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 7_100_000);
      if (!isObject(raw) || typeof raw.fileName !== "string" || typeof raw.contentBase64 !== "string" ||
          !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1 ||
          raw.contentBase64.length > 7_000_000 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw.contentBase64) ||
          (!raw.fileName.toLowerCase().endsWith(".csv") && !raw.fileName.toLowerCase().endsWith(".xlsx"))) {
        sendJson(res, 400, { error: "Передайте CSV/XLSX-файл и корректный expectedVersion." }); return;
      }
      const bytes = Buffer.from(raw.contentBase64, "base64");
      if (bytes.length < 1 || bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== raw.contentBase64) {
        sendJson(res, 400, { error: "CSV/XLSX должен занимать от 1 байта до 5 МБ." }); return;
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportInventoryCsvMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) {
        sendJson(res, 409, { error: "Паспорт изменился после выбора файла. Обновите рабочее пространство и повторите импорт." }); return;
      }
      try {
        const importInput = {
          passport: latest.snapshot,
          versionNumber: latest.version + 1,
          fileName: raw.fileName,
          uploadedBy: accessUsername,
          bytes,
          capturedAt: new Date().toISOString(),
          createId: () => randomUUID(),
        };
        const result = raw.fileName.toLowerCase().endsWith(".xlsx")
          ? await importApartmentInventoryXlsx(importInput)
          : importApartmentInventoryCsv(importInput);
        if (result.duplicateFile) {
          sendJson(res, 200, {
            duplicateFile: true, passportId: latest.passportId, version: latest.version,
            artifactId: result.artifactId, sha256: result.sha256, warnings: result.warnings,
          });
          return;
        }
        const persistence = await store.saveVersion({
          version: result.version,
          rawArtifacts: [{ artifactId: result.artifactId, content: bytes, fileName: raw.fileName, uploadedBy: accessUsername }],
        });
        sendJson(res, 201, {
          passportId: result.passport.passportId,
          passport: result.passport,
          version: { id: result.version.id, version: result.version.version, status: result.version.status },
          artifactId: result.artifactId,
          sha256: result.sha256,
          importedRows: result.importedRows,
          createdBuildings: result.createdBuildings,
          createdLots: result.createdLots,
          updatedLots: result.updatedLots,
          unchangedLots: result.unchangedLots,
          changedLotIds: result.changedLotIds,
          unchangedLotIds: result.unchangedLotIds,
          skippedRows: result.skippedRows,
          warnings: result.warnings,
          errors: result.errors,
          persistence,
          validation: validatePropertyPassportDraft(result.passport),
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось импортировать квартиры из CSV/XLSX." });
      }
      return;
    }

    const passportMapMatch = req.method === "POST"
      ? /^\/api\/property-passport\/([A-Za-z0-9_-]+)\/artifacts\/([A-Za-z0-9_-]+)\/map$/.exec(req.url ?? "")
      : null;
    if (passportMapMatch) {
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req);
      const mappingInput: unknown = isObject(raw) && raw.mappings !== undefined ? raw.mappings : [];
      if (!Array.isArray(mappingInput) || mappingInput.length < 1 || mappingInput.length > 200) {
        sendJson(res, 400, { error: "Передайте от 1 до 200 явных document mappings." }); return;
      }
      const mappings: DocxPassportMapping[] = [];
      for (const item of mappingInput as unknown[]) {
        if (!isObject(item) || typeof item.locator !== "string" || typeof item.fieldKey !== "string" ||
            typeof item.subjectId !== "string" || !["COMPLEX", "BUILDING", "LOT"].includes(String(item.scope)) ||
            (item.confidence !== undefined && typeof item.confidence !== "number") ||
            (item.unit !== undefined && typeof item.unit !== "string")) {
          sendJson(res, 400, { error: "Некорректный document mapping." }); return;
        }
        mappings.push({
          locator: item.locator,
          fieldKey: item.fieldKey,
          scope: String(item.scope) as PassportScope,
          subjectId: item.subjectId,
          ...(typeof item.confidence === "number" ? { confidence: item.confidence } : {}),
          ...(typeof item.unit === "string" ? { unit: item.unit } : {}),
        });
      }
      const store = new PostgresPropertyPassportStore(pool);
      const latest = await store.getLatestVersion(passportMapMatch[1]!);
      if (!latest) { sendJson(res, 404, { error: "Паспорт не найден." }); return; }
      if (!isObject(raw) || !Number.isSafeInteger(raw.expectedVersion) || Number(raw.expectedVersion) < 1) { sendJson(res, 400, { error: "Передайте expectedVersion исходного паспорта." }); return; }
      if (latest.version !== Number(raw.expectedVersion)) { sendJson(res, 409, { error: "Паспорт изменился после подготовки сопоставления. Обновите данные и повторите действие." }); return; }
      try {
        const result = await mapStoredDocxIntoPassport({
          passport: latest.snapshot,
          artifactId: passportMapMatch[2]!,
          versionNumber: latest.version + 1,
          uploadedBy: accessUsername,
          mappings,
          createdAt: new Date().toISOString(),
          createId: () => randomUUID(),
        }, store);
        sendJson(res, 201, {
          version: { id: result.version.id, version: result.version.version, status: result.version.status },
          validation: result.validation,
          extraction: result.extraction,
          factCandidates: result.mapping.factCandidates,
          skippedMappings: result.mapping.skipped,
          persistence: result.persistence,
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось сохранить mappings." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/docx") {
      if (!pool) { sendJson(res, 503, { error: "Для загрузки DOCX настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 7_100_000);
      if (!isObject(raw) || !isObject(raw.passport) || typeof raw.sourceId !== "string" ||
          typeof raw.fileName !== "string" || typeof raw.contentBase64 !== "string" ||
          !Number.isSafeInteger(raw.versionNumber) || Number(raw.versionNumber) < 1) {
        sendJson(res, 400, { error: "Передайте passport, sourceId, fileName, versionNumber и contentBase64." });
        return;
      }
      if (raw.contentBase64.length > 7_000_000 ||
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(raw.contentBase64)) {
        sendJson(res, 400, { error: "Документ должен быть передан как корректная Base64-строка." });
        return;
      }
      const bytes = Buffer.from(raw.contentBase64, "base64");
      if (bytes.length < 1 || bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== raw.contentBase64) {
        sendJson(res, 400, { error: "DOCX или RTF должен занимать от 1 байта до 5 МБ и иметь корректную Base64-кодировку." });
        return;
      }

      const passport = raw.passport as unknown as PropertyPassportDraft;
      if (!Array.isArray(passport.sources) || !Array.isArray(passport.buildings) ||
          !Array.isArray(passport.lots) || !Array.isArray(passport.artifacts) ||
          !Array.isArray(passport.evidence) || !Array.isArray(passport.facts)) {
        sendJson(res, 400, { error: "Паспорт должен содержать реестр источников, артефактов, evidence и facts." });
        return;
      }
      const mappingInput: unknown = raw.mappings === undefined ? [] : raw.mappings;
      if (!Array.isArray(mappingInput) || mappingInput.length > 200) {
        sendJson(res, 400, { error: "Передайте не более 200 явных document mappings." });
        return;
      }

      const mappings: DocxPassportMapping[] = [];
      for (const item of mappingInput as unknown[]) {
        if (!isObject(item) || typeof item.locator !== "string" ||
            typeof item.fieldKey !== "string" || typeof item.subjectId !== "string" ||
            !["COMPLEX", "BUILDING", "LOT"].includes(String(item.scope)) ||
            (item.confidence !== undefined && typeof item.confidence !== "number") ||
            (item.unit !== undefined && typeof item.unit !== "string")) {
          sendJson(res, 400, { error: "Каждый mapping должен содержать locator, fieldKey, scope и subjectId; confidence/unit — необязательны." });
          return;
        }
        mappings.push({
          locator: item.locator,
          fieldKey: item.fieldKey,
          scope: String(item.scope) as PassportScope,
          subjectId: item.subjectId,
          ...(typeof item.confidence === "number" ? { confidence: item.confidence } : {}),
          ...(typeof item.unit === "string" ? { unit: item.unit } : {}),
        });
      }

      try {
        const result = await ingestDocxIntoPassport({
          passport,
          sourceId: raw.sourceId,
          versionNumber: Number(raw.versionNumber),
          fileName: raw.fileName,
          uploadedBy: accessUsername,
          bytes,
          mappings,
          capturedAt: new Date().toISOString(),
          createId: () => randomUUID(),
        }, new PostgresPropertyPassportStore(pool));
        sendJson(res, 201, {
          passport: result.passport,
          version: { id: result.version.id, version: result.version.version, status: result.version.status },
          validation: result.validation,
          extraction: {
            blocks: result.extraction.blocks,
            warnings: result.extraction.warnings,
            diagnostics: result.extraction.diagnostics,
          },
          factCandidates: result.mapping.factCandidates,
          skippedMappings: result.mapping.skipped,
          persistence: result.persistence,
          note: "Оригинальный документ сохранён вместе с SHA-256 и uploader ID. Все извлечённые значения остаются CANDIDATE до отдельной проверки менеджером.",
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось обработать DOCX." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/collect") {
      if (!pool) { sendJson(res, 503, { error: "Для сбора паспорта настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 2_000_000);
      if (!isObject(raw) || !isObject(raw.passport) || typeof raw.seedUrl !== "string" ||
          typeof raw.sourceId !== "string" || !Array.isArray(raw.pageAssignments) ||
          !Number.isSafeInteger(raw.versionNumber) || Number(raw.versionNumber) < 1) {
        sendJson(res, 400, { error: "Передайте passport, seedUrl, sourceId, versionNumber и pageAssignments." });
        return;
      }

      const submittedPassport = raw.passport as unknown as PropertyPassportDraft;
      if (typeof submittedPassport.passportId !== "string" || !submittedPassport.passportId.trim()) {
        sendJson(res, 400, { error: "В паспорте отсутствует идентификатор." });
        return;
      }
      const passportStore = new PostgresPropertyPassportStore(pool);
      const latestPassportVersion = await passportStore.getLatestVersion(submittedPassport.passportId);
      if (!latestPassportVersion || latestPassportVersion.version + 1 !== Number(raw.versionNumber)) {
        sendJson(res, 409, { error: "Паспорт уже изменился. Обновите его перед сбором или сопоставлением страниц.", status: "PASSPORT_VERSION_STALE" });
        return;
      }
      const passport = latestPassportVersion.snapshot as PropertyPassportDraft;
      if (!Array.isArray(passport.sources)) {
        sendJson(res, 400, { error: "В паспорте отсутствует реестр источников." });
        return;
      }
      const source = passport.sources.find((item) => item.id === raw.sourceId);
      if (!source) {
        sendJson(res, 400, { error: "Выбранный sourceId не зарегистрирован в паспорте." });
        return;
      }

      if (raw.pageAssignments.length > 40) {
        sendJson(res, 400, { error: "Можно передать не более 40 явных назначений страниц." });
        return;
      }
      const assignments = new Map<string, { scope: PassportScope; subjectId: string }>();
      for (const item of raw.pageAssignments) {
        if (!isObject(item) || typeof item.url !== "string" ||
            typeof item.subjectId !== "string" || !item.subjectId.trim() ||
            !["COMPLEX", "BUILDING", "LOT"].includes(String(item.scope))) {
          sendJson(res, 400, { error: "Каждое назначение должно содержать url, scope и subjectId." });
          return;
        }
        let normalizedUrl: string;
        try {
          const parsed = new URL(item.url);
          parsed.hash = "";
          normalizedUrl = parsed.toString();
        } catch {
          sendJson(res, 400, { error: "В pageAssignments обнаружен некорректный URL." });
          return;
        }
        if (assignments.has(normalizedUrl)) {
          sendJson(res, 400, { error: "URL в pageAssignments не должен повторяться." });
          return;
        }
        if (!source.url || new URL(normalizedUrl).origin !== new URL(source.url).origin) {
          sendJson(res, 400, { error: "Сопоставлять можно только страницы зарегистрированного сайта застройщика." });
          return;
        }
        const scope = String(item.scope) as PassportScope;
        const subjectId = item.subjectId.trim();
        const validSubject = scope === "COMPLEX"
          ? subjectId === passport.complex.id
          : scope === "BUILDING"
            ? passport.buildings.some(building => building.id === subjectId && building.complexId === passport.complex.id)
            : passport.lots.some(lot => lot.id === subjectId && passport.buildings.some(building => building.id === lot.buildingId && building.complexId === passport.complex.id));
        if (!validSubject) {
          sendJson(res, 400, { error: "Выбранный корпус или лот не принадлежит этому ЖК." });
          return;
        }
        assignments.set(normalizedUrl, { scope, subjectId });
      }

      try {
        const result = await ingestDeveloperSiteIntoPassport({
          seedUrl: raw.seedUrl,
          passport,
          source,
          observedAt: new Date().toISOString(),
          versionId: randomUUID(),
          versionNumber: Number(raw.versionNumber),
          createdBy: accessUsername,
          createId: () => randomUUID(),
          assignPage: ({ url }) => assignments.get(url),
          ...(raw.includeSeedPage === false ? {} : { seedPageAssignment: { scope: "COMPLEX" as const, subjectId: passport.complex.id } }),
          ...(raw.onlyAssignedPages === true ? { onlyAssignedPages: true } : {}),
          ...(raw.skipSeedPage === true ? { skipSeedPage: true } : {}),
          maxHtmlPages: raw.maxHtmlPages === undefined ? undefined : Number(raw.maxHtmlPages),
          fetchOptions: {
            hostLimiter: new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 }),
            ...(propertyResearchStore ? { researchStore: propertyResearchStore, cacheTtlMs: 6 * 60 * 60 * 1000 } : {}),
          },
        }, passportStore);
        sendJson(res, 200, {
          passport: result.passport,
          passportValidation: result.passportValidation,
          persistence: result.persistence,
          collection: {
            pages: result.collection.pages.map((page) => ({ url: page.url, title: page.title, diagnostics: page.extraction.diagnostics })),
            discoveredDocuments: result.collection.discoveredDocuments,
            downloadedDocuments: result.collection.downloadedDocuments,
            factCandidates: result.collection.factCandidates,
            skipped: result.collection.skipped,
            unassignedPages: result.collection.unassignedPages,
          },
          note: "Все извлечённые факты сохранены как CANDIDATE. Для публикации требуется проверка и подтверждение менеджером.",
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось собрать паспорт объекта." });
      }
      return;
    }

    const requestUrl = new URL(req.url ?? "/", "http://localhost");
    const batchExportMatch = requestUrl.pathname.match(/^\/api\/property-passport\/batch-draft\/([0-9a-f-]{36})\/export\.csv$/i);
    if (req.method === "GET" && batchExportMatch) {
      if (!newBuildBatchStore || !contentStore || !pool) { sendJson(res, 503, { error: "Хранилище массовой генерации недоступно." }); return; }
      const batchId = batchExportMatch[1]!;
      const run = await newBuildBatchStore.getRun(batchId);
      if (!run) { sendJson(res, 404, { error: "Партия генерации не найдена." }); return; }
      const checkpoints = await newBuildBatchStore.loadCheckpoints(batchId);
      const contentVersionIds = checkpoints.flatMap((item) => item.contentVersionIds);
      const versions = await contentStore.listBatchLotContentVersions(contentVersionIds);
      const passportVersion = await new PostgresPropertyPassportStore(pool).getVersion(run.passportId, run.passportVersion);
      if (!passportVersion) { sendJson(res, 404, { error: "Зафиксированная версия паспорта партии не найдена." }); return; }
      const exported = buildNewBuildBatchCsvExportFromPersisted({
        passport: passportVersion.snapshot,
        passportVersion: run.passportVersion,
        checkpoints,
        contentVersions: versions,
      });
      if (exported.exportedCount === 0) {
        sendJson(res, 409, {
          error: "В партии пока нет сохранённых основных черновиков для экспорта.",
          exportedCount: 0,
          excludedCount: exported.excludedCount,
        });
        return;
      }
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": "attachment; filename=\"content-studio-batch-" + batchId + ".csv\"",
        "Cache-Control": "no-store",
        "X-Content-Studio-Exported-Count": String(exported.exportedCount),
        "X-Content-Studio-Excluded-Count": String(exported.excludedCount),
      });
      res.end(exported.csv);
      return;
    }

    const batchResultsMatch = requestUrl.pathname.match(/^\/api\/property-passport\/batch-draft\/([0-9a-f-]{36})\/results$/i);
    if (req.method === "GET" && batchResultsMatch) {
      if (!newBuildBatchStore || !contentStore) { sendJson(res, 503, { error: "Хранилище результатов массовой генерации недоступно." }); return; }
      const batchId = batchResultsMatch[1]!;
      const run = await newBuildBatchStore.getRun(batchId);
      if (!run) { sendJson(res, 404, { error: "Партия генерации не найдена." }); return; }
      const requestedOffset = Number(requestUrl.searchParams.get("offset") ?? 0);
      const requestedLimit = Number(requestUrl.searchParams.get("limit") ?? 20);
      if (!Number.isSafeInteger(requestedOffset) || requestedOffset < 0 ||
          !Number.isSafeInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 20) {
        sendJson(res, 400, { error: "Допустимы offset от 0 и limit от 1 до 20." }); return;
      }
      const checkpoints = await newBuildBatchStore.loadCheckpoints(batchId);
      const page = checkpoints.slice(requestedOffset, requestedOffset + requestedLimit);
      // Load all persisted primary drafts for the batch so each visible page can
      // be compared with the entire batch, not only the current browser session.
      const allContentVersionIds = checkpoints.flatMap((item) => item.contentVersionIds);
      const contentVersions = await contentStore.listBatchLotContentVersions(allContentVersionIds);
      const versionsById = new Map(contentVersions.map((item) => [item.id, item]));
      const primaryDrafts: NewBuildSeriesDraftText[] = checkpoints.flatMap((item) => {
        const primaryId = item.contentVersionIds[0];
        const primary = primaryId ? versionsById.get(primaryId) : undefined;
        return primary && primary.title.trim() && primary.description.trim()
          ? [{ lotId: item.lotId, title: primary.title, description: primary.description }]
          : [];
      });
      const seriesTextReview = reviewNewBuildBatchTextSimilarity(
        primaryDrafts,
        page.map((item) => item.lotId),
      );
      const results = page.map((item) => {
        const similarityWarnings = seriesTextReview.possibleDuplicatePairs.filter((pair) =>
          pair.firstLotId === item.lotId || pair.secondLotId === item.lotId,
        );
        return {
          lotId: item.lotId,
          status: item.status,
          ...(item.error ? { error: item.error } : {}),
          attemptCount: item.attemptCount,
          variants: item.contentVersionIds
            .map((id) => versionsById.get(id))
            .filter((version): version is NonNullable<typeof version> => Boolean(version)),
          ...(similarityWarnings.length ? { similarityWarnings } : {}),
        };
      });
      sendJson(res, 200, {
        batchId, passportId: run.passportId, passportVersion: run.passportVersion,
        constructionStage: run.constructionStage,
        offset: requestedOffset, limit: requestedLimit, totalCount: checkpoints.length,
        seriesTextReview, results,
      });
      return;
    }

    const batchStatusMatch = requestUrl.pathname.match(/^\/api\/property-passport\/batch-draft\/([0-9a-f-]{36})$/i);
    if (req.method === "GET" && batchStatusMatch) {
      if (!newBuildBatchStore) { sendJson(res, 503, { error: "Хранилище массовой генерации недоступно." }); return; }
      const batchId = batchStatusMatch[1]!;
      const run = await newBuildBatchStore.getRun(batchId);
      if (!run) { sendJson(res, 404, { error: "Партия генерации не найдена." }); return; }
      const checkpoints = await newBuildBatchStore.loadCheckpoints(batchId);
      const counts = { PENDING: 0, RUNNING: 0, GENERATED: 0, BLOCKED: 0, FAILED: 0 };
      for (const item of checkpoints) counts[item.status] += 1;
      sendJson(res, 200, {
        batchId, status: run.status, passportId: run.passportId, passportVersion: run.passportVersion,
        requestedCount: run.requestedCount, uniqueCount: run.uniqueCount, counts, checkpoints,
      });
      return;
    }

    if (req.method === "POST" && requestUrl.pathname === "/api/property-passport/batch-draft") {
      if (!newBuildBatchStore || !pool) { sendJson(res, 503, { error: "Хранилище массовой генерации недоступно." }); return; }
      const fixtureMode = process.env.CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE === "1" && process.env.NODE_ENV !== "production";
      if (!apiKey && !fixtureMode) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req, 100_000);
      if (!isObject(raw) ||
          typeof raw.passportId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.passportId) ||
          !Number.isSafeInteger(raw.expectedPassportVersion) || Number(raw.expectedPassportVersion) < 1 ||
          !Array.isArray(raw.selectedLotIds) || raw.selectedLotIds.length < 1 || raw.selectedLotIds.length > 500 ||
          raw.selectedLotIds.some((id) => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) ||
          !["PLANNED", "UNDER_CONSTRUCTION", "COMMISSIONED", "UNKNOWN"].includes(String(raw.constructionStage)) ||
          (raw.audience !== undefined && (typeof raw.audience !== "string" || raw.audience.length > 500))) {
        sendJson(res, 400, { error: "Передайте паспорт, его версию, 1–500 корректных ID квартир и стадию строительства." }); return;
      }
      try {
        const buyerBrief = parseBuyerBriefInput(raw);
        const brokerPersona = agentProfileStore ? await agentProfileStore.get() : undefined;
        const generationContext = {
          audience: typeof raw.audience === "string" ? raw.audience.trim() : "",
          buyerBrief: buyerBrief ?? null,
          brokerPersona: brokerPersona ?? null,
        };
        const generationContextHash = createHash("sha256").update(JSON.stringify(generationContext), "utf8").digest("hex");
        const passportStore = new PostgresPropertyPassportStore(pool);
        const latestPassport = await passportStore.getLatestVersion(raw.passportId);
        if (!latestPassport || latestPassport.version !== Number(raw.expectedPassportVersion)) {
          sendJson(res, 409, { error: "Паспорт изменился. Обновите рабочее пространство перед массовой генерацией.", status: "PASSPORT_VERSION_STALE" });
          return;
        }
        if (latestPassport.status !== "APPROVED") {
          sendJson(res, 409, { error: "Сначала утвердите текущую версию паспорта. Генерация из DRAFT запрещена.", status: "PASSPORT_NOT_APPROVED" });
          return;
        }
        const run = await newBuildBatchStore.createOrResumeRun({
          passportId: raw.passportId,
          passportVersion: Number(raw.expectedPassportVersion),
          constructionStage: raw.constructionStage as "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN",
          generationContextHash,
          generationContext,
          selectedLotIds: raw.selectedLotIds as string[],
        });
        startNewBuildBatchWorker(run.batchId);
        sendJson(res, 202, { batchId: run.batchId, status: "RUNNING", resumed: run.status !== "QUEUED", requestedCount: run.requestedCount, uniqueCount: run.uniqueCount });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось запустить массовую генерацию." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/draft") {
      const fixtureMode = process.env.CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE === "1" && process.env.NODE_ENV !== "production";
      if (!apiKey && !fixtureMode) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      if (!pool) { sendJson(res, 503, { error: "Хранилище паспорта недоступно." }); return; }
      const raw = await readBody(req, 100_000);
      if (!isObject(raw) ||
          typeof raw.passportId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.passportId) ||
          typeof raw.selectedLotId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.selectedLotId) ||
          !Number.isSafeInteger(raw.expectedPassportVersion) || Number(raw.expectedPassportVersion)<1 ||
          !["PLANNED", "UNDER_CONSTRUCTION", "COMMISSIONED", "UNKNOWN"].includes(String(raw.constructionStage)) ||
          (raw.audience !== undefined && (typeof raw.audience !== "string" || raw.audience.length > 500))) {
        sendJson(res, 400, { error: "Укажите passportId, selectedLotId и допустимую constructionStage; audience необязателен." }); return;
      }
      try {
        const buyerBrief = parseBuyerBriefInput(raw);
        const brokerPersona = agentProfileStore ? await agentProfileStore.get() : undefined;
        const store = new PostgresPropertyPassportStore(pool);
        const latestPassport = await store.getLatestVersion(raw.passportId);
        if (!latestPassport || latestPassport.version!==Number(raw.expectedPassportVersion)) { sendJson(res,409,{error:"Паспорт изменился. Обновите рабочее пространство перед генерацией.",status:"PASSPORT_VERSION_STALE"});return; }
        const model: CopywriterModel = fixtureMode ? {
          async generate(input) {
            const usedFactKeys = Object.keys(input.allowedFacts).slice(0, 3);
            return input.requiredAngles.map((angle) => ({
              angle,
              title: "Квартира в выбранном корпусе",
              description: "Объявление сформировано из подтверждённых фактов выбранной квартиры.",
              usedFactKeys,
            }));
          },
        } : new OpenAICopywriterModel(apiKey!, modelName);
        let performanceObservations:Awaited<ReturnType<PostgresListingConversionIntelligenceStore["loadRecent"]>> = [];
        let performanceContextUnavailable = false;
        try {
          performanceObservations = listingConversionIntelligenceStore
            ? [...await listingConversionIntelligenceStore.loadRecent(5000)]
            : [];
        } catch {
          performanceContextUnavailable = true;
        }
        const result = await generateNewBuildVariantsFromLatestPassport(store, model, {
          passportId: raw.passportId,
          selectedLotId: raw.selectedLotId,
          constructionStage: raw.constructionStage as "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN",
          ...(typeof raw.audience === "string" && raw.audience.trim() ? { audience: raw.audience.trim() } : {}),
          ...(buyerBrief ? { buyerBrief } : {}),
          ...(brokerPersona ? { brokerPersona } : {}),
        }, performanceObservations);
        if (!brokerPersona) {
          result.issues.push({ code: "agent_profile_missing", severity: "REVIEW", message: "Профиль ответственного агента не настроен. Черновик сохранён, но не готов к публикации." });
          for (const variant of result.variants) variant.content.complianceStatus = "REVIEW";
        }
        if (performanceContextUnavailable) result.issues.push({
          code: "copywriter_performance_context_unavailable",
          severity: "REVIEW",
          message: "Исторические наблюдения конверсии временно недоступны; генерация продолжена без них.",
        });
        if (result.status === "BLOCKED") {
          sendJson(res, 422, {
            error: "Паспорт не прошёл обязательные проверки для генерации объявления.",
            passportId: result.passportId,
            passportVersion: result.passportVersion,
            selectedLotId: result.selectedLotId,
            intakeStatus: result.intakeStatus,
            issues: result.issues,
          });
          return;
        }
        const saved = contentStore
          ? await contentStore.saveDraft(result.input!.property, result.variants.map(({ angle, content, newBuildAcceptance }) => ({
              ...content,
              generator: { ...content.generator, agentProfileConfigured: !!brokerPersona, ...(brokerPersona ? { brokerPersona } : {}), provider: fixtureMode ? "test" : "openai", model: fixtureMode ? "fixture" : modelName, angle,
                passportId: result.passportId, passportVersion: result.passportVersion,
                selectedLotId: result.selectedLotId,
                constructionStage: raw.constructionStage as "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN",
                displayedCharacteristics: [...(result.input?.displayedCharacteristics ?? [])],
                leadMagnetAttestations: [...(result.input?.leadMagnetAssets ?? [])],
                ...(typeof raw.audience === "string" && raw.audience.trim() ? { audience: raw.audience.trim() } : {}),
                ...(buyerBrief ? { buyerBrief } : {}),
                ...(newBuildAcceptance ? { newBuildAcceptance } : {}) },
            })))
          : false;
        sendJson(res, 200, {
          passportId: result.passportId,
          passportVersion: result.passportVersion,
          selectedLotId: result.selectedLotId,
          constructionStage: raw.constructionStage,
          intakeStatus: result.intakeStatus,
          issues: result.issues,
          displayedCharacteristics: result.input?.displayedCharacteristics ?? [],
          leadMagnetReady: (result.input?.leadMagnetAssets ?? []).length>0,
          model: modelName,
          generatedAt: new Date().toISOString(),
          saved,
          variants: result.variants.map(({ angle, content, critique, newBuildAcceptance }) => ({
            id: content.id,
            angle,
            title: content.title,
            description: content.description,
            complianceStatus: content.complianceStatus,
            publicationReady: !!brokerPersona && newBuildAcceptance?.status === "READY",
            strategyMap: content.generator?.strategyMap,
            critique,
            newBuildAcceptance,
            usedFacts: content.claims.map((claim) => ({
              claim: claim.claim,
              provenance: claim.provenance,
            })),
          })),
          automatedChecksPassed: result.variants.some((variant) => variant.content.complianceStatus === "PASSED"),
          managerDecision: "NOT_REVIEWED",
          agentProfileConfigured: !!brokerPersona,
          exportAvailable: true,
          publicationReady: !!brokerPersona && result.variants.some(variant => variant.newBuildAcceptance?.status === "READY"),
          note: brokerPersona
            ? "Черновики сохранены. Проверьте редакторские замечания и данные перед ручной публикацией."
            : "Черновики сохранены для редактирования и экспорта, но не готовы к публикации: сначала заполните профиль ответственного агента.",
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось создать объявление из паспорта." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/review-edit") {
      if (!contentStore) { sendJson(res, 503, { error: "Для сохранения новой версии настройте DATABASE_URL и примените миграции." }); return; }
      const raw = await readBody(req, 30_000);
      if (!isObject(raw) ||
          typeof raw.passportId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.passportId) ||
          typeof raw.selectedLotId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.selectedLotId) ||
          typeof raw.originalVersionId !== "string" || !/^[0-9a-f-]{36}$/i.test(raw.originalVersionId) ||
          !Number.isSafeInteger(raw.passportVersion) || Number(raw.passportVersion) < 1 ||
          !Number.isSafeInteger(raw.sourcePassportVersion) || Number(raw.sourcePassportVersion) < 1 ||
          !["FACT_FIRST", "LIFESTYLE", "INVESTMENT"].includes(String(raw.angle)) ||
          !["PLANNED", "UNDER_CONSTRUCTION", "COMMISSIONED", "UNKNOWN"].includes(String(raw.constructionStage)) ||
          typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 200 ||
          typeof raw.description !== "string" || !raw.description.trim() || raw.description.length > 20_000) {
        sendJson(res, 400, { error: "Передайте исходную версию, паспорт, квартиру, угол, заголовок и описание допустимой длины." }); return;
      }
      try {
        const history = await contentStore.listVersions(raw.selectedLotId);
        const original = history.find((item) => item.id === raw.originalVersionId);
        if (!original || original.propertyId !== raw.selectedLotId) {
          sendJson(res, 404, { error: "Исходная версия объявления не найдена для выбранной квартиры." }); return;
        }
        const metadata = (original.generator ?? {}) as unknown as Record<string, unknown>;
        if (metadata.passportId !== raw.passportId ||
            Number(metadata.passportVersion) !== Number(raw.sourcePassportVersion) ||
            metadata.selectedLotId !== raw.selectedLotId ||
            metadata.constructionStage !== raw.constructionStage ||
            metadata.angle !== raw.angle) {
          sendJson(res, 409, { error: "Исходная версия не связана с указанными паспортом, квартирой, версией паспорта, стадией строительства и редакционным углом.", status: "CONTENT_SOURCE_LINEAGE_MISMATCH" }); return;
        }
        const batchLotIdempotencyKey = typeof metadata.batchLotIdempotencyKey === "string"
          ? metadata.batchLotIdempotencyKey
          : undefined;
        const versionId = await contentStore.updateVersion(original.id, raw.title.trim(), raw.description.trim(), batchLotIdempotencyKey);
        if (!versionId) {
          sendJson(res, 404, { error: "Исходная версия объявления больше не найдена." }); return;
        }
        sendJson(res, 200, {
          saved: true,
          versionId,
          passportId: raw.passportId,
          passportVersion: Number(metadata.passportVersion),
          selectedLotId: raw.selectedLotId,
          angle: raw.angle,
          complianceStatus: "REVIEW",
          critique: null,
          newBuildAcceptance: null,
          note: "Новая версия сохранена. Автоматическая редакторская проверка не запускалась; решение об использовании текста остаётся за владельцем.",
        });
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось сохранить новую версию." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/export-docx") {
      const raw = await readBody(req, 150_000);
      if (!isObject(raw) ||
          typeof raw.title !== "string" || !raw.title.trim() || raw.title.length > 200 ||
          typeof raw.description !== "string" || !raw.description.trim() || raw.description.length > 20_000 ||
          !Array.isArray(raw.displayedCharacteristics) || raw.displayedCharacteristics.length > 100 ||
          raw.displayedCharacteristics.some((item) => typeof item !== "string" || item.length > 500)) {
        sendJson(res, 400, { error: "Передайте заголовок, описание и не более 100 характеристик допустимой длины." });
        return;
      }
      try {
        const document = buildListingDocx({
          title: raw.title.trim(),
          description: raw.description.trim(),
          displayedCharacteristics: raw.displayedCharacteristics as string[],
        });
        res.writeHead(200, {
          "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "content-disposition": 'attachment; filename="avito-listing.docx"',
          "content-length": String(document.length),
          "cache-control": "no-store",
        });
        res.end(document);
      } catch (error) {
        sendJson(res, 400, { error: error instanceof Error ? error.message : "Не удалось сформировать DOCX." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/synthetic-demo") {
      if (!isLoopbackHost) { sendJson(res, 403, { error: "Синтетическая демонстрация доступна только на локальном loopback-сервере." }); return; }
      // Fixed deterministic fixture only: no API key, database, external request or persistence.
      await readBody(req, 1_000);
      const result = await runSyntheticContentStudioDemo();
      sendJson(res, 200, result);
      return;
    }

    if (req.method === "POST" && req.url === "/api/synthetic-demo/review") {
      if (!isLoopbackHost) { sendJson(res, 403, { error: "Синтетическая демонстрация доступна только на локальном loopback-сервере." }); return; }
      const raw = await readBody(req, 10_000);
      if (!isObject(raw) ||
          (raw.scenarioId !== undefined && !["first-home", "family", "investor-incomplete"].includes(String(raw.scenarioId))) ||
          !["FACT_FIRST", "LIFESTYLE", "INVESTMENT"].includes(String(raw.angle)) ||
          typeof raw.title !== "string" || !raw.title.trim() ||
          typeof raw.description !== "string" || !raw.description.trim()) {
        sendJson(res, 400, { error: "Передайте сценарий, угол, заголовок и текст для повторной проверки." }); return;
      }
      try {
        const result = await reviewSyntheticContentStudioEdit({
          scenarioId: raw.scenarioId as "first-home" | "family" | "investor-incomplete" | undefined,
          angle: raw.angle as "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT",
          title: raw.title,
          description: raw.description,
        });
        sendJson(res, 200, result);
      } catch (error) {
        sendJson(res, 422, { error: error instanceof Error ? error.message : "Не удалось повторно проверить текст." });
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/property-passport/review-version") {
      if (!contentStore || !pool) {
        sendJson(res,503,{error:"Для повторной проверки настройте DATABASE_URL и примените миграции."});
        return;
      }
      const raw = await readBody(req, 10_000);
      if (!isObject(raw) ||
          typeof raw.passportId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.passportId) ||
          typeof raw.selectedLotId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw.selectedLotId) ||
          typeof raw.versionId !== "string" || !/^[0-9a-f-]{36}$/i.test(raw.versionId) ||
          !Number.isSafeInteger(raw.passportVersion) || Number(raw.passportVersion) < 1 ||
          !["FACT_FIRST","LIFESTYLE","INVESTMENT"].includes(String(raw.angle)) ||
          !["PLANNED","UNDER_CONSTRUCTION","COMMISSIONED","UNKNOWN"].includes(String(raw.constructionStage))) {
        sendJson(res,400,{error:"Передайте сохранённую версию объявления, паспорт, квартиру, стадию строительства и редакционный угол."});
        return;
      }
      try {
        const history = await contentStore.listVersions(raw.selectedLotId);
        const saved = history.find((item) => item.id === raw.versionId);
        if (!saved || saved.propertyId !== raw.selectedLotId) {
          sendJson(res,404,{error:"Сохранённая версия объявления не найдена для выбранной квартиры."});
          return;
        }
        const metadata = (saved.generator ?? {}) as unknown as Record<string,unknown>;
        if (metadata.passportId !== raw.passportId ||
            Number(metadata.passportVersion) !== Number(raw.passportVersion) ||
            metadata.selectedLotId !== raw.selectedLotId ||
            metadata.constructionStage !== raw.constructionStage ||
            metadata.angle !== raw.angle) {
          sendJson(res,409,{error:"Сохранённая версия не связана с указанными паспортом, квартирой, версией паспорта, стадией строительства и редакционным углом.",status:"CONTENT_SOURCE_LINEAGE_MISMATCH"});
          return;
        }
        const passportVersion = await new PostgresPropertyPassportStore(pool).getVersion(raw.passportId,Number(raw.passportVersion));
        if (!passportVersion) {
          sendJson(res,404,{error:"Зафиксированная версия паспорта для объявления не найдена."});
          return;
        }
        if (passportVersion.status !== "APPROVED") {
          sendJson(res,409,{error:"Повторная проверка не может дать допуск на основе неутверждённой или заменённой версии паспорта.",status:"PASSPORT_VERSION_NOT_APPROVED"});
          return;
        }
        const buyerBrief = isObject(metadata.buyerBrief) ? metadata.buyerBrief as BuyerBriefInput : undefined;
        const brokerPersona = isObject(metadata.brokerPersona) ? metadata.brokerPersona as unknown as CopywriterInput["brokerPersona"] : undefined;
        const prepared = preparePassportNewBuildCopywriterInput({
          version:passportVersion,
          selectedLotId:raw.selectedLotId,
          constructionStage:raw.constructionStage as "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN",
          ...(buyerBrief ? {buyerBrief} : {}),
          ...(brokerPersona ? {brokerPersona} : {}),
        });
        if (prepared.status === "BLOCKED" || !prepared.input) {
          sendJson(res,409,{error:"Для повторной проверки не удалось восстановить подтверждённый контекст объявления.",status:"CONTENT_REVIEW_CONTEXT_BLOCKED",issues:prepared.issues});
          return;
        }
        const reviewed = reviewEditedNewBuildContent(saved,prepared.input,raw.angle as "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT");
        const persisted = await contentStore.recordAutomatedReview({
          versionId:saved.id,
          complianceStatus:reviewed.complianceStatus as "PASSED" | "REVIEW" | "BLOCKED",
          automatedReview:{
            verdict:reviewed.critique.verdict,
            issues:reviewed.critique.issues,
            reviewedAt:reviewed.reviewedAt,
          },
          newBuildAcceptance:reviewed.newBuildAcceptance,
        });
        if (!persisted) {
          sendJson(res,404,{error:"Версия объявления исчезла до сохранения результата проверки."});
          return;
        }
        sendJson(res,200,{
          reviewed:true,
          versionId:saved.id,
          complianceStatus:reviewed.complianceStatus,
          critique:{
            verdict:reviewed.critique.verdict,
            issues:reviewed.critique.issues,
            angleConformance:reviewed.critique.angleConformance,
          },
          newBuildAcceptance:reviewed.newBuildAcceptance,
          reviewedAt:reviewed.reviewedAt,
          xmlEligible:reviewed.complianceStatus === "PASSED" && reviewed.newBuildAcceptance?.status === "READY",
          note:"Проверена именно сохранённая версия. Результат привязан к её ID; текст не генерировался и не изменялся.",
        });
      } catch (error) {
        sendJson(res,422,{error:error instanceof Error?error.message:"Не удалось повторно проверить сохранённую версию."});
      }
      return;
    }

    if (req.method === "POST" && req.url === "/api/draft") {
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req, 2_000_000);
      if (!isObject(raw)) { sendJson(res, 400, { error: "Некорректная карточка объекта" }); return; }
      let generationRaw: Record<string, unknown> = raw;
      if (raw.marketType === "NEW_BUILD" && raw.listingScope === "COMPLEX_CARD") {
        generationRaw = {
          ...raw,
          complexFacts: [raw.complexFacts, raw.features, raw.transport]
            .filter((value) => typeof value === "string" && value.trim()).join("\n"),
        };
      }
      if (raw.marketType === "NEW_BUILD" && raw.listingScope === "MULTI_LOT_SERIES") {
        let series: unknown;
        try { series = JSON.parse(String(raw.seriesLotsJson ?? "")); } catch { sendJson(res, 400, { error: "Проверьте JSON со списком лотов." }); return; }
        if (!Array.isArray(series)) { sendJson(res, 400, { error: "Список лотов должен быть JSON-массивом." }); return; }
        const selectedLotId = String(raw.newBuildSelectedLotId ?? "").trim();
        const selectedLot = series.find((lot: any) => lot && typeof lot.id === "string" && lot.id === selectedLotId);
        if (!selectedLot) { sendJson(res, 400, { error: "Выберите существующий ID лота из списка серии." }); return; }
        const verifiedFacts = Array.isArray(selectedLot.facts)
          ? selectedLot.facts.filter((fact: any) => fact && fact.verified === true && typeof fact.key === "string")
          : [];
        const factValue = (key: string): string | number | undefined => {
          const fact = verifiedFacts.find((item: any) => item.key === key);
          return typeof fact?.value === "string" || typeof fact?.value === "number" ? fact.value : undefined;
        };
        const knownKeys = new Set(["rooms", "areaM2", "floor", "floorsTotal", "priceRubles", "kitchenAreaM2"]);
        const additionalFacts = verifiedFacts.filter((fact: any) => !knownKeys.has(fact.key))
          .map((fact: any) => fact.key + ": " + String(fact.value));
        generationRaw = {
          ...raw,
          newBuildLotId: selectedLotId,
          rooms: factValue("rooms"),
          area: factValue("areaM2"),
          floor: factValue("floor"),
          floorsTotal: factValue("floorsTotal"),
          price: factValue("priceRubles"),
          kitchenArea: factValue("kitchenAreaM2"),
          features: additionalFacts.join("\n"),
        };
      }
      if (raw.marketType === "NEW_BUILD" && raw.listingScope === "COMPLEX_CARD" && !String(generationRaw.features ?? "").trim() && typeof raw.complexFacts === "string") generationRaw = { ...generationRaw, features: raw.complexFacts };
      const input = makeInput(generationRaw);
      const newBuildReview = isObject(raw) && raw.marketType === "NEW_BUILD"
        ? buildNewBuildStudioReview({
            city: input.city, complexName: input.property.complex ?? "",
            listingScope: String(raw.listingScope ?? ""), constructionStage: String(raw.constructionStage ?? ""),
            lotId: typeof raw.newBuildLotId === "string" ? raw.newBuildLotId : "lot-1",
            complexFacts: typeof generationRaw.complexFacts === "string" ? generationRaw.complexFacts : "",
            seriesLotsJson: typeof raw.seriesLotsJson === "string" ? raw.seriesLotsJson : "",
            media: raw.newBuildMedia, assessments: raw.newBuildAssessments,
          }, input.facts.map(fact => ({ key: fact.key, value: fact.value, verified: !!fact.provenance.verifiedAt })))
        : undefined;
      if (newBuildReview?.gallery.status === "BLOCKED") {
        sendJson(res, 422, { error: "Проверьте обязательные данные новостройки перед генерацией.", newBuildReview: { status: newBuildReview.gallery.status, issues: newBuildReview.gallery.reviewIssues } });
        return;
      }
      const marketReports = competitorStore
        ? analyzeMarketContentPatterns((await competitorStore.listLatest(200)).map((item: any) => ({
            ...item, observedAt: item.observedAt ?? item.lastObservedAt ?? null,
          })) as unknown as import("../src/application/competitive-intelligence/market-content-patterns.js").MarketContentRow[])
        : [];
      const competitorGuidance = buildCompetitorEditorialGuidance(marketReports, {
        city: input.city, ...(input.district ? { district: input.district } : {}),
        propertyType: "apartment", rooms: input.property.rooms ?? -1,
        ...(input.property.areaM2 !== undefined ? { areaSqm: input.property.areaM2 } : {}),
        ...(input.property.priceKopecks !== undefined ? { priceRub: input.property.priceKopecks / 100 } : {}),
        ...(input.searchIntent ? { searchQuery: input.searchIntent } : {}),
      });
      const model = new OpenAICopywriterModel(apiKey, modelName);
      const generationInput = newBuildReview
        ? (() => {
            const complexFacts = newBuildReview.profile.complexFacts.filter(fact => fact.verified).map(fact => ({
              key: fact.key, value: fact.value, provenance: input.facts[0]!.provenance,
            }));
            const property = { ...input.property };
            const facts = newBuildReview.profile.listingScope === "COMPLEX_CARD"
              ? complexFacts
              : [...input.facts, ...complexFacts];
            if (newBuildReview.profile.listingScope === "COMPLEX_CARD") {
              delete property.rooms; delete property.areaM2; delete property.kitchenAreaM2;
              delete property.floor; delete property.floorsTotal; delete property.priceKopecks;
            }
            return { ...input, property, facts };
          })()
        : input;
      const brokerPersona = agentProfileStore ? await agentProfileStore.get() : undefined;
      const variants = await createReviewedVariants(model, {
        ...generationInput,
        ...(brokerPersona ? { brokerPersona } : {}),
        ...(competitorGuidance.items.length ? { editorialGuidance: competitorGuidance.items } : {}),
      });
      if (!brokerPersona) for (const variant of variants) variant.content.complianceStatus = "REVIEW";
      const newBuildClaimMediaReviews = newBuildReview
        ? variants.map(({ angle, content }) => ({
            angle,
            checks: checkNewBuildClaimMedia(
              newBuildReview.profile,
              newBuildReview.assessments,
              content.claims.map((claim) => claim.claim),
              typeof generationRaw.newBuildLotId === "string" ? generationRaw.newBuildLotId : "lot-1",
            ),
          }))
        : undefined;
      const newBuildSeriesReviews = newBuildReview?.profile.listingScope === "MULTI_LOT_SERIES"
        ? variants.map(({ angle, content }) => ({
            angle,
            review: reviewNewBuildSeriesDifferentiation(
              newBuildReview.profile,
              typeof generationRaw.newBuildLotId === "string" ? generationRaw.newBuildLotId : "lot-1",
              content.claims.map((claim) => claim.claim),
            ),
          }))
        : undefined;
      let newBuildSeriesTextReview;
      if (newBuildReview?.profile.listingScope === "MULTI_LOT_SERIES") {
        let priorDrafts: NewBuildSeriesDraftText[] = [];
        if (typeof raw.seriesTextDraftsJson === "string" && raw.seriesTextDraftsJson.trim()) {
          let parsedDrafts: unknown;
          try { parsedDrafts = JSON.parse(raw.seriesTextDraftsJson); }
          catch { sendJson(res, 400, { error: "Проверьте JSON ранее созданных объявлений серии." }); return; }
          if (!Array.isArray(parsedDrafts) || parsedDrafts.length > 50) {
            sendJson(res, 400, { error: "Список объявлений серии должен быть массивом не более чем из 50 текстов." }); return;
          }
          const knownLotIds = new Set(newBuildReview.profile.lots.map((lot) => lot.id));
          for (const draft of parsedDrafts) {
            if (!draft || typeof draft !== "object" || Array.isArray(draft)) {
              sendJson(res, 400, { error: "Каждый текст серии должен содержать существующий lotId, title и description." }); return;
            }
            const item = draft as Record<string, unknown>;
            if (typeof item.lotId !== "string" || !knownLotIds.has(item.lotId) ||
                typeof item.title !== "string" || typeof item.description !== "string") {
              sendJson(res, 400, { error: "Каждый текст серии должен содержать существующий lotId, title и description." }); return;
            }
            priorDrafts.push({
              lotId: item.lotId,
              title: item.title.slice(0, 300),
              description: item.description.slice(0, 12000),
            });
          }
        }
        const selectedLotId = typeof generationRaw.newBuildLotId === "string" ? generationRaw.newBuildLotId : "lot-1";
        const allDrafts = [
          ...priorDrafts,
          ...variants.map(({ angle, content }) => ({
            lotId: selectedLotId, title: content.title, description: content.description, angle,
          })),
        ];
        newBuildSeriesTextReview = reviewNewBuildSeriesTextSimilarity(allDrafts);
      }
      const buyerBriefAnalysis = input.buyerBrief && variants[0]
        ? analyzeDescriptionIntelligence({ content: variants[0].content, facts: generationInput.facts, buyerBrief: input.buyerBrief }).buyerBrief
        : undefined;
      const saved = contentStore ? await contentStore.saveDraft(generationInput.property, variants.map(({ angle, content }) => ({ ...content, generator: { ...content.generator, provider: "openai", model: modelName, angle } }))) : false;
      sendJson(res, 200, {
        model: modelName,
        generatedAt: new Date().toISOString(), propertyId: input.property.id, saved,
        competitorGuidance,
        ...(newBuildReview ? { newBuildReview: { status: newBuildReview.gallery.status, listingScope: newBuildReview.profile.listingScope, constructionStage: newBuildReview.profile.constructionStage, gallery: newBuildReview.gallery, mediaTextReview: newBuildReview.mediaTextReview } } : {}),
        ...(newBuildClaimMediaReviews ? { newBuildClaimMediaReviews } : {}),
        ...(newBuildSeriesReviews ? { newBuildSeriesReviews } : {}),
        ...(newBuildSeriesTextReview ? { newBuildSeriesTextReview } : {}),
        ...(buyerBriefAnalysis ? { buyerBriefAnalysis } : {}),
        variants: variants.map(({ angle, content, critique }) => ({
          id: content.id, angle, title: content.title, description: content.description,
          complianceStatus: content.complianceStatus, critique,
          strategyMap: content.generator?.strategyMap,
          buyerBriefAnalysis: input.buyerBrief
            ? analyzeDescriptionIntelligence({ content, facts: generationInput.facts, buyerBrief: input.buyerBrief }).buyerBrief
            : undefined,
          usedFacts: content.claims.map(claim => claim.claim),
        })),
        copyChecksPassed: variants.some(v => v.content.complianceStatus === "PASSED"),
        managerDecision: "NOT_REVIEWED",
        agentProfileConfigured: !!brokerPersona,
        exportAvailable: true,
        publicationReady: !!brokerPersona && variants.every(variant => variant.content.complianceStatus === "PASSED"),
        note: brokerPersona
          ? "Экспорт текста доступен после проверки фактов и редакторских замечаний. Размещение на Avito выполняется вручную."
          : "Текст можно редактировать и экспортировать, но он не готов к публикации: сначала заполните профиль ответственного агента.",
      });
      return;
    }

    if (req.method === "POST" && req.url === "/api/photo-assess") {
      if (!apiKey) { sendJson(res, 503, { error: "На сервере не задан OPENAI_API_KEY" }); return; }
      const raw = await readBody(req, 24_000_000);
      if (!isObject(raw) || !Array.isArray(raw.photos) || raw.photos.length < 1 || raw.photos.length > 8) {
        sendJson(res, 400, { error: "Передайте от 1 до 8 фотографий" }); return;
      }
      const analyzer = new OpenAIVisionMediaAnalyzer({
        responses: { create: async (input: Record<string, unknown>) => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 45_000);
          try {
            const response = await fetch("https://api.openai.com/v1/responses", {
              method: "POST", signal: controller.signal,
              headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
              body: JSON.stringify(input),
            });
            if (!response.ok) throw new Error("OpenAI vision HTTP " + response.status);
            return await response.json() as { output_text?: string };
          } finally { clearTimeout(timer); }
        } },
      }, modelName);
      const assessments = [];
      const currentPhotoHashes: Array<{ id: string; sha256: string }> = [];
      const knownPhotoHashes: Array<{ id: string; sha256: string }> = [];
      if (Array.isArray(raw.knownMedia)) {
        for (const known of raw.knownMedia.slice(0, 100)) {
          if (isObject(known) && typeof known.id === "string" && typeof known.sha256 === "string" && /^[a-f0-9]{64}$/i.test(known.sha256)) {
            knownPhotoHashes.push({ id: known.id, sha256: known.sha256.toLowerCase() });
          }
        }
      }
      for (let i = 0; i < raw.photos.length; i++) {
        const item = raw.photos[i];
        if (!isObject(item) || typeof item.name !== "string" || typeof item.dataUrl !== "string") {
          throw new Error("Некорректный формат фотографии №" + (i + 1));
        }
        const match = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(item.dataUrl);
        if (!match) throw new Error("Поддерживаются только JPEG, PNG, WEBP и GIF");
        const bytes = Buffer.from(match[2] ?? "", "base64");
        if (bytes.length === 0 || bytes.length > 4 * 1024 * 1024) throw new Error("Каждая фотография должна быть не более 4 МБ");
        const mediaId = typeof item.mediaId === "string" && /^upload-[0-9]{1,4}$/.test(item.mediaId) ? item.mediaId : "upload-" + (i + 1);
        const sha256 = exactPhotoHash(bytes);
        currentPhotoHashes.push({ id: mediaId, sha256 });
        const assessment = await analyzer.analyze({ mediaId, sourceUrl: item.dataUrl });
        assessments.push({ mediaId, name: item.name.slice(0, 160), preview: item.dataUrl, sha256, assessment });
      }
      const duplicateGroups = findExactDuplicates([...knownPhotoHashes, ...currentPhotoHashes]);
      const duplicateOf = new Map<string, string>();
      for (const group of duplicateGroups) {
        const canonicalId = group[0];
        for (const duplicateId of group.slice(1)) duplicateOf.set(duplicateId, canonicalId!);
      }
      sendJson(res, 200, {
        model: modelName,
        assessments: assessments.map((item) => ({
          ...item,
          ...(duplicateOf.has(item.mediaId) ? { duplicateOf: duplicateOf.get(item.mediaId) } : {}),
        })),
      });
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : "Неизвестная ошибка" });
  }
});
let shutdownStarted = false;
const shutdown = (): void => {
  if (shutdownStarted) return;
  shutdownStarted = true;
  server.close(() => {
    void (async () => {
      await avitoMcpRuntimeReady;
      await avitoMcpRuntime?.close();
      await pool?.end();
    })();
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
server.listen(port, host, () => {
  process.stdout.write("Content Studio: http://" + host + ":" + port + "\n");
  const batchGenerationAvailable = !!apiKey ||
    (process.env.CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE === "1" && process.env.NODE_ENV !== "production");
  if (newBuildBatchStore && batchGenerationAvailable) {
    const recover = () => {
      void newBuildBatchStore.listRecoverableRuns(200)
        .then((runs) => runs.forEach((run) => startNewBuildBatchWorker(run.batchId)))
        .catch((error) => console.error("New-build batch recovery scan failed:", error));
    };
    recover();
    const recoveryTimer = setInterval(recover, 60_000);
    recoveryTimer.unref();
  } else if (newBuildBatchStore) {
    process.stdout.write("New-build batch recovery paused until OPENAI_API_KEY is configured.\n");
  }
  if (authConfigured) process.stdout.write("Content Studio access authentication: enabled\n");
  if (!apiKey) process.stdout.write("Set OPENAI_API_KEY to enable generation.\n");
});
