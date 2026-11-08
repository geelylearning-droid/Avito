import pg, { type PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { PostgresContentVersionStore } from "../src/infrastructure/db/postgres-content-version-store.js";
import { PostgresDailyAgentDataProvider } from "../src/infrastructure/db/postgres-daily-agent-data-provider.js";
import { PostgresAgentEvidenceProvider } from "../src/infrastructure/db/postgres-agent-evidence-provider.js";
import { EvidenceHydratedDailyAgentDataProvider } from "../src/application/agent/evidence-hydrated-daily-provider.js";
import { PostgresWorkStateStore } from "../src/infrastructure/db/postgres-work-state-store.js";
import { ListingMediaAnalysisService } from "../src/infrastructure/db/listing-media-analysis-service.js";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { runScheduledDailyAgent } from "../src/application/agent/scheduled-daily-agent.js";
import { classifyDailyAgentRunOutcome } from "../src/application/agent/daily-run-outcome.js";
import { PostgresLearningStore } from "../src/infrastructure/db/postgres-learning-store.js";
import { StoreExperimentLearningProvider } from "../src/application/agent/experiment-learning-provider.js";
import { buildDailyPromotionPortfolio, selectMaturedPromotionEconomicWindows } from "../src/application/promotion/daily-promotion-portfolio.js";
import { buildAgencyPromotionBudgetEnvelope } from "../src/application/promotion/agency-budget-envelope.js";
import { collectRunningPromotionDoseEvidence, planPromotionDoseExperiments, activatePromotionDoseExperimentAfterExecution } from "../src/application/experiments/promotion-dose-orchestrator.js";
import { promotionDoseScopeKey } from "../src/application/experiments/promotion-dose-planner.js";
import { buildPromotionDoseActivationPlan } from "../src/application/experiments/promotion-dose-activation-plan.js";
import { PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS, PROMOTION_DOSE_RETRY_GRACE_DAYS } from "../src/application/experiments/promotion-dose-response.js";
import { PostgresExecutionStore } from "../src/infrastructure/db/postgres-execution-store.js";
import { compareShadowMeasurements, pointFromShadowReport, type ShadowMeasurementPoint } from "../src/application/agent/shadow-measurement-history.js";
import { buildDecisionQualityScorecard } from "../src/application/agent/decision-quality-scorecard.js";
import { buildManagementIntelligenceReport } from "../src/application/agent/management-intelligence-report.js";
import { buildDataReconciliationReport } from "../src/application/analytics/data-reconciliation.js";
import { buildEconomicSnapshot } from "../src/application/analytics/economic-snapshot.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../src/domain/financial-policy.js";
import { buildAgencyFinancialCenter } from "../src/application/analytics/agency-financial-center.js";
import { buildDailyListingTrend } from "../src/application/analytics/daily-listing-trend.js";
import { PostgresDailyListingTrendStore } from "../src/infrastructure/db/postgres-daily-listing-trend-store.js";
import { buildPromotionBudgetForecast } from "../src/application/analytics/promotion-budget-forecast.js";
import { reconcileDealFinancialOutcomes, type FinancialReconciliationReport } from "../src/application/analytics/financial-reconciliation.js";
import { loadPromotionSpendReconciliation } from "../src/infrastructure/db/postgres-promotion-spend-reconciliation-store.js";
import { PostgresListingConversionIntelligenceStore } from "../src/infrastructure/db/postgres-listing-conversion-intelligence-store.js";
import { buildConversionHypotheses, compareConversionFeatures, compareConversionInteractions } from "../src/application/content/listing-conversion-intelligence.js";

const { Pool } = pg;
// Stable lock key: it must not change at midnight, otherwise a run that crosses
// the day boundary could overlap with the next scheduled run.
const DAILY_AGENT_LOCK_KEY = [761829342, 1] as const;

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value) throw new Error(name+" is required");
  return value;
}

function createResponsesClient(apiKey:string, timeoutMs=20000) {
  return { responses:{ create:async(input:Record<string,unknown>)=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),timeoutMs);
    try {
      const response=await fetch("https://api.openai.com/v1/responses",{
        method:"POST",signal:controller.signal,
        headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},
        body:JSON.stringify(input),
      });
      if(!response.ok) throw new Error("OpenAI vision HTTP "+response.status);
      return await response.json() as {output_text?:string};
    } finally { clearTimeout(timer); }
  }}};
}

