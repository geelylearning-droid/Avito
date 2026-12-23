import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";

const baseUrl=process.env.TEST_DATABASE_URL?.trim();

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

test("PostgreSQL sync lease reclaim finalizes abandoned runs and leaves active leases untouched",{
  skip:!baseUrl?"TEST_DATABASE_URL is not configured":false,
  timeout:240_000,
},async()=>{
  const parsed=new URL(baseUrl!);
  const baseDatabase=decodeURIComponent(parsed.pathname.startsWith("/")?parsed.pathname.slice(1):parsed.pathname);
  assert.match(baseDatabase,/test/i,"TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost","127.0.0.1"].includes(parsed.hostname),
    "conversation sync recovery integration test is restricted to localhost PostgreSQL");

  const database="avito_sync_recovery_"+randomUUID().replace(/-/g,"");
  const url=databaseUrl(baseUrl!,database);
  const admin=new pg.Pool({connectionString:baseUrl!,max:1});
  let pool:pg.Pool|undefined;
  try {
    await admin.query('CREATE DATABASE "'+database+'"');
    const migrated=await migrate(url);
    assert.equal(migrated.code,0,"fresh PostgreSQL migration failed:\\n"+migrated.output);
    pool=new pg.Pool({connectionString:url,max:2});
    const store=new PostgresAvitoConversationStore(pool);

    const oldOwner="123e4567-e89b-42d3-a456-426614174001";
    const newOwner="223e4567-e89b-42d3-a456-426614174002";
    const oldRunId=oldOwner;
    const now="2026-12-23T12:00:00.000Z";
    await pool.query(
      `INSERT INTO avito_conversation_sync_state(avito_account_id,lease_owner,lease_expires_at,updated_at)
       VALUES($1,$2,$3,$4)`,
      [731246,oldOwner,"2026-12-23T11:59:00.000Z","2026-12-23T11:58:00.000Z"],
    );
    await pool.query(
      `INSERT INTO avito_conversation_sync_runs(id,avito_account_id,status,started_at)
       VALUES($1,$2,'RUNNING',$3)`,
      [oldRunId,731246,"2026-12-23T11:58:00.000Z"],
    );

    const reclaimed=await store.claimSyncLease({
      avitoAccountId:731246,owner:newOwner,now,expiresAt:"2026-12-23T12:02:00.000Z",
    });
    assert.equal(reclaimed,true);
    const state=await pool.query<{lease_owner:string;lease_expires_at:string}>(
      "SELECT lease_owner,lease_expires_at::text FROM avito_conversation_sync_state WHERE avito_account_id=$1",
      [731246],
    );
    assert.equal(state.rows[0]?.lease_owner,newOwner);
    assert.equal(Date.parse(state.rows[0]!.lease_expires_at),Date.parse("2026-12-23T12:02:00.000Z"));
    const recovered=await pool.query<{status:string;error_code:string;completed_at:string}>(
      "SELECT status,error_code,completed_at::text FROM avito_conversation_sync_runs WHERE id=$1",
      [oldRunId],
    );
    assert.equal(recovered.rows[0]?.status,"FAILED");
    assert.equal(recovered.rows[0]?.error_code,"WORKER_RESTART_RECOVERY");
    assert.equal(Date.parse(recovered.rows[0]!.completed_at),Date.parse(now));

    const activeOwner="323e4567-e89b-42d3-a456-426614174003";
    await pool.query(
      `INSERT INTO avito_conversation_sync_state(avito_account_id,lease_owner,lease_expires_at,updated_at)
       VALUES($1,$2,$3,$4)`,
      [731247,activeOwner,"2026-12-23T12:05:00.000Z","2026-12-23T11:59:00.000Z"],
    );
    const activeRunId="423e4567-e89b-42d3-a456-426614174004";
    await pool.query(
      `INSERT INTO avito_conversation_sync_runs(id,avito_account_id,status,started_at)
       VALUES($1,$2,'RUNNING',$3)`,
      [activeRunId,731247,"2026-12-23T11:59:00.000Z"],
    );
    const busy=await store.claimSyncLease({
      avitoAccountId:731247,owner:"523e4567-e89b-42d3-a456-426614174005",
      now,expiresAt:"2026-12-23T12:02:00.000Z",
    });
    assert.equal(busy,false);
    const untouched=await pool.query<{status:string;completed_at:string|null}>(
      "SELECT status,completed_at::text FROM avito_conversation_sync_runs WHERE id=$1",
      [activeRunId],
    );
    assert.equal(untouched.rows[0]?.status,"RUNNING");
    assert.equal(untouched.rows[0]?.completed_at,null);
  } finally {
    await pool?.end();
    await admin.query('DROP DATABASE IF EXISTS "'+database+'"').catch(()=>undefined);
    await admin.end();
  }
});
