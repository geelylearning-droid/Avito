import pg from "pg";
import { PostgresContentVersionStore } from "../src/infrastructure/db/postgres-content-version-store.js";
import { PostgresDailyAgentDataProvider } from "../src/infrastructure/db/postgres-daily-agent-data-provider.js";
import { PostgresAgentEvidenceProvider } from "../src/infrastructure/db/postgres-agent-evidence-provider.js";
import { EvidenceHydratedDailyAgentDataProvider } from "../src/application/agent/evidence-hydrated-daily-provider.js";
import { PostgresWorkStateStore } from "../src/infrastructure/db/postgres-work-state-store.js";
import { ListingMediaAnalysisService } from "../src/infrastructure/db/listing-media-analysis-service.js";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { runScheduledDailyAgent } from "../src/application/agent/scheduled-daily-agent.js";

const { Pool } = pg;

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
  try {
    await pool.query("SELECT 1");
    const contentStore=new PostgresContentVersionStore(pool);
    const baseProvider=new PostgresDailyAgentDataProvider(pool,contentStore);
    const evidence=new PostgresAgentEvidenceProvider(pool);
    const provider=new EvidenceHydratedDailyAgentDataProvider(baseProvider,evidence);
    const workStateStore=new PostgresWorkStateStore(pool);
    const mediaAnalyzer=new ListingMediaAnalysisService(pool,new OpenAIVisionMediaAnalyzer(createResponsesClient(apiKey),visionModel));
    const now=new Date().toISOString();
    const result=await runScheduledDailyAgent({
      provider,copywriter:new OpenAICopywriterModel(apiKey,copyModel),workStateStore,mediaAnalyzer,now,
      lookbackDays:Number(process.env.AGENT_LOOKBACK_DAYS || 14),
      testDays:Number(process.env.AGENT_TEST_DAYS || 7),
      mediaAnalysisLimit:Number(process.env.MEDIA_ANALYSIS_LIMIT || 50),
      limit:process.env.AGENT_LISTING_LIMIT ? Number(process.env.AGENT_LISTING_LIMIT) : undefined,
    });
    console.log(JSON.stringify({
      runAt:now,mediaAnalysis:result.mediaAnalysis ?? null,
      analyzedListings:result.optimization?.analyzed ?? null,
      actionableListings:result.optimization?.actionable ?? null,
      queuedActions:result.optimization?.queue?.length ?? null,
      brief:result.brief ?? null,
    },null,2));
  } finally { await pool.end(); }
}

main().catch((error)=>{
  console.error("Daily agent failed:",error instanceof Error?error.message:"unknown error");
  process.exitCode=1;
});
