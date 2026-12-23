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
function deferred():{promise:Promise<void>;resolve:()=>void} {
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {promise,resolve};
}
function delay(ms:number):Promise<void> {
  return new Promise(resolve=>setTimeout(resolve,ms));
}

test("PostgreSQL conversation advisory locks serialize one chat across worker instances and allow different chats in parallel",{
  skip:!baseUrl?"TEST_DATABASE_URL is not configured":false,
  timeout:240_000,
},async()=>{
  const parsed=new URL(baseUrl!);
  const baseDatabase=decodeURIComponent(parsed.pathname.replace(/^\//,""));
  assert.match(baseDatabase,/test/i,"TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost","127.0.0.1"].includes(parsed.hostname),
    "conversation lock integration test is restricted to localhost PostgreSQL");
  const database="avito_conversation_lock_"+randomUUID().replace(/-/g,"");
  const url=databaseUrl(baseUrl!,database);
  const admin=new pg.Pool({connectionString:baseUrl!,max:1});
  let poolA:pg.Pool|undefined;
  let poolB:pg.Pool|undefined;
  try {
    await admin.query('CREATE DATABASE "'+database+'"');
    const migrated=await migrate(url);
    assert.equal(migrated.code,0,"fresh PostgreSQL migration failed:\\n"+migrated.output);
    poolA=new pg.Pool({connectionString:url,max:2});
    poolB=new pg.Pool({connectionString:url,max:2});
    const storeA=new PostgresAvitoConversationStore(poolA);
    const storeB=new PostgresAvitoConversationStore(poolB);

    const firstEntered=deferred();
    const releaseFirst=deferred();
    const secondEntered=deferred();
    const order:string[]=[];
    let active=0;
    let maxActive=0;
    const first=storeA.withConversationLock("731246:chat-same",async()=>{
      active++;maxActive=Math.max(maxActive,active);order.push("first-enter");
      firstEntered.resolve();
      try { await releaseFirst.promise; }
      finally { active--;order.push("first-exit"); }
    });
    await firstEntered.promise;
    const second=storeB.withConversationLock("731246:chat-same",async()=>{
      active++;maxActive=Math.max(maxActive,active);order.push("second-enter");
      secondEntered.resolve();
      active--;order.push("second-exit");
    });
    const enteredTooEarly=await Promise.race([
      secondEntered.promise.then(()=>true),
      delay(150).then(()=>false),
    ]);
    assert.equal(enteredTooEarly,false,"second worker must wait for the first worker's session lock");
    releaseFirst.resolve();
    await Promise.all([first,second]);
    assert.deepEqual(order,["first-enter","first-exit","second-enter","second-exit"]);
    assert.equal(maxActive,1,"same conversation must never be processed concurrently");

    const bothEntered=deferred();
    const releaseParallel=deferred();
    let parallelEntered=0;
    const parallelWork=async()=>storeA.withConversationLock(
      "731246:chat-"+randomUUID(),
      async()=>{
        parallelEntered++;
        if(parallelEntered===2)bothEntered.resolve();
        await releaseParallel.promise;
      },
    );
    const parallelA=parallelWork();
    const parallelB=parallelWork();
    try {
      await Promise.race([
        bothEntered.promise,
        delay(2_000).then(()=>{throw new Error("different conversations were unexpectedly serialized");}),
      ]);
      assert.equal(parallelEntered,2);
    } finally {
      releaseParallel.resolve();
      await Promise.all([parallelA,parallelB]);
    }
  } finally {
    await poolA?.end();
    await poolB?.end();
    await admin.query('DROP DATABASE IF EXISTS "'+database+'"').catch(()=>undefined);
    await admin.end();
  }
});
