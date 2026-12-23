import assert from "node:assert/strict";
import test from "node:test";
import {
  type AvitoConversationMessageRecord,
  type AvitoConversationRecord,
} from "../src/application/ingestion/avito-conversation-storage.js";
import {
  AvitoWebhookPermanentError,
  normalizeAvitoWebhookEvent,
  type AvitoWebhookCryptoConfig,
} from "../src/application/ingestion/avito-webhook-inbox.js";
import { AvitoWebhookConversationHandler } from "../src/application/ingestion/avito-webhook-conversation-handler.js";

const cryptoConfig:AvitoWebhookCryptoConfig={
  referenceHmacKey:"synthetic-avito-webhook-reference-key-at-least-32-bytes",
  encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
  encryptionKeyVersion:"test-k1",
};
const webhookPayload={
  id:"conversation-handler-event",version:"v1.1",timestamp:1790000200,
  payload:{type:"message",value:{
    chat_id:"synthetic-chat-1",chat_type:"u2i",user_id:321,author_id:9001,
    item_id:777,id:"synthetic-message-1",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"},
  }},
};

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
  async saveConversation(record:AvitoConversationRecord):Promise<void>{
    const existing=this.conversations.get(record.id);
    this.conversations.set(record.id,existing
      ? {...existing,...record,historyComplete:record.historyComplete===undefined?existing.historyComplete:record.historyComplete}
      : {...record,historyComplete:record.historyComplete??false});
  }
  async saveMessage(record:AvitoConversationMessageRecord):Promise<"INSERTED"|"ALREADY_EXISTS">{
    const key=record.conversationId+":"+record.messageRefHash;
    const existing=this.messages.get(key);
    if(existing)return "ALREADY_EXISTS";
    this.messages.set(key,record);return "INSERTED";
  }
  async listMessages(input:{conversationId:string;limit:number;offset:number}):Promise<AvitoConversationMessageRecord[]>{
    return [...this.messages.values()].filter(x=>x.conversationId===input.conversationId)
      .sort((a,b)=>Date.parse(b.occurredAt)-Date.parse(a.occurredAt))
      .slice(input.offset,input.offset+input.limit);
  }
}

function createHandler(store:MemoryConversationStore,history:unknown[],calls:Array<Record<string,unknown>>=[]){
  const event=normalizeAvitoWebhookEvent(webhookPayload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const handler=new AvitoWebhookConversationHandler({
    async chatMessages(input){calls.push(input);return history;},
  },store,{
    avitoAccountId:321,
    referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,
    encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  },{resolveListing:id=>id==="777"?"listing-777":undefined});
  return {event,handler};
}

test("webhook handler syncs only the addressed conversation and links its exact listing",async()=>{
  const store=new MemoryConversationStore();
  const calls:Array<Record<string,unknown>>=[];
  const message={id:"synthetic-message-1",direction:"in",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}};
  const {event,handler}=createHandler(store,[message],calls);
  const result=await handler.handle({metadata:event,payload:webhookPayload});
  assert.equal(result.messagesInserted,1);
  assert.equal(result.messagesReceived,1);
  assert.equal(store.conversations.size,1);
  assert.equal([...store.conversations.values()][0]?.historyComplete,false);
  assert.equal(store.messages.size,1);
  assert.equal([...store.conversations.values()][0]?.listingId,"listing-777");
  assert.equal(calls.length,1);
  assert.equal(calls[0]?.chatId,"synthetic-chat-1");
  assert.equal(calls[0]?.userId,321);
  assert.equal("personKey" in [...store.messages.values()][0]!,false);
});

test("repeated webhook delivery is idempotent and only refreshes the same conversation",async()=>{
  const store=new MemoryConversationStore();
  const history=[{id:"synthetic-message-1",direction:"in",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}}];
  const {event,handler}=createHandler(store,history);
  const first=await handler.handle({metadata:event,payload:webhookPayload});
  const second=await handler.handle({metadata:event,payload:webhookPayload});
  assert.equal(first.messagesInserted,1);
  assert.equal(second.messagesInserted,0);
  assert.equal([...store.conversations.values()][0]?.historyComplete,false);
  assert.equal(store.messages.size,1);
});

test("webhook refresh does not downgrade a conversation already verified complete by full sync",async()=>{
  const store=new MemoryConversationStore();
  const history=[{id:"synthetic-message-1",direction:"in",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}}];
  const {event,handler}=createHandler(store,history);
  await handler.handle({metadata:event,payload:webhookPayload});
  const conversation=[...store.conversations.values()][0]!;
  store.conversations.set(conversation.id,{...conversation,historyComplete:true});
  await handler.handle({metadata:event,payload:webhookPayload});
  assert.equal(store.conversations.get(conversation.id)?.historyComplete,true);
});

