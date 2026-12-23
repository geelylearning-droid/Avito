import assert from "node:assert/strict";
import test from "node:test";
import { AvitoWebhookConversationScheduler } from "../src/application/ingestion/avito-webhook-conversation-scheduler.js";

const success={claimed:2,processed:2,retried:0,deadLettered:0,leaseLost:0};

test("webhook scheduler is inert until start and prevents overlapping batches",async()=>{
  let calls=0;
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const scheduler=new AvitoWebhookConversationScheduler({
    async processBatch(){calls++;await gate;return success;},
  },{intervalMs:10_000,batchSize:2});
  assert.equal(await scheduler.runOnce(),false);
  assert.equal(calls,0);
  scheduler.start();
  assert.equal(scheduler.status().running,true);
  assert.equal(scheduler.status().inFlight,true);
  assert.equal(await scheduler.runOnce(),false);
  assert.equal(calls,1);
  const stopping=scheduler.stop();
  assert.equal(scheduler.status().running,false);
  release();
  await stopping;
  assert.equal(scheduler.status().inFlight,false);
  assert.deepEqual(scheduler.status().lastResult,success);
  assert.equal(calls,1);
});

test("webhook scheduler stores only a bounded processor error code and can restart",async()=>{
  let calls=0;
  const scheduler=new AvitoWebhookConversationScheduler({
    async processBatch(){
      calls++;
      if(calls===1)throw new Error("private buyer message must not enter scheduler status");
      return success;
    },
  },{intervalMs:10_000});
  scheduler.start();
  await scheduler.stop();
  assert.equal(scheduler.status().lastErrorCode,"WEBHOOK_PROCESSOR_FAILED");
  assert.equal(JSON.stringify(scheduler.status()).includes("private buyer"),false);
  scheduler.start();
  await scheduler.stop();
  assert.equal(calls,2);
  assert.deepEqual(scheduler.status().lastResult,success);
});


test("webhook scheduler automatically retries after a transient database failure",async()=>{
  let calls=0;
  let resolveRecovered!:()=>void;
  const recovered=new Promise<void>(resolve=>{resolveRecovered=resolve;});
  const scheduler=new AvitoWebhookConversationScheduler({
    async processBatch(){
      calls++;
      if(calls===1)throw new Error("synthetic PostgreSQL unavailable");
      resolveRecovered();
      return success;
    },
  },{intervalMs:250,batchSize:1});
  scheduler.start();
  try {
    await Promise.race([
      recovered,
      new Promise<never>((_,reject)=>setTimeout(()=>reject(new Error("scheduler did not retry after database recovery")),2_000)),
    ]);
    assert.ok(calls>=2);
    assert.deepEqual(scheduler.status().lastResult,success);
    assert.equal(scheduler.status().lastErrorCode,undefined);
  } finally {
    await scheduler.stop();
  }
});
