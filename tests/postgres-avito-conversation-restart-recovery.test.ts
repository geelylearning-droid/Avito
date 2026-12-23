import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";

test("reclaiming an expired account sync lease finalizes abandoned RUNNING sync runs",async()=>{
  let captured:{sql:string;values:unknown[]}|undefined;
  const store=new PostgresAvitoConversationStore({
    async query(sql:string,values?:unknown[]){
      captured={sql,values:values??[]};
      return {rows:[{avito_account_id:"321"}],rowCount:1};
    },
    async connect(){throw new Error("not used");},
  } as never);
  const claimed=await store.claimSyncLease({
    avitoAccountId:321,owner:"223e4567-e89b-42d3-a456-426614174000",
    now:"2026-12-23T11:00:00.000Z",expiresAt:"2026-12-23T11:02:00.000Z",
  });
  assert.equal(claimed,true);
  assert.match(captured!.sql,/WITH claimed AS/);
  assert.match(captured!.sql,/UPDATE avito_conversation_sync_runs AS runs/);
  assert.match(captured!.sql,/runs\.status='RUNNING'/);
  assert.match(captured!.sql,/runs\.id::text<>\$2/);
  assert.match(captured!.sql,/WORKER_RESTART_RECOVERY/);
  assert.deepEqual(captured!.values,[
    321,"223e4567-e89b-42d3-a456-426614174000",
    "2026-12-23T11:00:00.000Z","2026-12-23T11:02:00.000Z",
  ]);
});

test("a busy account sync lease does not trigger orphan-run recovery",async()=>{
  let capturedSql="";
  const store=new PostgresAvitoConversationStore({
    async query(sql:string){capturedSql=sql;return {rows:[],rowCount:0};},
    async connect(){throw new Error("not used");},
  } as never);
  const claimed=await store.claimSyncLease({
    avitoAccountId:321,owner:"223e4567-e89b-42d3-a456-426614174000",
    now:"2026-12-23T11:00:00.000Z",expiresAt:"2026-12-23T11:02:00.000Z",
  });
  assert.equal(claimed,false);
  assert.match(capturedSql,/recovered AS/);
});