test("webhook handler rejects account and conversation identity mismatches",async()=>{
  const store=new MemoryConversationStore();
  const {event,handler}=createHandler(store,[]);
  await assert.rejects(()=>handler.handle({
    metadata:{...event,avitoAccountId:999},payload:webhookPayload,
  }),/account/);
  await assert.rejects(()=>handler.handle({
    metadata:{...event,conversationRefHash:"f".repeat(64)},payload:webhookPayload,
  }),/reference/);
});

test("webhook handler retries when the provider history has not exposed the event message yet",async()=>{
  const store=new MemoryConversationStore();
  const {event,handler}=createHandler(store,[]);
  await assert.rejects(()=>handler.handle({metadata:event,payload:webhookPayload}),/not yet visible/);
  assert.equal(store.messages.size,0);
  assert.equal(store.conversations.size,0);
});

test("webhook handler rejects unsupported event and chat types",async()=>{
  const store=new MemoryConversationStore();
  const {event,handler}=createHandler(store,[]);
  await assert.rejects(()=>handler.handle({
    metadata:event,payload:{payload:{type:"account",value:{chat_id:"synthetic-chat-1",user_id:321}}},
  }),/unsupported/);
  await assert.rejects(()=>handler.handle({
    metadata:event,payload:{payload:{type:"message",value:{chat_id:"synthetic-chat-1",user_id:321,chat_type:"unexpected"}}},
  }),/chat type/);
});

test("concurrent events for one conversation refresh sequentially",async()=>{
  const store=new MemoryConversationStore();
  const event=normalizeAvitoWebhookEvent(webhookPayload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const message={id:"synthetic-message-1",direction:"in",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}};
  let active=0,maxActive=0,calls=0;
  const handler=new AvitoWebhookConversationHandler({
    async chatMessages(){
      calls++;active++;maxActive=Math.max(maxActive,active);
      await new Promise(resolve=>setTimeout(resolve,20));
      active--;return [message];
    },
  },store,{
    avitoAccountId:321,
    referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,
    encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  });
  const results=await Promise.all([
    handler.handle({metadata:event,payload:webhookPayload}),
    handler.handle({metadata:event,payload:webhookPayload}),
  ]);
  assert.equal(maxActive,1);
  assert.equal(calls,2);
  assert.equal(results[0]?.messagesInserted,1);
  assert.equal(results[1]?.messagesInserted,0);
  assert.equal(store.messages.size,1);
});

test("separate handler instances share the store-level conversation lock",async()=>{
  const store=new MemoryConversationStore();
  const event=normalizeAvitoWebhookEvent(webhookPayload,cryptoConfig,"2026-12-23T10:00:00.000Z")!;
  const message={id:"synthetic-message-1",direction:"in",type:"text",created:1790000190,
    content:{text:"Synthetic buyer enquiry"}};
  let active=0,maxActive=0;
  const makeHandler=()=>new AvitoWebhookConversationHandler({
    async chatMessages(){
      active++;maxActive=Math.max(maxActive,active);
      await new Promise(resolve=>setTimeout(resolve,20));
      active--;return [message];
    },
  },store,{
    avitoAccountId:321,
    referenceHmacKey:cryptoConfig.referenceHmacKey,
    encryptionKey:cryptoConfig.encryptionKey,
    encryptionKeyVersion:cryptoConfig.encryptionKeyVersion,
  });
  const first=makeHandler(),second=makeHandler();
  await Promise.all([
    first.handle({metadata:event,payload:webhookPayload}),
    second.handle({metadata:event,payload:webhookPayload}),
  ]);
  assert.equal(maxActive,1);
  assert.equal(store.messages.size,1);
});

test("webhook event beyond Avito's maximum Messenger history offset is dead-letter eligible, not retried forever",async()=>{
  const store=new MemoryConversationStore();
  const calls:Array<Record<string,unknown>>=[];
  const page=Array.from({length:100},(_,index)=>({
    id:`history-message-${index}`,direction:"in",type:"text",created:1790000000-index,
    content:{text:"Synthetic older history message"},
  }));
  const {event,handler}=createHandler(store,page,calls);
  await assert.rejects(
    ()=>handler.handle({metadata:event,payload:webhookPayload}),
    (error:unknown)=>error instanceof AvitoWebhookPermanentError&&error.code==="WEBHOOK_HISTORY_OFFSET_LIMIT",
  );
  assert.deepEqual(calls.map(call=>call.offset),[0,100,200,300,400,500,600,700,800,900,1000]);
  assert.equal(store.conversations.size,0);
  assert.equal(store.messages.size,0);
});
