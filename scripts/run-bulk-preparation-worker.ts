import pg from "pg";
import { createReviewedDraftBatchItemProcessor, runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import { NotionInventoryExportIdentityResolver } from "../src/application/bulk-publication/notion-inventory-export-identity-resolver.js";
import { OpenAICopywriterModel } from "../src/integrations/openai/openai-copywriter-model.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

const databaseUrl=process.env.DATABASE_URL?.trim();
if(!databaseUrl)throw new Error("DATABASE_URL is required to run the bulk preparation worker.");
const apiKey=process.env.OPENAI_API_KEY?.trim();
if(!apiKey)throw new Error("OPENAI_API_KEY is required to run the bulk preparation worker.");
const modelName=process.env.OPENAI_MODEL??"gpt-4.1-mini";
const apiBaseUrl=(process.env.OPENAI_API_BASE_URL??"https://api.openai.com").replace(/\/+$/,"");
const pool=new pg.Pool({connectionString:databaseUrl,max:5});
try{
  await pool.query("SELECT 1");
  const preparationStore=new PostgresBulkPublicationPreparationStore(pool);
  const contentStore=new PostgresContentStudioStore(pool);
  const processor=createReviewedDraftBatchItemProcessor({
    db:pool,
    contentStore,
    modelFactory:()=>new OpenAICopywriterModel(apiKey,modelName,30_000,apiBaseUrl),
    apiKeyConfigured:true,
    modelName,
    identityResolver:new NotionInventoryExportIdentityResolver(),
    identityBinder:{
      bind:(context,identity,sourceIdentity)=>preparationStore.bindResolvedIdentity(context,identity,sourceIdentity),
    },
  });
  const result=await runBulkPreparationWorkerOnce(preparationStore,processor,{
    batchLimit:Number(process.env.BULK_PREPARATION_BATCH_LIMIT??"10"),
    maxChunks:Number(process.env.BULK_PREPARATION_MAX_CHUNKS??"10"),
    chunkSize:Number(process.env.BULK_PREPARATION_CHUNK_SIZE??"5"),
    leaseSeconds:Number(process.env.BULK_PREPARATION_LEASE_SECONDS??"300"),
  });
  process.stdout.write(JSON.stringify(result)+"\n");
}catch(error){
  process.stderr.write((error instanceof Error?error.message:"Bulk preparation worker failed.")+"\n");
  process.exitCode=1;
}finally{
  await pool.end();
}
