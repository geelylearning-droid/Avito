import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoWebhookInboxStore } from "../src/infrastructure/db/postgres-avito-webhook-inbox-store.js";
import { normalizeAvitoWebhookEvent } from "../src/application/ingestion/avito-webhook-inbox.js";

test("PostgreSQL webhook retry is fenced by claim attempt and unexpired lease",async()=>{
  let captured:{sql:string;values:unknown[]}|undefined;
  const store=new PostgresAvitoWebhookInboxStore({
    async query(sql:string,values?:unknown[]){
      captured={sql,values:values??[]};
      return {rows:[{id:"event"}],rowCount:1};
    },
  } as never);
  const updated=await store.retry({
    id:"event",owner:"worker-a",attempt:7,
    failedAt:"2026-12-23T10:00:00.000Z",
    nextAttemptAt:"2026-12-23T10:00:05.000Z",
    errorCode:"HANDLER_FAILED",deadLetter:false,
  });
  assert.equal(updated,true);
  assert.match(captured!.sql,/attempts=\$3/);
  assert.match(captured!.sql,/lease_expires_at >= \$4/);
  assert.deepEqual(captured!.values,[
    "event","worker-a",7,"2026-12-23T10:00:00.000Z",
    "2026-12-23T10:00:05.000Z","RETRY","HANDLER_FAILED",
  ]);
});

test("PostgreSQL webhook retry rejects stale claim attempts",async()=>{
  const store=new PostgresAvitoWebhookInboxStore({
    async query(){return {rows:[],rowCount:0};},
  } as never);
  const updated=await store.retry({
    id:"event",owner:"worker-a",attempt:6,
    failedAt:"2026-12-23T10:00:00.000Z",
    nextAttemptAt:"2026-12-23T10:00:05.000Z",
    errorCode:"HANDLER_FAILED",deadLetter:false,
  });
  assert.equal(updated,false);
});

test("PostgreSQL webhook claims are scoped to one configured Avito account",async()=>{
  let captured:{sql:string;values:unknown[]}|undefined;
  const store=new PostgresAvitoWebhookInboxStore({
    async query(sql:string,values?:unknown[]){
      captured={sql,values:values??[]};
      return {rows:[]};
    },
  } as never);
  const rows=await store.claimBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",
    now:"2026-12-23T10:00:00.000Z",
    leaseExpiresAt:"2026-12-23T10:02:00.000Z",
    limit:10,
    avitoAccountId:321,
  });
  assert.deepEqual(rows,[]);
  assert.match(captured!.sql,/avito_account_id=\$5/);
  assert.deepEqual(captured!.values,[
    "2026-12-23T10:00:00.000Z",
    "123e4567-e89b-42d3-a456-426614174000",
    10,
    "2026-12-23T10:02:00.000Z",
    321,
  ]);
});

test("PostgreSQL webhook claim rejects invalid configured Avito account IDs",async()=>{
  const store=new PostgresAvitoWebhookInboxStore({async query(){throw new Error("must not query");}} as never);
  await assert.rejects(store.claimBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",
    now:"2026-12-23T10:00:00.000Z",
    leaseExpiresAt:"2026-12-23T10:02:00.000Z",
    limit:10,
    avitoAccountId:0,
  }),/claim input is invalid/);
});

test("PostgreSQL webhook acceptance treats simultaneous primary-key and event-key conflicts as duplicate delivery",async()=>{
  const crypto={
    referenceHmacKey:"synthetic-avito-webhook-reference-key-at-least-32-bytes",
    encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
    encryptionKeyVersion:"test-k1",
  };
  const payload={
    id:"same-provider-event",version:"v1.1",timestamp:1790000200,
    payload:{type:"message",value:{chat_id:"same-chat",chat_type:"u2i",user_id:321,
      item_id:777,id:"same-message",type:"text",created:1790000190}},
  };
  const event=normalizeAvitoWebhookEvent(payload,crypto,"2026-12-23T10:00:00.000Z")!;
  const statements:string[]=[];
  let call=0;
  const store=new PostgresAvitoWebhookInboxStore({
    async query(sql:string){
      statements.push(sql);
      call++;
      if(call===1)return {rows:[],rowCount:0};
      return {rows:[{id:event.id,payload_fingerprint:event.payloadFingerprint}],rowCount:1};
    },
  } as never);

  const result=await store.accept(event);

  assert.equal(result,"DUPLICATE");
  assert.ok(statements[0]!.includes("ON CONFLICT DO NOTHING"));
  assert.equal(statements[0]!.includes("ON CONFLICT("),false);
  assert.equal(call,2);
});
