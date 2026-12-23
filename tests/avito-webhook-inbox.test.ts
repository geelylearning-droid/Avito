import assert from "node:assert/strict";
import test from "node:test";
import { hashAvitoConversationReference } from "../src/application/content/lead-magnet-delivery-evidence.js";
import {
  AvitoWebhookInboxWorker,
  decryptAvitoWebhookPayload,
  normalizeAvitoWebhookEvent,
  webhookRetryPlan,
  type AvitoWebhookInboxEvent,
  type AvitoWebhookInboxStore,
} from "../src/application/ingestion/avito-webhook-inbox.js";

const cryptoConfig={
  referenceHmacKey:"synthetic-avito-webhook-reference-key-at-least-32-bytes",
  encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
  encryptionKeyVersion:"test-k1",
};
const payload={
  id:"webhook-event-001",version:"v1.1",timestamp:1790000200,
  payload:{type:"message",value:{
    chat_id:"private-chat-id",author_id:9001,user_id:321,item_id:777,
    type:"text",id:"private-message-id",created:1790000190,
    content:{text:"Buyer phone +7 900 000-00-00"},
  }},
};

class MemoryWebhookInbox implements AvitoWebhookInboxStore {
  events=new Map<string,AvitoWebhookInboxEvent>();
  renewals=0;
  claimedAccountId:number|undefined;
  async accept(event:AvitoWebhookInboxEvent):Promise<"ACCEPTED"|"DUPLICATE"> {
    const key=event.avitoAccountId+":"+event.eventRefHash;
    const existing=this.events.get(key);
    if(existing){
      if(existing.id!==event.id||existing.payloadFingerprint!==event.payloadFingerprint) throw new Error("event identity conflict");
      return "DUPLICATE";
    }
    this.events.set(key,event);
    return "ACCEPTED";
  }
  async claimBatch(input:{owner:string;now:string;leaseExpiresAt:string;limit:number;avitoAccountId?:number}):Promise<AvitoWebhookInboxEvent[]> {
    this.claimedAccountId=input.avitoAccountId;
    const ready=[...this.events.values()].filter(e=>
      (input.avitoAccountId===undefined||e.avitoAccountId===input.avitoAccountId)&&
      (e.status==="PENDING"||e.status==="RETRY")&&Date.parse(e.nextAttemptAt)<=Date.parse(input.now)
    ).slice(0,input.limit);
    for(const event of ready){
      event.status="PROCESSING";event.attempts++;event.leaseOwner=input.owner;event.leaseExpiresAt=input.leaseExpiresAt;
    }
    return ready;
  }
  async renew(input:{id:string;owner:string;attempt:number;now:string;leaseExpiresAt:string}):Promise<boolean>{
    this.renewals++;
    const event=[...this.events.values()].find(e=>e.id===input.id);
    if(!event||event.status!=="PROCESSING"||event.leaseOwner!==input.owner||event.attempts!==input.attempt||
      Date.parse(event.leaseExpiresAt??"")<=Date.parse(input.now))return false;
    event.leaseExpiresAt=input.leaseExpiresAt;return true;
  }
  async complete(input:{id:string;owner:string;attempt:number;processedAt:string}):Promise<boolean>{
    const event=[...this.events.values()].find(e=>e.id===input.id);
    if(!event||event.status!=="PROCESSING"||event.leaseOwner!==input.owner||event.attempts!==input.attempt) return false;
    event.status="PROCESSED";event.processedAt=input.processedAt;delete event.leaseOwner;delete event.leaseExpiresAt;
    return true;
  }
  async retry(input:{id:string;owner:string;attempt:number;failedAt:string;nextAttemptAt:string;errorCode:string;deadLetter:boolean}):Promise<boolean>{
    const event=[...this.events.values()].find(e=>e.id===input.id);
    if(!event||event.status!=="PROCESSING"||event.leaseOwner!==input.owner||event.attempts!==input.attempt||
      Date.parse(event.leaseExpiresAt??"")<Date.parse(input.failedAt)) return false;
    event.status=input.deadLetter?"DEAD_LETTER":"RETRY";event.nextAttemptAt=input.nextAttemptAt;
    event.lastErrorCode=input.errorCode;delete event.leaseOwner;delete event.leaseExpiresAt;
    return true;
  }
}

