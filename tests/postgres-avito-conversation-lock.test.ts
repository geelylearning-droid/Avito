import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";

test("PostgreSQL conversation lock holds one session through work and releases it",async()=>{
  const statements:string[]=[];let released=0;
  const client={
    async query(sql:string){statements.push(sql);return {rows:[],rowCount:1};},
    release(){released++;},
  };
  const store=new PostgresAvitoConversationStore({
    async query(){return {rows:[],rowCount:0};},
    async connect(){return client as never;},
  } as never);
  const result=await store.withConversationLock("321:abc",async()=>{
    assert.equal(statements.length,1);
    assert.match(statements[0]!,/pg_advisory_lock/);
    return "locked";
  });
  assert.equal(result,"locked");
  assert.match(statements[1]!,/pg_advisory_unlock/);
  assert.equal(released,1);
});

test("PostgreSQL conversation lock is released when the refresh fails",async()=>{
  const statements:string[]=[];let released=0;
  const client={
    async query(sql:string){statements.push(sql);return {rows:[],rowCount:1};},
    release(){released++;},
  };
  const store=new PostgresAvitoConversationStore({
    async query(){return {rows:[],rowCount:0};},
    async connect(){return client as never;},
  } as never);
  await assert.rejects(()=>store.withConversationLock("321:abc",async()=>{throw new Error("synthetic failure");}),/synthetic failure/);
  assert.equal(statements.length,2);
  assert.match(statements[1]!,/pg_advisory_unlock/);
  assert.equal(released,1);
});

test("PostgreSQL conversation lock rejects empty and oversized keys before checkout",async()=>{
  let connects=0;
  const store=new PostgresAvitoConversationStore({
    async query(){return {rows:[],rowCount:0};},
    async connect(){connects++;return {async query(){return {rows:[],rowCount:1};},release(){}} as never;},
  } as never);
  await assert.rejects(()=>store.withConversationLock(" ",async()=>{}),/lock key/);
  await assert.rejects(()=>store.withConversationLock("x".repeat(513),async()=>{}),/lock key/);
  assert.equal(connects,0);
});

test("uncertain PostgreSQL unlock destroys the checked-out session",async()=>{
  let releasedWithError:Error|undefined;let calls=0;
  const store=new PostgresAvitoConversationStore({
    async query(){return {rows:[],rowCount:0};},
    async connect(){return {
      async query(){calls++;if(calls===2)throw new Error("synthetic unlock failure");return {rows:[],rowCount:1};},
      release(error?:Error){releasedWithError=error;},
    } as never;},
  } as never);
  await assert.rejects(()=>store.withConversationLock("321:abc",async()=>{}),/unlock failure/);
  assert.equal(calls,2);
  assert.match(releasedWithError?.message??"",/unlock failure/);
});
