import assert from "node:assert/strict";
import test from "node:test";
import {
  type AvitoConversationMessageRecord,
  type AvitoConversationRecord,
} from "../src/application/ingestion/avito-conversation-storage.js";
import {
  AvitoWebhookInboxWorker,
  normalizeAvitoWebhookEvent,
  type AvitoWebhookInboxEvent,
  type AvitoWebhookInboxStore,
} from "../src/application/ingestion/avito-webhook-inbox.js";
import { AvitoWebhookConversationHandler } from "../src/application/ingestion/avito-webhook-conversation-handler.js";
import { AvitoWebhookConversationWorker } from "../src/application/ingestion/avito-webhook-conversation-worker.js";

const cryptoConfig={
  referenceHmacKey:"synthetic-avito-webhook-reference-key-at-least-32-bytes",
  encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
  encryptionKeyVersion:"test-k1",
};
const payload={
  id:"worker-integration-event",version:"v1.1",timestamp:1790000200,
  payload:{type:"message",value:{chat_id:"worker-chat",chat_type:"u2i",user_id:321,
    item_id:777,id:"worker-message",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}}},
};

class MemoryInbox implements AvitoWebhookInboxStore {
  events=new Map<string,AvitoWebhookInboxEvent>();
  async accept(event:AvitoWebhookInboxEvent):Promise<"ACCEPTED"|"DUPLICATE">{
    if(this.events.has(event.id))return "DUPLICATE";
    this.events.set(event.id,event);return "ACCEPTED";
  }
  async claimBatch(input:{owner:string;now:string;leaseExpiresAt:string;limit:number}):Promise<AvitoWebhookInboxEvent[]>{
    const rows=[...this.events.values()].filter(e=>
      ((e.status==="PENDING"||e.status==="RETRY")&&Date.parse(e.nextAttemptAt)<=Date.parse(input.now))||
      (e.status==="PROCESSING"&&Date.parse(e.leaseExpiresAt??"")<=Date.parse(input.now))
    ).slice(0,input.limit);
    for(const row of rows){row.status="PROCESSING";row.attempts++;row.leaseOwner=input.owner;row.leaseExpiresAt=input.leaseExpiresAt;}
    return rows.map(row=>({...row}));
  }
  async renew(input:{id:string;owner:string;attempt:number;now:string;leaseExpiresAt:string}):Promise<boolean>{
    const row=[...this.events.values()].find(e=>e.id===input.id);
    if(!row||row.status!=="PROCESSING"||row.leaseOwner!==input.owner||row.attempts!==input.attempt||
      Date.parse(row.leaseExpiresAt??"")<=Date.parse(input.now))return false;
    row.leaseExpiresAt=input.leaseExpiresAt;return true;
  }
  async complete(input:{id:string;owner:string;attempt:number;processedAt:string}):Promise<boolean>{
    const row=[...this.events.values()].find(e=>e.id===input.id);
    if(!row||row.status!=="PROCESSING"||row.leaseOwner!==input.owner||row.attempts!==input.attempt||
      Date.parse(row.leaseExpiresAt??"")<Date.parse(input.processedAt))return false;
    row.status="PROCESSED";row.processedAt=input.processedAt;delete row.leaseOwner;delete row.leaseExpiresAt;
    return true;
  }
  async retry(input:{id:string;owner:string;attempt:number;failedAt:string;nextAttemptAt:string;errorCode:string;deadLetter:boolean}):Promise<boolean>{
    const row=[...this.events.values()].find(e=>e.id===input.id);
    if(!row||row.status!=="PROCESSING"||row.leaseOwner!==input.owner||row.attempts!==input.attempt||
      Date.parse(row.leaseExpiresAt??"")<Date.parse(input.failedAt))return false;
    row.status=input.deadLetter?"DEAD_LETTER":"RETRY";row.nextAttemptAt=input.nextAttemptAt;
    row.lastErrorCode=input.errorCode;delete row.leaseOwner;delete row.leaseExpiresAt;return true;
  }
}

class MemoryConversationStore {
  conversations=new Map<string,AvitoConversationRecord>();
  messages=new Map<string,AvitoConversationMessageRecord>();
  private locks=new Map<string,Promise<void>>();
  async withConversationLock<T>(key:string,work:()=>Promise<T>):Promise<T>{
    const previous=this.locks.get(key);let release!:()=>void;
    const current=new Promise<void>(resolve=>{release=resolve;});this.locks.set(key,current);
    if(previous)await previous;
    try{return await work();}finally{release();if(this.locks.get(key)===current)this.locks.delete(key);}
  }
  async saveConversation(record:AvitoConversationRecord):Promise<void>{this.conversations.set(record.id,record);}
  async saveMessage(record:AvitoConversationMessageRecord):Promise<"INSERTED"|"ALREADY_EXISTS">{
    const key=record.conversationId+":"+record.messageRefHash;
    if(this.messages.has(key))return "ALREADY_EXISTS";
    this.messages.set(key,record);return "INSERTED";
  }
  async listMessages(input:{conversationId:string;limit:number;offset:number}):Promise<AvitoConversationMessageRecord[]>{
    return [...this.messages.values()].filter(m=>m.conversationId===input.conversationId).slice(input.offset,input.offset+input.limit);
  }
}

