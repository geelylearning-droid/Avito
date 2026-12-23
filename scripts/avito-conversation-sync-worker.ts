import pg from "pg";
import { AvitoConversationSyncService, nextAvitoConversationSyncDelayMs } from "../src/application/ingestion/avito-conversation-sync.js";
import { loadAvitoConversationCryptoConfig } from "../src/application/ingestion/avito-conversation-crypto-config.js";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";
import { startAvitoMcpMessengerRuntime } from "../src/integrations/avito/mcp-messenger-runtime.js";

const { Pool } = pg;

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value)throw new Error(name+" is required");
  return value;
}

function boundedInteger(name:string,fallback:number,min:number,max:number):number {
  const raw=process.env[name]?.trim();
  const value=raw?Number(raw):fallback;
  if(!Number.isSafeInteger(value)||value<min||value>max) {
    throw new Error(name+" must be an integer between "+min+" and "+max);
  }
  return value;
}

async function main():Promise<void> {
  if(process.env.AVITO_CONVERSATION_SYNC_WORKER_ENABLED!=="true") {
    throw new Error("Set AVITO_CONVERSATION_SYNC_WORKER_ENABLED=true only on a dedicated read-only conversation sync worker");
  }
  const databaseUrl=required("DATABASE_URL");
  const accountId=Number(required("AVITO_USER_ID"));
  if(!Number.isSafeInteger(accountId)||accountId<=0)throw new Error("AVITO_USER_ID must be a positive safe integer");
  const crypto=loadAvitoConversationCryptoConfig();
  const intervalMs=boundedInteger("AVITO_CONVERSATION_SYNC_INTERVAL_MS",86_400_000,60_000,604_800_000);
  const leaseMs=boundedInteger("AVITO_CONVERSATION_SYNC_LEASE_MS",120_000,30_000,600_000);
  const pool=new Pool({connectionString:databaseUrl,max:4,connectionTimeoutMillis:10_000});
  pool.on("error",()=>{
    process.stderr.write(JSON.stringify({event:"avito_conversation_sync_database_pool_error",errorCode:"DATABASE_POOL_CLIENT_ERROR"})+"\n");
  });
  let runtime:Awaited<ReturnType<typeof startAvitoMcpMessengerRuntime>>|undefined;
  let stopping=false;
  let monitor:ReturnType<typeof setInterval>|undefined;
  let wakeWait:(()=>void)|undefined;
  const abortController=new AbortController();
  const stop=()=>{stopping=true;abortController.abort();wakeWait?.();};
  const sleep=(ms:number)=>new Promise<void>(resolve=>{
    const timer=setTimeout(()=>{wakeWait=undefined;resolve();},ms);
    wakeWait=()=>{clearTimeout(timer);wakeWait=undefined;resolve();};
  });
  process.once("SIGTERM",stop);
  process.once("SIGINT",stop);

  try {
    // The worker never runs migrations; all persistence contracts must exist before startup.
    await pool.query("SELECT id,history_complete FROM avito_conversations LIMIT 0");
    await pool.query("SELECT id FROM avito_conversation_messages LIMIT 0");
    await pool.query("SELECT id FROM avito_conversation_sync_runs LIMIT 0");
    await pool.query("SELECT avito_account_id FROM avito_conversation_sync_state LIMIT 0");

    // Local MCP initialize/tools/list only; account endpoints are called by syncAccount below.
    runtime=await startAvitoMcpMessengerRuntime(process.env,["messenger_get_chats_v2","messenger_get_messages_v3"]);
    monitor=setInterval(()=>{
      if(!runtime?.sidecar.isRunning()) {
        process.stderr.write(JSON.stringify({event:"avito_mcp_messenger_sidecar_unavailable",action:"worker_shutdown"})+"\n");
        process.exitCode=1;
        stop();
      }
    },1_000);
    const service=new AvitoConversationSyncService(
      runtime.client,
      new PostgresAvitoConversationStore(pool),
      {leaseMs},
    );

    process.stdout.write(JSON.stringify({
      event:"avito_conversation_sync_worker_started",
      mode:"read_only",
      intervalMs,
      leaseMs,
      accountConfigured:true,
    })+"\n");

    while(!stopping) {
      if(!runtime.sidecar.isRunning())throw new Error("Avito MCP Messenger sidecar is no longer running");
      let nextDelayMs=intervalMs;
      try {
        const result=await service.syncAccount({
          avitoAccountId:accountId,
          hmacKey:crypto.hmacKey,
          encryptionKey:crypto.encryptionKey,
          encryptionKeyVersion:crypto.encryptionKeyVersion,
          signal:abortController.signal,
        });
        nextDelayMs=nextAvitoConversationSyncDelayMs(result.status,intervalMs,leaseMs);
        process.stdout.write(JSON.stringify({
          event:"avito_conversation_sync_run",
          status:result.status,
          chatsReceived:result.chatsReceived,
          messagesReceived:result.messagesReceived,
          messagesInserted:result.messagesInserted,
          messagesAlreadyPresent:result.messagesAlreadyPresent,
          nextDelayMs,
          errorCode:result.errorCode??null,
        })+"\n");
      } catch {
        nextDelayMs=Math.min(intervalMs,leaseMs);
        process.stderr.write(JSON.stringify({event:"avito_conversation_sync_run_failed",errorCode:"CONVERSATION_SYNC_RUN_FAILED",nextDelayMs})+"\n");
      }
      if(!stopping)await sleep(nextDelayMs);
    }
  } finally {
    if(monitor)clearInterval(monitor);
    try{await runtime?.close();}finally{await pool.end();}
  }
}

main().catch(error=>{
  const message=error instanceof Error?error.message:"unknown startup failure";
  process.stderr.write(JSON.stringify({event:"avito_conversation_sync_worker_start_failed",message})+"\n");
  process.exitCode=1;
});
