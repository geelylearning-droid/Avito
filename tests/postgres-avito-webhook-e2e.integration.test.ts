import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";
import { PostgresAvitoWebhookInboxStore } from "../src/infrastructure/db/postgres-avito-webhook-inbox-store.js";
import { handleAvitoWebhookIngress } from "../src/integrations/avito/webhook-ingress.js";
import { AvitoWebhookConversationHandler } from "../src/application/ingestion/avito-webhook-conversation-handler.js";
import {
  AvitoWebhookInboxWorker,
  normalizeAvitoWebhookEvent,
  type AvitoWebhookInboxEvent,
} from "../src/application/ingestion/avito-webhook-inbox.js";

const baseUrl=process.env.TEST_DATABASE_URL?.trim();
const cryptoConfig={
  referenceHmacKey:"synthetic-avito-webhook-e2e-reference-key-at-least-32-bytes",
  encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
  encryptionKeyVersion:"e2e-k1",
};
const accountId=731246;
const nowMs=Date.now();
const messageCreated=Math.floor((nowMs-10_000)/1000);
const providerMessageId="synthetic-provider-message-9001";
const providerChatId="synthetic-private-chat-9001";
const rawWebhook={
  id:"synthetic-webhook-event-9001",version:"v1.1",timestamp:Math.floor(nowMs/1000),
  payload:{type:"message",value:{
    chat_id:providerChatId,user_id:accountId,item_id:8811,chat_type:"u2i",
    type:"text",id:providerMessageId,created:messageCreated,
  }},
};

function databaseUrl(base:string,database:string):string {
  const url=new URL(base);url.pathname="/"+database;return url.toString();
}
async function migrate(url:string):Promise<{code:number|null;output:string}> {
  const child=spawn(process.execPath,["--import","tsx","scripts/migrate.ts"],{
    cwd:process.cwd(),env:{...process.env,DATABASE_URL:url},stdio:["ignore","pipe","pipe"],
  });
  let output="";
  child.stdout?.setEncoding("utf8").on("data",(chunk:string)=>{output+=chunk;});
  child.stderr?.setEncoding("utf8").on("data",(chunk:string)=>{output+=chunk;});
  const code=await new Promise<number|null>((resolve,reject)=>{
    child.once("error",reject);child.once("close",resolve);
  });
  return {code,output};
}