test("durable webhook batch worker routes decrypted events into the read-only conversation handler",async()=>{
  const inbox=new MemoryInbox();
  const event=normalizeAvitoWebhookEvent(payload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  assert.equal(await inbox.accept(event),"ACCEPTED");
  const conversations=new MemoryConversationStore();
  const handler=new AvitoWebhookConversationHandler({
    async chatMessages(input){
      assert.equal(input.chatId,"worker-chat");assert.equal(input.userId,321);
      return [{id:"worker-message",direction:"in",type:"text",created:1790000190,content:{text:"Synthetic buyer enquiry"}}];
    },
  },conversations,{
    avitoAccountId:321,referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  });
  const inboxWorker=new AvitoWebhookInboxWorker(inbox,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),
  });
  const worker=new AvitoWebhookConversationWorker(inboxWorker,handler);
  const result=await worker.processBatch({
    owner:"123e4567-e89b-42d3-a456-426614174000",limit:10,
  });
  assert.deepEqual(result,{claimed:1,processed:1,retried:0,deadLettered:0,leaseLost:0});
  assert.equal([...inbox.events.values()][0]?.status,"PROCESSED");
  assert.equal(conversations.conversations.size,1);
  assert.equal(conversations.messages.size,1);
});

test("worker crash after message persistence is recovered by lease reclaim without duplicate messages",async()=>{
  const inbox=new MemoryInbox();
  const event=normalizeAvitoWebhookEvent({...payload,id:"worker-crash-after-persist"},cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await inbox.accept(event);
  const conversations=new MemoryConversationStore();
  let providerReads=0;
  const handler=new AvitoWebhookConversationHandler({
    async chatMessages(){
      providerReads++;
      return [{id:"worker-message",direction:"in",type:"text",created:1790000190,content:{text:"Synthetic buyer enquiry"}}];
    },
  },conversations,{
    avitoAccountId:321,referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  });
  // Attempt 1 persists successfully, then the process crashes before inbox acknowledgement.
  const [firstClaim]=await inbox.claimBatch({owner:"123e4567-e89b-42d3-a456-426614174000",now:"2026-12-23T10:00:01.000Z",leaseExpiresAt:"2026-12-23T10:00:02.000Z",limit:1});
  assert.equal(firstClaim?.attempts,1);
  const firstResult=await handler.handle({metadata:firstClaim!,payload});
  assert.equal(firstResult.messagesInserted,1);
  assert.equal([...inbox.events.values()][0]?.status,"PROCESSING");
  assert.equal(conversations.messages.size,1);
  // A different process reclaims the event after lease expiry.
  const [secondClaim]=await inbox.claimBatch({owner:"223e4567-e89b-42d3-a456-426614174000",now:"2026-12-23T10:00:03.000Z",leaseExpiresAt:"2026-12-23T10:00:13.000Z",limit:1});
  assert.equal(secondClaim?.attempts,2);
  const secondResult=await handler.handle({metadata:secondClaim!,payload});
  assert.equal(secondResult.messagesInserted,0);
  assert.equal(secondResult.messagesAlreadyPresent,0); // known overlap is detected before persistence
  assert.equal(await inbox.complete({id:secondClaim!.id,owner:"223e4567-e89b-42d3-a456-426614174000",attempt:secondClaim!.attempts,processedAt:"2026-12-23T10:00:04.000Z"}),true);
  assert.equal([...inbox.events.values()][0]?.status,"PROCESSED");
  assert.equal(conversations.messages.size,1);
  assert.equal(providerReads,2);
});

test("unsupported webhook event types are dead-lettered immediately instead of retried",async()=>{
  const unsupportedPayload={...payload,id:"worker-unsupported-event",payload:{...payload.payload,type:"account"}};
  const inbox=new MemoryInbox();
  const event=normalizeAvitoWebhookEvent(unsupportedPayload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  await inbox.accept(event);
  const conversations=new MemoryConversationStore();
  const handler=new AvitoWebhookConversationHandler({
    async chatMessages(){throw new Error("unsupported events must not call Avito");},
  },conversations,{
    avitoAccountId:321,referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  });
  const inboxWorker=new AvitoWebhookInboxWorker(inbox,cryptoConfig.encryptionKey,{
    now:()=>new Date("2026-12-23T10:00:01.000Z"),
  });
  const worker=new AvitoWebhookConversationWorker(inboxWorker,handler);
  const result=await worker.processBatch({owner:"123e4567-e89b-42d3-a456-426614174000",limit:10});
  assert.deepEqual(result,{claimed:1,processed:0,retried:0,deadLettered:1,leaseLost:0});
  const saved=[...inbox.events.values()][0]!;
  assert.equal(saved.status,"DEAD_LETTER");
  assert.equal(saved.attempts,1);
  assert.equal(saved.lastErrorCode,"WEBHOOK_EVENT_UNSUPPORTED");
  assert.equal(conversations.conversations.size,0);
});
