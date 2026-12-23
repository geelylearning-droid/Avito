import { createRequire } from "node:module";
import { Pool } from "pg";
import { AvitoWebhookConversationScheduler } from "../src/application/ingestion/avito-webhook-conversation-scheduler.js";
import { AvitoWebhookConversationWorker } from "../src/application/ingestion/avito-webhook-conversation-worker.js";
import { AvitoWebhookConversationHandler } from "../src/application/ingestion/avito-webhook-conversation-handler.js";
import { AvitoWebhookInboxWorker } from "../src/application/ingestion/avito-webhook-inbox.js";
import { loadAvitoConversationCryptoConfig } from "../src/application/ingestion/avito-conversation-crypto-config.js";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";
import { PostgresAvitoWebhookInboxStore } from "../src/infrastructure/db/postgres-avito-webhook-inbox-store.js";
import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoMcpSidecar } from "../src/integrations/avito/mcp-sidecar.js";
import { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value)throw new Error(name+" is required");
  return value;
}

function positiveInteger(name:string,fallback:number,max:number):number {
  const raw=process.env[name]?.trim();
  const value=raw?Number(raw):fallback;
  if(!Number.isSafeInteger(value)||value<1||value>max) {
    throw new Error(name+" must be an integer between 1 and "+max);
  }
  return value;
}

async function main():Promise<void> {
  if(process.env.AVITO_CONVERSATION_WORKER_ENABLED!=="true") {
    throw new Error("Set AVITO_CONVERSATION_WORKER_ENABLED=true only on the dedicated background worker service");
  }

  const databaseUrl=required("DATABASE_URL");
  const accountId=Number(required("AVITO_USER_ID"));
  if(!Number.isSafeInteger(accountId)||accountId<=0)throw new Error("AVITO_USER_ID must be a positive safe integer");
  const profileId=(process.env.AVITO_MCP_PROFILE_ID?.trim()||String(accountId));
  if(!/^\\d+$/.test(profileId)||!Number.isSafeInteger(Number(profileId))||Number(profileId)<=0) {
    throw new Error("AVITO_MCP_PROFILE_ID must be a positive safe integer when provided");
  }
  const avitoConfig=loadAvitoConfig();
  const crypto=loadAvitoConversationCryptoConfig();
  const batchSize=positiveInteger("AVITO_WEBHOOK_WORKER_BATCH_SIZE",10,100);
  const concurrency=positiveInteger("AVITO_WEBHOOK_WORKER_CONCURRENCY",3,20);
  const intervalMs=positiveInteger("AVITO_WEBHOOK_POLL_INTERVAL_MS",5_000,300_000);
  if(intervalMs<250)throw new Error("AVITO_WEBHOOK_POLL_INTERVAL_MS must be at least 250");

  const pool=new Pool({connectionString:databaseUrl,max:Math.max(4,concurrency+1),connectionTimeoutMillis:10_000});
  pool.on("error",()=>{
    process.stderr.write(JSON.stringify({event:"avito_webhook_database_pool_error",errorCode:"DATABASE_POOL_CLIENT_ERROR"})+"\\n");
  });
  const sidecarEntry=createRequire(import.meta.url).resolve("avito-mcp");
  const sidecar=new AvitoMcpSidecar({
    command:process.execPath,
    args:[sidecarEntry],
    env:{
      Client_id:avitoConfig.clientId,
      Client_secret:avitoConfig.clientSecret,
      Profile_id:profileId,
      AVITO_ENV_FILE:process.platform==="win32"?"NUL":"/dev/null",
    },
    requestTimeoutMs:15_000,
    shutdownTimeoutMs:2_000,
  });

  let scheduler:AvitoWebhookConversationScheduler|undefined;
  let monitor:ReturnType<typeof setInterval>|undefined;
  let resolveStopped!:()=>void;
  const stopped=new Promise<void>(resolve=>{resolveStopped=resolve;});
  let shutdownPromise:Promise<void>|undefined;
  const shutdown=(exitCode:number):Promise<void>=>{
    if(shutdownPromise)return shutdownPromise;
    shutdownPromise=(async()=>{
      if(monitor)clearInterval(monitor);
      try{await scheduler?.stop();}catch{/* shutdown continues */}
      try{await sidecar.close();}catch{/* shutdown continues */}
      try{await pool.end();}catch{/* shutdown continues */}
      process.exitCode=exitCode;
      resolveStopped();
    })();
    return shutdownPromise;
  };

  try {
    // Fail fast when migrations have not been applied; the worker never migrates.
    await pool.query("SELECT id FROM avito_webhook_inbox LIMIT 0");
    await pool.query("SELECT id,history_complete FROM avito_conversations LIMIT 0");
    await pool.query("SELECT id FROM avito_conversation_messages LIMIT 0");

    // MCP initialize/tools/list is local stdio negotiation. No Avito account
    // endpoint is called until the scheduler claims an actual inbox event.
    await sidecar.start();
    const tools=await sidecar.listTools();
    if(!tools.some(tool=>tool.name==="messenger_get_messages_v3")) {
      throw new Error("Pinned Avito MCP sidecar does not expose messenger_get_messages_v3");
    }

    const readClient=new AvitoMcpReadClient(sidecar);
    const conversationStore=new PostgresAvitoConversationStore(pool);
    const inboxStore=new PostgresAvitoWebhookInboxStore(pool);
    const handler=new AvitoWebhookConversationHandler(readClient,conversationStore,{
      avitoAccountId:accountId,
      referenceHmacKey:crypto.hmacKey,
      encryptionKey:crypto.encryptionKey,
      encryptionKeyVersion:crypto.encryptionKeyVersion,
    });
    const inboxWorker=new AvitoWebhookInboxWorker(inboxStore,crypto.encryptionKey,{
      avitoAccountId:accountId,
      leaseMs:120_000,
      concurrency,
    });
    const processor=new AvitoWebhookConversationWorker(inboxWorker,handler);
    scheduler=new AvitoWebhookConversationScheduler({
      async processBatch(input) {
        try {
          const result=await processor.processBatch(input);
          // Metrics only: no chat IDs, buyer data, message content or credentials.
          if(result.claimed>0||result.leaseLost>0) {
            process.stdout.write(JSON.stringify({event:"avito_webhook_batch",...result})+"\\n");
          }
          return result;
        } catch {
          process.stderr.write(JSON.stringify({event:"avito_webhook_batch_failed",errorCode:"WEBHOOK_BATCH_FAILED"})+"\\n");
          throw new Error("Avito webhook batch failed");
        }
      },
    },{intervalMs,batchSize});

    process.once("SIGTERM",()=>{void shutdown(0);});
    process.once("SIGINT",()=>{void shutdown(0);});
    monitor=setInterval(()=>{
      if(!sidecar.isRunning()) {
        process.stderr.write(JSON.stringify({event:"avito_mcp_sidecar_unavailable",action:"worker_shutdown"})+"\\n");
        void shutdown(1);
      }
    },1_000);

    process.stdout.write(JSON.stringify({
      event:"avito_webhook_worker_started",
      mode:"read_only",
      batchSize,
      concurrency,
      intervalMs,
      accountConfigured:true,
    })+"\\n");
    scheduler.start();
    await stopped;
  } catch(error) {
    await shutdown(1);
    throw error;
  }
}

main().catch(error=>{
  const message=error instanceof Error?error.message:"unknown startup failure";
  process.stderr.write(JSON.stringify({event:"avito_webhook_worker_start_failed",message})+"\\n");
  process.exitCode=1;
});