test("Avito webhook normalization encrypts the original envelope and exposes only safe metadata",()=>{
  const event=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  assert.equal(event.avitoAccountId,321);
  assert.equal(event.payloadType,"message");
  assert.equal(event.messageType,"text");
  assert.equal(event.externalItemId,"777");
  assert.equal(event.conversationRefHash,hashAvitoConversationReference("private-chat-id",cryptoConfig.referenceHmacKey));
  assert.equal(event.eventRefHash.length,64);
  assert.equal(event.providerEventAt,"2026-09-21T14:16:40.000Z");
  assert.equal(event.messageCreatedAt,"2026-09-21T14:16:30.000Z");
  const serialized=JSON.stringify(event);
  assert.equal(serialized.includes("private-chat-id"),false);
  assert.equal(serialized.includes("private-message-id"),false);
  assert.equal(serialized.includes("+7 900"),false);
  assert.deepEqual(decryptAvitoWebhookPayload(event,cryptoConfig.encryptionKey),payload);
  assert.throws(()=>decryptAvitoWebhookPayload(event,Buffer.alloc(32,7)));
});

test("Avito webhook event identity is stable across JSON key order and detects event-ID payload conflicts",async()=>{
  const first=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const reordered={
    payload:{value:{content:{text:"Buyer phone +7 900 000-00-00"},created:1790000190,id:"private-message-id",
      type:"text",item_id:777,user_id:321,author_id:9001,chat_id:"private-chat-id"},type:"message"},
    timestamp:1790000200,version:"v1.1",id:"webhook-event-001",
  };
  const second=normalizeAvitoWebhookEvent(reordered,cryptoConfig,"2026-12-23T10:01:00.000Z")!;
  assert.equal(first.eventRefHash,second.eventRefHash);
  assert.equal(first.payloadFingerprint,second.payloadFingerprint);
  const inbox=new MemoryWebhookInbox();
  assert.equal(await inbox.accept(first),"ACCEPTED");
  assert.equal(await inbox.accept(second),"DUPLICATE");
  const conflict=normalizeAvitoWebhookEvent({...payload,payload:{...payload.payload,value:{...payload.payload.value,content:{text:"changed"}}}},cryptoConfig)!;
  assert.equal(first.eventRefHash,conflict.eventRefHash);
  assert.notEqual(first.payloadFingerprint,conflict.payloadFingerprint);
});

test("empty Avito webhook registration probe is acknowledged without creating an inbox event",()=>{
  assert.equal(normalizeAvitoWebhookEvent({},cryptoConfig),null);
  assert.throws(()=>normalizeAvitoWebhookEvent({version:"v1.1"},cryptoConfig),/payload/);
});

test("webhook normalization rejects malformed account, chat, timestamps and oversized payloads",()=>{
  assert.throws(()=>normalizeAvitoWebhookEvent({...payload,payload:{...payload.payload,value:{...payload.payload.value,user_id:"321"}}},cryptoConfig),/account identifier/);
  assert.throws(()=>normalizeAvitoWebhookEvent({...payload,payload:{...payload.payload,value:{...payload.payload.value,chat_id:" "}}},cryptoConfig),/chat identifier/);
  assert.throws(()=>normalizeAvitoWebhookEvent({...payload,timestamp:-1},cryptoConfig),/timestamp/);
  assert.throws(()=>normalizeAvitoWebhookEvent({...payload,payload:{...payload.payload,value:{...payload.payload.value,content:{text:"x".repeat(1_000_100)}}}},cryptoConfig),/1 MB/);
});

test("webhook retry uses bounded exponential backoff and eventually dead-letters",()=>{
  const now="2026-12-23T10:00:00.000Z";
  assert.deepEqual(webhookRetryPlan({attempts:1,now}),{
    status:"RETRY",nextAttemptAt:"2026-12-23T10:00:05.000Z",
  });
  assert.deepEqual(webhookRetryPlan({attempts:3,now}),{
    status:"RETRY",nextAttemptAt:"2026-12-23T10:00:20.000Z",
  });
  assert.equal(webhookRetryPlan({attempts:8,now}).status,"DEAD_LETTER");
});

test("webhook worker decrypts and processes accepted events, then acknowledges the lease",async()=>{
  const store=new MemoryWebhookInbox();
  const event=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  assert.equal(await store.accept(event),"ACCEPTED");
  const worker=new AvitoWebhookInboxWorker(store,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),avitoAccountId:321,
  });
  let seen:unknown;
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
    async handle(input){seen=input.payload;},
  });
  assert.deepEqual(seen,payload);
  assert.equal(store.claimedAccountId,321);
  assert.deepEqual(result,{claimed:1,processed:1,retried:0,deadLettered:0,leaseLost:0});
  assert.equal([...store.events.values()][0]?.status,"PROCESSED");
});

