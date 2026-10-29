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
      const learningProvider=new StoreExperimentLearningProvider(new PostgresLearningStore(pool));
      const mediaAnalyzer=new ListingMediaAnalysisService(pool,new OpenAIVisionMediaAnalyzer(createResponsesClient(apiKey),visionModel));
      const result=await runScheduledDailyAgent({
        provider,copywriter:new OpenAICopywriterModel(apiKey,copyModel),workStateStore,learningProvider,mediaAnalyzer,experiments,now:startedAt,
        lookbackDays:Number(process.env.AGENT_LOOKBACK_DAYS || 14),
        testDays:Number(process.env.AGENT_TEST_DAYS || 7),
        mediaAnalysisLimit:Number(process.env.MEDIA_ANALYSIS_LIMIT || 50),
        analysisLimit:process.env.AGENT_LISTING_LIMIT ? Number(process.env.AGENT_LISTING_LIMIT) : undefined,
      });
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
