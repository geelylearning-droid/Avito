import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoWebhookInboxStore } from "../src/infrastructure/db/postgres-avito-webhook-inbox-store.js";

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