async function main() {
  const connectionString=required("DATABASE_URL");
  const apiKey=required("OPENAI_API_KEY");
  const visionModel=process.env.OPENAI_VISION_MODEL?.trim() || "gpt-4.1-mini";
  const copyModel=process.env.OPENAI_COPY_MODEL?.trim() || visionModel;
  const pool=new Pool({connectionString,max:4,connectionTimeoutMillis:10000,idleTimeoutMillis:10000});
  let lockClient: PoolClient | undefined;
  let lockAcquired=false;
  try {
    await pool.query("SELECT 1");
    // Session-level lock on a dedicated connection prevents overlapping runs across processes/hosts.
    lockClient=await pool.connect();
    const lockResult=await lockClient.query<{locked:boolean}>(
      "SELECT pg_try_advisory_lock($1, $2) AS locked",
      [...DAILY_AGENT_LOCK_KEY],
    );
    lockAcquired=Boolean(lockResult.rows[0]?.locked);
    if(!lockAcquired) {
      console.log(JSON.stringify({
        status:"SKIPPED",
        reason:"another daily agent run is already active",
      },null,2));
      return;
    }

    const runId=randomUUID();
    const startedAt=new Date().toISOString();
    await pool.query(
      "INSERT INTO agent_run_history(id,started_at,status) VALUES ($1,$2,'RUNNING')",
      [runId,startedAt],
    );
    try {
      const experimentProgressResult=await pool.query<{
        listing_id:string;
        experiment_id:string;
        status:"PLANNED"|"RUNNING"|"COMPLETED"|"CANCELLED";
        verdict:"IMPROVED"|"WORSENED"|"NO_CLEAR_CHANGE"|"INSUFFICIENT_DATA"|null;
        evaluated_at:Date|string|null;
      }>(`
        SELECT DISTINCT ON (e.listing_id)
          e.listing_id,
          e.id AS experiment_id,
          e.status,
          o.verdict,
          o.evaluated_at
        FROM experiments e
        LEFT JOIN LATERAL (
          SELECT verdict,evaluated_at
          FROM outcomes
          WHERE decision_id=e.decision_id
          ORDER BY evaluated_at DESC
          LIMIT 1
        ) o ON true
        ORDER BY e.listing_id, e.experiment_from DESC NULLS LAST, e.id DESC
      `);
      const experiments=experimentProgressResult.rows.map((row) => ({
        listingId:row.listing_id,
        experimentId:row.experiment_id,
        status:row.status,
        ...(row.evaluated_at ? { evaluatedAt:new Date(row.evaluated_at).toISOString() } : {}),
        ...(row.verdict
          ? { verdict:row.verdict }
          : row.status === "COMPLETED"
            ? { verdict:"INSUFFICIENT_DATA" as const }
            : {}),
      }));
      const contentStore=new PostgresContentVersionStore(pool);
      const baseProvider=new PostgresDailyAgentDataProvider(pool,contentStore);
      const evidence=new PostgresAgentEvidenceProvider(pool);
      const provider=new EvidenceHydratedDailyAgentDataProvider(baseProvider,evidence);
      const workStateStore=new PostgresWorkStateStore(pool);
      const learningStore=new PostgresLearningStore(pool);
      const executionStore=new PostgresExecutionStore(pool);
      const learningProvider=new StoreExperimentLearningProvider(learningStore);
      const promotionEnabled=process.env.AGENT_PROMOTION_OPTIMIZATION === "true";
      const mediaAnalyzer=new ListingMediaAnalysisService(pool,new OpenAIVisionMediaAnalyzer(createResponsesClient(apiKey),visionModel));
      let promotionPortfolio: ReturnType<typeof buildDailyPromotionPortfolio> | undefined;
  let doseExperimentsCreated: Array<{id:string;scopeKey?:string;listingCount:number;status:string;activationPlanId?:string;requiresApproval?:boolean;executionBlocked?:boolean}> = [];
  let doseEvidence: Array<{experimentId:string;observations:number;status:string}> = [];
      if (promotionEnabled) {
        const incrementalSpendKopecks=Number(process.env.AGENT_PROMOTION_INCREMENT_KOPECKS ?? 0);
        const dailyBudgetCapKopecks=Number(process.env.AGENT_PROMOTION_DAILY_BUDGET_KOPECKS ?? 0);
        const monthlyBudgetCapKopecks=Number(process.env.AGENT_PROMOTION_MONTHLY_BUDGET_KOPECKS ?? Number.NaN);
        const minimumProtectedSpendKopecks=Number(process.env.AGENT_PROMOTION_MIN_PROTECTED_KOPECKS ?? 0);
        if (!Number.isSafeInteger(incrementalSpendKopecks) || incrementalSpendKopecks <= 0) {
          throw new Error("AGENT_PROMOTION_INCREMENT_KOPECKS must be a positive safe integer when promotion optimization is enabled");
        }
        if (!Number.isSafeInteger(dailyBudgetCapKopecks) || dailyBudgetCapKopecks < 0) {
          throw new Error("AGENT_PROMOTION_DAILY_BUDGET_KOPECKS must be a non-negative safe integer when promotion optimization is enabled");
        }
        if (!Number.isSafeInteger(monthlyBudgetCapKopecks) || monthlyBudgetCapKopecks < 0) {
          throw new Error("AGENT_PROMOTION_MONTHLY_BUDGET_KOPECKS must be a non-negative safe integer when promotion optimization is enabled");
        }
        if (!Number.isSafeInteger(minimumProtectedSpendKopecks) || minimumProtectedSpendKopecks < 0) {
          throw new Error("AGENT_PROMOTION_MIN_PROTECTED_KOPECKS must be a non-negative safe integer when promotion optimization is enabled");
        }
        const budgetPeriod=buildAgencyPromotionBudgetEnvelope({
          now:startedAt,dailyCapKopecks:dailyBudgetCapKopecks,monthlyCapKopecks:monthlyBudgetCapKopecks,
          dailyExposureKopecks:0,monthlyExposureKopecks:0,
        });
        const [dailyBudgetExposureKopecks,monthlyBudgetExposureKopecks]=await Promise.all([
          executionStore.promotionBudgetExposureKopecks(budgetPeriod.dayStart,budgetPeriod.dayEnd,startedAt),
          executionStore.promotionBudgetExposureKopecks(budgetPeriod.monthStart,budgetPeriod.monthEnd,startedAt),
        ]);
        const agencyBudgetEnvelope=buildAgencyPromotionBudgetEnvelope({
          now:startedAt,dailyCapKopecks:dailyBudgetCapKopecks,monthlyCapKopecks:monthlyBudgetCapKopecks,
          dailyExposureKopecks:dailyBudgetExposureKopecks,monthlyExposureKopecks:monthlyBudgetExposureKopecks,
        });
        const doseCandidates=await learningStore.listPromotionDoseExperiments(undefined,["RUNNING","INSUFFICIENT_DATA","VALIDATED"]);
        const activeDoseExperiments=doseCandidates.filter((experiment)=>experiment.status==="RUNNING" || Date.parse(startedAt)<=Date.parse(experiment.measurementWindow.endsAt)+(PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS+PROMOTION_DOSE_RETRY_GRACE_DAYS)*86400000);
        const defaultLookbackFrom=new Date(new Date(startedAt).getTime()-Number(process.env.AGENT_LOOKBACK_DAYS || 14)*86400000).toISOString();
        const earliestDoseStart=activeDoseExperiments.map((experiment)=>experiment.measurementWindow.startsAt).sort()[0];
        const promotionDataFrom=earliestDoseStart && earliestDoseStart<defaultLookbackFrom ? earliestDoseStart : defaultLookbackFrom;
        const promotionDataset=await baseProvider.loadDataset({from:promotionDataFrom,to:startedAt,capturedAt:startedAt});
        const plannedDoseExperiments=await learningStore.listPromotionDoseExperiments(undefined,["PLANNED"]);
        for(const experiment of plannedDoseExperiments){
          const activationPlans=await pool.query<{id:string}>(
            `SELECT id FROM action_plans WHERE action_type='AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT' AND payload->>'experimentId'=$1 ORDER BY created_at DESC LIMIT 1`,
            [experiment.id],
          );
          const planId=activationPlans.rows[0]?.id;
          if(!planId) continue;
          const execution=await executionStore.findExecutionRecord(planId);
          if(!execution) continue;
          await activatePromotionDoseExperimentAfterExecution({
            store:learningStore,
            experimentId:experiment.id,
            execution,
            now:startedAt,
          });
        }
        const doseExperimentDays=Number(process.env.AGENT_PROMOTION_DOSE_DAYS || 7);
        const doseMinimumListingsPerArm=Number(process.env.AGENT_PROMOTION_DOSE_MIN_LISTINGS_PER_ARM || 10);
        doseEvidence=await collectRunningPromotionDoseEvidence({
          store:learningStore,
          dataset:promotionDataset,
          now:startedAt,
        });
        const doseExperiments=await planPromotionDoseExperiments({
          store:learningStore,
          dataset:promotionDataset,
          now:startedAt,
          policy:{
            incrementalSpendKopecks,
            minimumListingsPerArm:doseMinimumListingsPerArm,
            measurementDays:doseExperimentDays,
          },
        });
        for (const experiment of doseExperiments) {
          const activationPlan=buildPromotionDoseActivationPlan({
            experiment,
            createdAt:startedAt,
            expiresAt:new Date(Date.parse(startedAt)+24*60*60*1000).toISOString(),
            requiresApproval:true,
          });
          await executionStore.saveActionPlan(activationPlan);
          doseExperimentsCreated.push({
            id:experiment.id,
            scopeKey:experiment.scopeKey,
            listingCount:experiment.assignments.length,
            status:experiment.status,
            activationPlanId:activationPlan.id,
            requiresApproval:activationPlan.requiresApproval,
            executionBlocked:true,
          });
        }
        // Evidence collection can close a running experiment during this same cycle.
        // Reload only after collection/evaluation so newly validated causal curves
        // are immediately eligible for today's budget decision.
        const causalDoseResponseCurves=await learningStore.listValidatedPromotionDoseCurves(startedAt);
        promotionPortfolio=buildDailyPromotionPortfolio({
          windows:selectMaturedPromotionEconomicWindows(promotionDataset.windows,startedAt),
          currentSpendWindows:promotionDataset.windows,
          leads:promotionDataset.leads,
          dealFinancialOutcomes:promotionDataset.dealFinancialOutcomes,
          activeListingIdsByProperty:promotionDataset.activeListingIdsByProperty,
          crmFinancialsCompleteThrough:promotionDataset.crmFinancialsCompleteThrough,
          crmLeadsCompleteThrough:promotionDataset.crmLeadsCompleteThrough,
          listingIds:promotionDataset.items.map((item) => item.listing.id),
          policy:{incrementalSpendPerListingKopecks:incrementalSpendKopecks,availableAdditionalBudgetKopecks:agencyBudgetEnvelope.availableAdditionalBudgetKopecks,minimumProtectedSpendKopecks},
          causalDoseResponseCurves,
          patternKeyByListing:(listingId) => {
            const item=promotionDataset.items.find((candidate) => candidate.listing.id === listingId);
            if (!item) return undefined;
            const property=promotionDataset.properties.find((candidate) => candidate.id === item.listing.propertyId);
            return property ? promotionDoseScopeKey(property) : undefined;
          },
          now:startedAt,
        });
        if (promotionPortfolio.plan) {
          promotionPortfolio.plan.preconditions={
            ...promotionPortfolio.plan.preconditions,
            agencyManagedBudgetEnvelope:{
              currency:"RUB",unit:"kopecks",
              dailyCapKopecks:agencyBudgetEnvelope.dailyCapKopecks,
              dailyExposureKopecks:agencyBudgetEnvelope.dailyExposureKopecks,
              dailyRemainingKopecks:agencyBudgetEnvelope.dailyRemainingKopecks,
              monthlyCapKopecks:agencyBudgetEnvelope.monthlyCapKopecks,
              monthlyExposureKopecks:agencyBudgetEnvelope.monthlyExposureKopecks,
              monthlyRemainingKopecks:agencyBudgetEnvelope.monthlyRemainingKopecks,
              availableAdditionalBudgetKopecks:agencyBudgetEnvelope.availableAdditionalBudgetKopecks,
              source:"financial_ledger_plus_live_unexecuted_promotion_plans",
              excludes:"manual_and_external_avito_spend",
            },
          };
          await executionStore.saveActionPlan(promotionPortfolio.plan);
          await learningStore.saveDecision({
            id:promotionPortfolio.decisionId,
            problem:"Promotion portfolio efficiency",
            evidence:[{
              kind:"PROMOTION_PORTFOLIO",
              reference:promotionPortfolio.plan.id,
              observedAt:startedAt,
              value:{
                cuts:promotionPortfolio.cuts.length,
                releasedBudgetKopecks:promotionPortfolio.releasedBudgetKopecks,
                allocatedAdditionalBudgetKopecks:promotionPortfolio.allocation.allocatedAdditionalBudgetKopecks,
                dailyBudgetCapKopecks:agencyBudgetEnvelope.dailyCapKopecks,
                dailyBudgetExposureKopecks:agencyBudgetEnvelope.dailyExposureKopecks,
                dailyBudgetRemainingKopecks:agencyBudgetEnvelope.dailyRemainingKopecks,
                monthlyBudgetCapKopecks:agencyBudgetEnvelope.monthlyCapKopecks,
                monthlyBudgetExposureKopecks:agencyBudgetEnvelope.monthlyExposureKopecks,
                monthlyBudgetRemainingKopecks:agencyBudgetEnvelope.monthlyRemainingKopecks,
                budgetSource:"financial_ledger_plus_live_unexecuted_promotion_plans",
              },
            }],
            hypothesis:"Reducing spend only where the highest validated causal marginal tranche is non-positive, then funding positive causal marginal opportunities, improves portfolio contribution margin",
            recommendedAction:promotionPortfolio.plan.payload,
            expectedEffect:{metric:"PORTFOLIO_ROMI",direction:"INCREASE"},
            confidence:0.5,
            risk:"HIGH",
            autonomyLevel:"L1",
            measurementPlan:{windowHours:24,requiresVerifiedMutationContract:true},
            rollbackCondition:{condition:"Observed economic deterioration"},
            policyVersion:"promotion-portfolio-v1",
            createdAt:startedAt,
          });
        }
      }

      const syncRunsResult=await pool.query<{
        status:"RUNNING"|"SUCCEEDED"|"FAILED";
        started_at:Date|string;
        completed_at:Date|string|null;
        requested:number;
        received:number;
        saved:number;
        error_message:string|null;
      }>(`
        SELECT status,started_at,completed_at,
          requested_count AS requested,received_count AS received,saved_count AS saved,error_message
        FROM avito_stats_sync_runs
        ORDER BY started_at DESC
        LIMIT 100
      `);
      const syncRuns=syncRunsResult.rows.map((row)=>({
        status:row.status,
        startedAt:new Date(row.started_at).toISOString(),
        ...(row.completed_at?{completedAt:new Date(row.completed_at).toISOString()}:{}),
        requested:row.requested,
        received:row.received,
        saved:row.saved,
        ...(row.error_message?{errorMessage:row.error_message}:{}),
      }));
      const result=await runScheduledDailyAgent({
        provider,copywriter:new OpenAICopywriterModel(apiKey,copyModel),workStateStore,learningProvider,mediaAnalyzer,experiments,syncRuns,now:startedAt,
        lookbackDays:Number(process.env.AGENT_LOOKBACK_DAYS || 14),
        testDays:Number(process.env.AGENT_TEST_DAYS || 7),
        mediaAnalysisLimit:Number(process.env.MEDIA_ANALYSIS_LIMIT || 50),
        analysisLimit:process.env.AGENT_LISTING_LIMIT ? Number(process.env.AGENT_LISTING_LIMIT) : undefined,
      });
      // Reconciliation needs the full lead acquisition window plus the financial maturation horizon.
      // Include a full UTC-day boundary buffer: subtracting N*24h from a
      // non-midnight run time otherwise clips the first daily Avito window.
      const reconciliationLookbackDays=Math.max(Number(process.env.AGENT_LOOKBACK_DAYS || 14),14)+LEAD_TO_DEAL_MATURATION_DAYS+2;
      const reconciliationDataset=await provider.loadDataset({
        from:new Date(Date.parse(startedAt)-reconciliationLookbackDays*86400000).toISOString(),
        to:startedAt,
        capturedAt:startedAt,
      });
      const dataReconciliation=buildDataReconciliationReport({dataset:reconciliationDataset,generatedAt:startedAt});
      const agencyEconomicSnapshot=buildEconomicSnapshot({
        listingIds:reconciliationDataset.items.map((item)=>item.listing.id),
        windows:reconciliationDataset.windows,
        leads:reconciliationDataset.leads,
        dealFinancialOutcomes:reconciliationDataset.dealFinancialOutcomes ?? [],
        activeListingIdsByProperty:reconciliationDataset.activeListingIdsByProperty,
        crmFinancialsCompleteThrough:reconciliationDataset.crmFinancialsCompleteThrough,
        crmLeadsCompleteThrough:reconciliationDataset.crmLeadsCompleteThrough,
        now:startedAt,
      });
      const agencyFinancialCenter=buildAgencyFinancialCenter({
        generatedAt:startedAt,
        listings:[...agencyEconomicSnapshot.listings.values()].map((listing)=>listing.unitEconomics),
        inventoryScopeComplete:dataReconciliation.portfolio.inventorySourceAvailable === true
          && dataReconciliation.portfolio.agencyOwnershipVerification === "VERIFIED"
          && dataReconciliation.portfolio.activeInventoryListings === dataReconciliation.portfolio.listings
          && dataReconciliation.portfolio.activeListingsMissingContent === 0
          && dataReconciliation.portfolio.propertiesWithMultipleActiveListingsCount === 0,
        financialAttributionComplete:dataReconciliation.portfolio.listingsWithFullRomi === dataReconciliation.portfolio.listings
          && dataReconciliation.portfolio.listings > 0,
      });
      const dailyListingTrend=buildDailyListingTrend({
        generatedAt:startedAt,
        listingIds:reconciliationDataset.items.map((item)=>item.listing.id),
        windows:reconciliationDataset.windows,
        leads:reconciliationDataset.leads,
        dealFinancialOutcomes:reconciliationDataset.dealFinancialOutcomes ?? [],
        activeListingIdsByProperty:reconciliationDataset.activeListingIdsByProperty,
        propertyIdByListing:new Map(reconciliationDataset.items.map((item)=>[item.listing.id,item.listing.propertyId] as const)),
        crmFinancialsCompleteThrough:reconciliationDataset.crmFinancialsCompleteThrough,
        crmLeadsCompleteThrough:reconciliationDataset.crmLeadsCompleteThrough,
        lookbackDays:reconciliationLookbackDays-1,
      });
      const dailyListingTrendPersisted=await new PostgresDailyListingTrendStore(pool).recordObservations({
        observations:dailyListingTrend.observations,
        crmLeadsCompleteThrough:reconciliationDataset.crmLeadsCompleteThrough,
        crmFinancialsCompleteThrough:reconciliationDataset.crmFinancialsCompleteThrough,
      });
      const dailyListingTrendSummary={
        generatedAt:dailyListingTrend.generatedAt,
        status:dailyListingTrend.status,
        observationUnit:dailyListingTrend.observationUnit,
        signals:dailyListingTrend.signals,
        coverage:dailyListingTrend.coverage,
        limitations:dailyListingTrend.limitations,
        persistedObservations:dailyListingTrendPersisted,
      };
      const promotionSpendReconciliation=await loadPromotionSpendReconciliation({
        pool,
        generatedAt:startedAt,
        lookbackDays:Number(process.env.AGENT_PROMOTION_RECONCILIATION_LOOKBACK_DAYS || 14),
        avitoScopeVerified:process.env.AGENT_AVITO_SPEND_SCOPE_VERIFIED === "true",
        ledgerAuthorityVerified:process.env.AGENT_PROMOTION_LEDGER_AUTHORITY_VERIFIED === "true",
      });
      const monthlyPromotionCapRaw=process.env.AGENT_PROMOTION_MONTHLY_BUDGET_KOPECKS;
      const monthlyPromotionCapCandidate=monthlyPromotionCapRaw === undefined || monthlyPromotionCapRaw.trim() === ""
        ? undefined : Number(monthlyPromotionCapRaw);
      const monthlyPromotionCap=monthlyPromotionCapCandidate !== undefined
        && Number.isSafeInteger(monthlyPromotionCapCandidate) && monthlyPromotionCapCandidate >= 0
        ? monthlyPromotionCapCandidate : undefined;
      const promotionBudgetForecast=buildPromotionBudgetForecast({
        generatedAt:startedAt,
        reconciliation:promotionSpendReconciliation,
        ...(monthlyPromotionCap !== undefined ? {monthlyCapKopecks:monthlyPromotionCap} : {}),
      });
      // Independent accounting feeds are queried separately from CRM outcomes.
      // A source is never considered authoritative merely because amounts match.
      const accountingSourcesResult=await pool.query<{
        source_key:string; display_name:string; authority_status:"UNVERIFIED"|"VERIFIED"; complete_through:Date|string|null;
      }>(`
        SELECT r.source_key,r.display_name,r.authority_status,s.complete_through
        FROM accounting_source_registry r
        LEFT JOIN accounting_financial_sync_state s ON s.source_key=r.source_key
        ORDER BY r.source_key
      `);
      const accountingReconciliation: Array<FinancialReconciliationReport & {sourceName:string}> = [];
      for (const source of accountingSourcesResult.rows) {
        const accountingRows=await pool.query<{
          source_record_id:string; deal_id:string; listing_id:string|null; property_id:string|null; revenue_kopecks:string|number|null;
          margin_kopecks:string|number; occurred_at:Date|string;
        }>(`
          SELECT source_record_id,deal_id,revenue_kopecks,margin_kopecks,occurred_at
          FROM accounting_deal_financial_outcomes
          WHERE source_key=$1 AND occurred_at >= $2 AND occurred_at <= $3
            AND (listing_id = ANY($4::uuid[]) OR property_id = ANY($5::uuid[]))
          ORDER BY occurred_at,deal_id
        `,[source.source_key,new Date(Date.parse(startedAt)-reconciliationLookbackDays*86400000).toISOString(),startedAt,reconciliationDataset.inventory?.financialEvidenceListingIds ?? reconciliationDataset.items.map((item)=>item.listing.id),reconciliationDataset.inventory?.financialEvidencePropertyIds ?? reconciliationDataset.properties.map((property)=>property.id)]);
        const safeMoney=(value:string|number|null,field:string,dealId:string):number|undefined=>{
          if(value===null) return undefined;
          const parsed=Number(value);
          if(!Number.isSafeInteger(parsed)) throw new Error(`Accounting evidence ${field} for deal ${dealId} is not a safe integer`);
          return parsed;
        };
        const crmDeals=(reconciliationDataset.dealFinancialOutcomes ?? [])
          .filter((deal)=>Date.parse(deal.occurredAt)>=Date.parse(new Date(Date.parse(startedAt)-reconciliationLookbackDays*86400000).toISOString())
            && Date.parse(deal.occurredAt)<=Date.parse(startedAt))
          .map((deal)=>({dealId:deal.dealId,occurredAt:deal.occurredAt,marginKopecks:deal.marginKopecks,
            ...(deal.revenueKopecks===undefined?{}:{revenueKopecks:deal.revenueKopecks})}));
        const accountingDeals=accountingRows.rows.map((row)=>({
          sourceKey:source.source_key,sourceRecordId:row.source_record_id,dealId:row.deal_id,
          ...(row.listing_id?{listingId:row.listing_id}:{}),...(row.property_id?{propertyId:row.property_id}:{}),
          occurredAt:new Date(row.occurred_at).toISOString(),
          marginKopecks:safeMoney(row.margin_kopecks,"margin_kopecks",row.deal_id)!,
          ...(row.revenue_kopecks===null?{}:{revenueKopecks:safeMoney(row.revenue_kopecks,"revenue_kopecks",row.deal_id)!}),
        }));
        const report=reconcileDealFinancialOutcomes({
          sourceKey:source.source_key,authorityStatus:source.authority_status,
          ...(source.complete_through?{accountingCompleteThrough:new Date(source.complete_through).toISOString()}:{}),
          comparisonFrom:new Date(Date.parse(startedAt)-reconciliationLookbackDays*86400000).toISOString(),
          requiredThrough:startedAt,crmDeals,accountingDeals,
        });
        accountingReconciliation.push({...report,sourceName:source.display_name});
      }
      const accountingPortfolioStatus=accountingReconciliation.length===0?"NO_SOURCE_CONFIGURED"
        :accountingReconciliation.every((report)=>report.status==="RECONCILED")?"RECONCILED"
        :accountingReconciliation.some((report)=>report.status==="DISCREPANCY")?"DISCREPANCY"
        :accountingReconciliation.some((report)=>report.status==="INCOMPLETE")?"INCOMPLETE":"NOT_AUTHORIZED";
      const conversionStore=new PostgresListingConversionIntelligenceStore(pool);
      for (const observation of result.conversionObservations) await conversionStore.save(observation);
      const conversionHistory=await conversionStore.loadRecent(Number(process.env.CONVERSION_INTELLIGENCE_HISTORY_LIMIT || 5000));
      const conversionSignals=compareConversionFeatures(conversionHistory);
      const conversionInteractions=compareConversionInteractions(conversionHistory);
      const conversionHypotheses=buildConversionHypotheses(conversionSignals);
      for (const item of result.optimization.queue) {
        if (!item.result.decision) continue;
        await pool.query(
          "INSERT INTO shadow_recommendation_tracking(run_id,decision_id,listing_id,priority_score,economic_status,budget_scaling_eligible,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (run_id,decision_id) DO NOTHING",
          [runId,item.result.decision.id,item.listingId,item.priorityScore,item.economicStatus ?? "INSUFFICIENT_DATA",item.budgetScalingEligible,startedAt],
        );
      }
      const qualityRows=await pool.query<{disposition:any;verdict?:any;causal_claim_allowed?:boolean;learning_eligible?:boolean}>(`
        SELECT s.disposition,o.verdict,o.causal_claim_allowed,o.learning_eligible
        FROM shadow_recommendation_tracking s
        LEFT JOIN LATERAL (
          SELECT verdict,causal_claim_allowed,learning_eligible
          FROM outcomes WHERE decision_id=s.decision_id ORDER BY evaluated_at DESC LIMIT 1
        ) o ON true
      `);
      const decisionQuality=buildDecisionQualityScorecard(qualityRows.rows.map(r=>({disposition:r.disposition,...(r.verdict?{verdict:r.verdict}:{}),...(r.causal_claim_allowed!==undefined?{causalClaimAllowed:r.causal_claim_allowed}:{}),...(r.learning_eligible!==undefined?{learningEligible:r.learning_eligible}:{})})));
      const managementIntelligence=result.shadowReport?buildManagementIntelligenceReport({shadow:result.shadowReport,decisionQuality,dataReconciliation,accountingReconciliation,...(promotionPortfolio?{opportunities:promotionPortfolio.shadowOpportunities}:{})}):undefined;
      let shadowTrend;
      if (result.shadowReport) {
        const previous=await pool.query<{id:string;summary:any}>(`
          SELECT id,summary FROM agent_run_history
          WHERE id <> $1 AND status='SUCCEEDED' AND summary->'shadowReport' IS NOT NULL
          ORDER BY started_at DESC LIMIT 1
        `,[runId]);
        let baseline:ShadowMeasurementPoint|undefined;
        const prior=previous.rows[0];
        if (prior?.summary?.shadowReport) baseline=pointFromShadowReport(prior.id,prior.summary.shadowReport);
        shadowTrend=compareShadowMeasurements(pointFromShadowReport(runId,result.shadowReport),baseline);
      }
      const finishedAt=new Date().toISOString();
      const status = classifyDailyAgentRunOutcome({ analyzed: result.optimization.analyzed, failed: result.optimization.failed });
      const summary={
        runId,startedAt,finishedAt,status,
        mediaAnalysis:result.mediaAnalysis ?? {analyzed:0,failed:0},
        analyzedListings:result.optimization.analyzed,
        attemptedListings:result.optimization.analyzed + result.optimization.failed,
        failedListings:result.optimization.failed,
        partial:result.optimization.failed > 0,
        analysisFailures:result.optimization.failures,
        recommendations:result.optimization.queue.map((item) => ({
          listingId:item.listingId,
          propertyId:item.propertyId,
          priorityScore:item.priorityScore,
          card:item.card,
          summary:item.result.summary,
          ...(item.result.decision ? { decision:item.result.decision } : {}),
          ...(item.result.proposal ? { proposal:item.result.proposal } : {}),
          ...(item.result.experiment ? { experiment:item.result.experiment } : {}),
          ...(item.result.coverExperiment ? { coverExperiment:item.result.coverExperiment } : {}),
          ...(item.result.factorSelection ? { factorSelection:item.result.factorSelection } : {}),
        })),
        actionableListings:result.optimization.actionable,
        queuedActions:result.optimization.queue.length,
        observingListings:result.optimization.observing.length,
        brief:result.brief,
        ...(result.shadowReport ? {shadowReport:result.shadowReport} : {}),
        conversionIntelligence:{
          observations:conversionHistory.length,
          currentRunObservations:result.conversionObservations.length,
          comparableObservations:result.conversionObservations.filter((x) => x.evidence === "OBSERVATIONAL").length,
          signals:conversionSignals.slice(0,10),
          interactions:conversionInteractions.slice(0,10),
          hypotheses:conversionHypotheses.slice(0,10),
        },
        ...(shadowTrend ? {shadowTrend} : {}),
        decisionQuality,
        productionReadiness:result.productionReadiness,
        dataReconciliation,
        agencyFinancialCenter,
        dailyListingTrend:dailyListingTrendSummary,
        promotionSpendReconciliation,
        promotionBudgetForecast,
        accountingReconciliation:{
          status:accountingPortfolioStatus,
          sources:accountingReconciliation,
        },
        ...(managementIntelligence ? {managementIntelligence} : {}),
        ...(promotionPortfolio ? { promotionPortfolio: {
          decisionId:promotionPortfolio.decisionId,
          cuts:promotionPortfolio.cuts,
          additions:promotionPortfolio.additions,
          releasedBudgetKopecks:promotionPortfolio.releasedBudgetKopecks,
          allocatedAdditionalBudgetKopecks:promotionPortfolio.allocation.allocatedAdditionalBudgetKopecks,
          unallocatedBudgetKopecks:promotionPortfolio.allocation.unallocatedBudgetKopecks,
          planId:promotionPortfolio.plan?.id,
          executionBlocked:promotionPortfolio.plan?.preconditions.platformMutationContract === "UNVERIFIED",
          shadowOpportunities:promotionPortfolio.shadowOpportunities,
          doseExperimentsCreated:doseExperimentsCreated.map((experiment) => ({...experiment,executionBlocked:true})),
          doseEvidence,
        } } : {}),
      };
      await pool.query(
        "UPDATE agent_run_history SET finished_at=$2,status=$3,summary=$4::jsonb,error=$5 WHERE id=$1",
        [runId,finishedAt,status,JSON.stringify(summary),status === "FAILED" ? "All attempted listing analyses failed" : null],
      );
      if (status === "FAILED") process.exitCode = 1;
      console.log(JSON.stringify(summary,null,2));
    } catch(error) {
      const finishedAt=new Date().toISOString();
      const message=(error instanceof Error?error.message:"unknown error").slice(0,2000);
      try {
        await pool.query(
          "UPDATE agent_run_history SET finished_at=$2,status='FAILED',error=$3 WHERE id=$1",
          [runId,finishedAt,message],
        );
      } catch(persistError) {
        console.error("Could not persist failed run:",persistError instanceof Error?persistError.message:"unknown error");
      }
      throw error;
    }
  } finally {
    try {
      if(lockClient && lockAcquired) {
        await lockClient.query("SELECT pg_advisory_unlock($1, $2)",[...DAILY_AGENT_LOCK_KEY]);
      }
    } finally {
      lockClient?.release();
      await pool.end();
    }
  }
}

main().catch((error)=>{
  console.error("Daily agent failed:",error instanceof Error?error.message:"unknown error");
  process.exitCode=1;
});