test("PostgreSQL webhook inbox survives duplicate delivery and worker crash after conversation persistence",{
  skip:!baseUrl?"TEST_DATABASE_URL is not configured":false,
  timeout:240_000,
},async()=>{
  const parsed=new URL(baseUrl!);
  const baseDatabase=decodeURIComponent(parsed.pathname.replace(/^\//,""));
  assert.match(baseDatabase,/test/i,"TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost","127.0.0.1"].includes(parsed.hostname),
    "webhook E2E is restricted to localhost PostgreSQL");
  const database="avito_webhook_e2e_"+randomUUID().replace(/-/g,"");
  const url=databaseUrl(baseUrl!,database);
  const admin=new pg.Pool({connectionString:baseUrl!,max:1});
  try {
    await admin.query('CREATE DATABASE "'+database+'"');
    const migrated=await migrate(url);
    assert.equal(migrated.code,0,"fresh PostgreSQL migration failed:\n"+migrated.output);
    const pool=new pg.Pool({connectionString:url,max:10});
    try {
      const inboxStore=new PostgresAvitoWebhookInboxStore(pool);
      const ingressFailures:string[]=[];
      const acceptOriginal=inboxStore.accept.bind(inboxStore);
      inboxStore.accept=async event=>{
        try{return await acceptOriginal(event);}
        catch(error){ingressFailures.push(error instanceof Error?error.message:"unknown persistence error");throw error;}
      };
      const conversationStore=new PostgresAvitoConversationStore(pool);
      const event=normalizeAvitoWebhookEvent(rawWebhook,cryptoConfig,new Date(nowMs).toISOString())!;
      const ingressConfig={
        secret:"synthetic-webhook-path-secret-at-least-32-bytes",
        path:"/avito/webhook",
        crypto:cryptoConfig,
        persistenceDeadlineMs:1_500,
      };
      const server=createServer((req,res)=>{
        void handleAvitoWebhookIngress(req,res,ingressConfig,inboxStore).then(handled=>{
          if(!handled&&!res.headersSent)res.writeHead(404).end();
        }).catch(()=>{
          if(!res.headersSent)res.writeHead(500).end();
        });
      });
      await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
      const address=server.address();
      assert.ok(address&&typeof address==="object","HTTP ingress must bind an ephemeral localhost port");
      const webhookUrl="http://127.0.0.1:"+address.port+"/avito/webhook/"+ingressConfig.secret;
      try {
        const concurrentDeliveries=await Promise.all(Array.from({length:4},()=>fetch(webhookUrl,{
          method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(rawWebhook),
        })));
        assert.equal(concurrentDeliveries.length,4);
        assert.ok(concurrentDeliveries.every(response=>response.status===200),
          "concurrent duplicate deliveries must all be acknowledged after durable deduplication; statuses: "+concurrentDeliveries.map(response=>response.status).join(",")+"; persistence errors: "+ingressFailures.join(" | "));
      } finally {
        await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
      }
      const otherAccountWebhook={
        ...rawWebhook,
        id:"synthetic-webhook-event-other-account",
        payload:{type:"message",value:{
          ...rawWebhook.payload.value,
          chat_id:"synthetic-private-chat-other-account",
          user_id:accountId+1,
          id:"synthetic-provider-message-other-account",
        }},
      };
      const otherAccountEvent=normalizeAvitoWebhookEvent(
        otherAccountWebhook,cryptoConfig,new Date(nowMs).toISOString(),
      )!;
      assert.equal(await inboxStore.accept(otherAccountEvent),"ACCEPTED");
      const inboxRows=await pool.query("SELECT id,status,attempts FROM avito_webhook_inbox");
      assert.equal(inboxRows.rowCount,2,"HTTP ingress must persist one deduplicated event plus the isolated second account fixture");

      let clientCalls=0;
      const handler=new AvitoWebhookConversationHandler({
        async chatMessages(input) {
          clientCalls++;
          assert.equal(input.chatId,providerChatId);
          assert.equal(input.userId,accountId);
          assert.equal(input.limit,100);
          assert.equal(input.offset,0);
          return [{
            id:providerMessageId,direction:"in",type:"text",created:messageCreated,
            content:{text:"Synthetic buyer message; never sent to Avito"},
          }];
        },
      },conversationStore,{
        avitoAccountId:accountId,
        referenceHmacKey:cryptoConfig.referenceHmacKey,
        encryptionKey:cryptoConfig.encryptionKey,
        encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
      });

      let clock=Date.now()+1_000;
      const firstWorker=new AvitoWebhookInboxWorker(inboxStore,cryptoConfig.encryptionKey,{
        now:()=>new Date(clock),avitoAccountId:accountId,concurrency:1,
      });
      const first=await firstWorker.processBatch({
        owner:"123e4567-e89b-42d3-a456-426614174001",limit:1,
        async handle(input:{metadata:AvitoWebhookInboxEvent;payload:unknown}) {
          await handler.handle(input);
          throw new Error("synthetic process crash after durable message persistence");
        },
      });
      assert.deepEqual(first,{claimed:1,processed:0,retried:1,deadLettered:0,leaseLost:0});
      const afterCrash=await pool.query<{status:string;attempts:number}>(
        "SELECT status,attempts FROM avito_webhook_inbox WHERE id=$1",[event.id],
      );
      assert.equal(afterCrash.rows[0]?.status,"RETRY");
      assert.equal(afterCrash.rows[0]?.attempts,1);
      const otherAccountAfterFirst=await pool.query<{status:string;attempts:number}>(
        "SELECT status,attempts FROM avito_webhook_inbox WHERE id=$1",[otherAccountEvent.id],
      );
      assert.equal(otherAccountAfterFirst.rows[0]?.status,"PENDING",
        "worker for account A must not claim account B's event");

      const conversationId=(await conversationStore.listConversations({
        avitoAccountId:accountId,limit:10,offset:0,
      }))[0]?.id;
      assert.ok(conversationId,"conversation must be committed before the simulated worker crash");
      const afterWebhookRefresh=await conversationStore.listConversations({avitoAccountId:accountId,limit:10,offset:0});
      assert.equal(afterWebhookRefresh[0]?.historyComplete,false,
        "a webhook refresh must not claim that the full historical conversation was imported");
      await conversationStore.saveConversation({ ...afterWebhookRefresh[0]!, historyComplete:true });
      const afterFullSync=await conversationStore.listConversations({avitoAccountId:accountId,limit:10,offset:0});
      assert.equal(afterFullSync[0]?.historyComplete,true,
        "a successful full sync must be able to restore a previously incomplete history");
      const afterFirstMessageWrite=await conversationStore.listMessages({
        conversationId:conversationId!,limit:10,offset:0,
      });
      assert.equal(afterFirstMessageWrite.length,1);

      clock+=7_000;
      const secondWorker=new AvitoWebhookInboxWorker(inboxStore,cryptoConfig.encryptionKey,{
        now:()=>new Date(clock),avitoAccountId:accountId,concurrency:1,
      });
      const second=await secondWorker.processBatch({
        owner:"223e4567-e89b-42d3-a456-426614174002",limit:1,
        async handle(input:{metadata:AvitoWebhookInboxEvent;payload:unknown}) {
          await handler.handle(input);
        },
      });
      assert.deepEqual(second,{claimed:1,processed:1,retried:0,deadLettered:0,leaseLost:0});
      const finalMessages=await conversationStore.listMessages({
        conversationId:conversationId!,limit:10,offset:0,
      });
      assert.equal(finalMessages.length,1,"retry after crash must not duplicate a persisted message");
      const afterRetry=await conversationStore.listConversations({avitoAccountId:accountId,limit:10,offset:0});
      assert.equal(afterRetry[0]?.historyComplete,true,
        "webhook retry must preserve a completeness state verified by full sync");
      const finalInbox=await pool.query<{status:string;attempts:number}>(
        "SELECT status,attempts FROM avito_webhook_inbox WHERE id=$1",[event.id],
      );
      assert.equal(finalInbox.rows[0]?.status,"PROCESSED");
      assert.equal(finalInbox.rows[0]?.attempts,2);
      const otherAccountFinal=await pool.query<{status:string;attempts:number}>(
        "SELECT status,attempts FROM avito_webhook_inbox WHERE id=$1",[otherAccountEvent.id],
      );
      assert.equal(otherAccountFinal.rows[0]?.status,"PENDING",
        "retries must remain scoped to the configured Avito account");
      assert.equal(otherAccountFinal.rows[0]?.attempts,0);
      assert.equal(clientCalls,2);

      // Exercise lease expiry and fencing against real PostgreSQL state, not
      // only the in-memory worker fake.
      const leaseEvent=normalizeAvitoWebhookEvent({
        ...rawWebhook,
        id:"synthetic-webhook-event-lease-expiry",
        payload:{type:"message",value:{
          ...rawWebhook.payload.value,
          chat_id:"synthetic-private-chat-lease-expiry",
          id:"synthetic-provider-message-lease-expiry",
        }},
      },cryptoConfig,new Date().toISOString())!;
      assert.equal(await inboxStore.accept(leaseEvent),"ACCEPTED");
      const leaseNowMs=Date.now()+1_000;
      const leaseNow=new Date(leaseNowMs).toISOString();
      const oldLeaseExpiry=new Date(leaseNowMs+1_000).toISOString();
      const [oldClaim]=await inboxStore.claimBatch({
        owner:"323e4567-e89b-42d3-a456-426614174003",
        now:leaseNow,leaseExpiresAt:oldLeaseExpiry,limit:1,avitoAccountId:accountId,
      });
      assert.equal(oldClaim?.id,leaseEvent.id);
      assert.equal(oldClaim?.attempts,1);
      const reclaimedAt=new Date(leaseNowMs+1_001).toISOString();
      const newLeaseExpiry=new Date(leaseNowMs+10_000).toISOString();
      const [newClaim]=await inboxStore.claimBatch({
        owner:"423e4567-e89b-42d3-a456-426614174004",
        now:reclaimedAt,leaseExpiresAt:newLeaseExpiry,limit:1,avitoAccountId:accountId,
      });
      assert.equal(newClaim?.id,leaseEvent.id);
      assert.equal(newClaim?.attempts,2);
      assert.equal(await inboxStore.renew({
        id:leaseEvent.id,owner:"323e4567-e89b-42d3-a456-426614174003",
        attempt:1,now:reclaimedAt,leaseExpiresAt:new Date(leaseNowMs+5_000).toISOString(),
      }),false,"expired worker must not renew a reclaimed lease");
      assert.equal(await inboxStore.complete({
        id:leaseEvent.id,owner:"323e4567-e89b-42d3-a456-426614174003",
        attempt:1,processedAt:reclaimedAt,
      }),false,"expired worker must not complete a reclaimed lease");
      assert.equal(await inboxStore.retry({
        id:leaseEvent.id,owner:"323e4567-e89b-42d3-a456-426614174003",
        attempt:1,failedAt:reclaimedAt,nextAttemptAt:new Date(leaseNowMs+6_000).toISOString(),
        errorCode:"STALE_WORKER",deadLetter:false,
      }),false,"expired worker must not retry a reclaimed lease");
      assert.equal(await inboxStore.complete({
        id:leaseEvent.id,owner:"423e4567-e89b-42d3-a456-426614174004",
        attempt:2,processedAt:reclaimedAt,
      }),true,"current lease owner must be able to complete the reclaimed event");
    } finally {
      await pool.end();
    }
  } finally {
    await admin.query('DROP DATABASE IF EXISTS "'+database+'"').catch(()=>undefined);
    await admin.end();
  }
});
