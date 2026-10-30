import pg from "pg";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";
import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { PostgresAvitoStatsStore } from "../src/infrastructure/db/postgres-avito-stats-store.js";
import { PostgresAvitoStatsSyncRunStore } from "../src/infrastructure/db/postgres-avito-stats-sync-run-store.js";
import { runTrackedAvitoStatsSync } from "../src/application/ingestion/avito-stats-sync-run.js";
const {Pool}=pg;
function required(name:string){const v=process.env[name]?.trim();if(!v)throw new Error(name+" is required");return v;}
function iso(name:string,fallback:string){const v=process.env[name]?.trim()||fallback;if(!Number.isFinite(Date.parse(v)))throw new Error(name+" must be ISO date");return v;}
async function main(){
 const now=new Date().toISOString(),to=iso("AVITO_STATS_TO",now),from=iso("AVITO_STATS_FROM",new Date(Date.parse(to)-24*3600000).toISOString());
 const accountId=Number(required("AVITO_USER_ID"));if(!Number.isSafeInteger(accountId)||accountId<=0)throw new Error("AVITO_USER_ID must be a positive safe integer");
 const pool=new Pool({connectionString:required("DATABASE_URL"),max:2,connectionTimeoutMillis:10000});
 try{
  const api=new AvitoReadOnlyApi(loadAvitoConfig());
  const result=await runTrackedAvitoStatsSync({source:api,store:new PostgresAvitoStatsStore(pool),runStore:new PostgresAvitoStatsSyncRunStore(pool),accountId,from,to,capturedAt:now});
  console.log(JSON.stringify({status:"SUCCEEDED",...result},null,2));
 }finally{await pool.end();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