test("webhook worker never claims another Avito account's events",async()=>{
  const store=new MemoryWebhookInbox();
  const own=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const otherPayload={...payload,id:"webhook-other-account",payload:{...payload.payload,value:{...payload.payload.value,user_id:654}}};
  const other=normalizeAvitoWebhookEvent(otherPayload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await store.accept(own);await store.accept(other);
  const worker=new AvitoWebhookInboxWorker(store,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),avitoAccountId:321,
  });
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
    async handle(){},
  });
  assert.deepEqual(result,{claimed:1,processed:1,retried:0,deadLettered:0,leaseLost:0});
  assert.equal(store.events.get("321:"+own.eventRefHash)?.status,"PROCESSED");
  assert.equal(store.events.get("654:"+other.eventRefHash)?.status,"PENDING");
});

test("webhook worker moves exhausted events to dead letter",async()=>{
  const store=new MemoryWebhookInbox();
  const event=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await store.accept(event);
  const worker=new AvitoWebhookInboxWorker(store,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),maxAttempts:1,
  });
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
    async handle(){throw new Error("synthetic handler failure");},
  });
  assert.equal(result.deadLettered,1);
  assert.equal([...store.events.values()][0]?.status,"DEAD_LETTER");
});

test("webhook worker renews long-running event leases and respects bounded concurrency",async()=>{
  const store=new MemoryWebhookInbox();
  const first=normalizeAvitoWebhookEvent({...payload,id:"webhook-lease-1"},cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const second=normalizeAvitoWebhookEvent({...payload,id:"webhook-lease-2"},cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await store.accept(first);await store.accept(second);
  const worker=new AvitoWebhookInboxWorker(store,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),leaseMs:1_000,concurrency:1,
  });
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
    async handle(){await new Promise(resolve=>setTimeout(resolve,1_200));},
  });
  assert.equal(result.claimed,1);
  assert.equal(result.processed,1);
  assert.ok(store.renewals>=1);
  assert.equal([...store.events.values()].filter(e=>e.status==="PENDING").length,1);
  assert.equal([...store.events.values()].filter(e=>e.status==="PROCESSED").length,1);
});

test("webhook worker retries handler failures without persisting exception text or PII",async()=>{
  const store=new MemoryWebhookInbox();
  const event=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await store.accept(event);
  const worker=new AvitoWebhookInboxWorker(store,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),
  });
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
    async handle(){throw new Error("buyer phone +7 900 000-00-00 must not be stored");},
  });
  assert.deepEqual(result,{claimed:1,processed:0,retried:1,deadLettered:0,leaseLost:0});
  const saved=[...store.events.values()][0]!;
  assert.equal(saved.status,"RETRY");
  assert.equal(saved.lastErrorCode,"WEBHOOK_HANDLER_FAILED");
  assert.equal(JSON.stringify(saved).includes("+7 900"),false);
});

test("stale worker attempt cannot renew, complete, or retry a reclaimed event",async()=>{
  const store=new MemoryWebhookInbox();
  const event=normalizeAvitoWebhookEvent({...payload,id:"webhook-fencing"},cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await store.accept(event);
  const [first]=await store.claimBatch({owner:"123e4567-e89b-42d3-a456-426614174000",now:"2026-12-23T10:00:01.000Z",leaseExpiresAt:"2026-12-23T10:00:02.000Z",limit:1});
  assert.equal(first?.attempts,1);
  // Simulate lease expiry and reclamation by another worker. The attempt counter
  // is the fencing generation even if a worker process ID is reused.
  const current=[...store.events.values()][0]!;
  current.attempts=2;current.leaseOwner="223e4567-e89b-42d3-a456-426614174000";
  current.leaseExpiresAt="2026-12-23T10:01:00.000Z";current.status="PROCESSING";
  assert.equal(await store.renew({id:event.id,owner:"123e4567-e89b-42d3-a456-426614174000",attempt:1,now:"2026-12-23T10:00:03.000Z",leaseExpiresAt:"2026-12-23T10:00:10.000Z"}),false);
  assert.equal(await store.complete({id:event.id,owner:"123e4567-e89b-42d3-a456-426614174000",attempt:1,processedAt:"2026-12-23T10:00:03.000Z"}),false);
  assert.equal(await store.retry({id:event.id,owner:"123e4567-e89b-42d3-a456-426614174000",attempt:1,failedAt:"2026-12-23T10:00:03.000Z",nextAttemptAt:"2026-12-23T10:00:08.000Z",errorCode:"STALE_WORKER",deadLetter:false}),false);
  assert.equal(current.status,"PROCESSING");
  assert.equal(current.attempts,2);
  assert.equal(current.leaseOwner,"223e4567-e89b-42d3-a456-426614174000");
});
