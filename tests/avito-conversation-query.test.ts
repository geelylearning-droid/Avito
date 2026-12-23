import assert from "node:assert/strict";
import test from "node:test";
import { readAvitoConversationPage } from "../src/application/ingestion/avito-conversation-query.js";
import { encryptAvitoValue, type AvitoConversationRecord, type AvitoConversationMessageRecord } from "../src/application/ingestion/avito-conversation-storage.js";
import type { AvitoConversationReadStore } from "../src/application/ingestion/avito-conversation-query.js";

const activeKey=Buffer.alloc(32,2);
const historicalKey=Buffer.alloc(32,1);
const conversationId="conversation-internal-1";
const messageHash="a".repeat(64);

function fixtureStore(accountId=42): AvitoConversationReadStore {
  const conversation:AvitoConversationRecord={
    id:conversationId,avitoAccountId:accountId,conversationRefHash:"b".repeat(64),
    providerChatId:encryptAvitoValue("private-chat-id",activeKey,"v2"),
    listingId:"listing-1",listingExternalItemId:"12345",chatType:"u2i",
    providerCreatedAt:"2026-12-20T10:00:00.000Z",providerUpdatedAt:"2026-12-21T10:00:00.000Z",
    historyComplete:false,
  };
  const body=encryptAvitoValue(
    JSON.stringify({text:"Здравствуйте, квартира ещё доступна?"}),
    historicalKey,"v1",`avito-message-body:${conversationId}:${messageHash}`,
  );
  const message:AvitoConversationMessageRecord={
    id:"message-internal-1",conversationId,messageRefHash:messageHash,
    providerMessageId:encryptAvitoValue("private-message-id",activeKey,"v2"),
    direction:"in",contentType:"text",occurredAt:"2026-12-21T10:00:00.000Z",
    body,bodyFingerprint:"c".repeat(64),safeMetadata:{},
  };
  return {
    getConversationById:async input=>input.avitoAccountId===accountId&&input.conversationId===conversationId?conversation:null,
    listMessages:async input=>input.conversationId===conversationId?[message]:[],
  };
}

test("conversation read is account-scoped and decrypts with retained historical key",async()=>{
  let lookup:{avitoAccountId:number;conversationId:string}|undefined;
  const store=fixtureStore();
  const wrapped:AvitoConversationReadStore={
    getConversationById:async input=>{lookup=input;return store.getConversationById(input);},
    listMessages:input=>store.listMessages(input),
  };
  const result=await readAvitoConversationPage({
    store:wrapped,avitoAccountId:42,conversationId,
    encryptionKey:activeKey,encryptionKeyVersion:"v2",
    encryptionKeys:new Map([["v2",activeKey],["v1",historicalKey]]),
  });
  assert.deepEqual(lookup,{avitoAccountId:42,conversationId});
  assert.equal(result?.conversation.historyComplete,false);
  assert.equal(result?.conversation.listingExternalItemId,"12345");
  assert.deepEqual(result?.messages[0]?.content,{text:"Здравствуйте, квартира ещё доступна?"});
  const serialized=JSON.stringify(result);
  assert.equal(serialized.includes("private-chat-id"),false);
  assert.equal(serialized.includes("private-message-id"),false);
  assert.equal(serialized.includes("conversationRefHash"),false);
});

test("conversation read returns not found for a different account without reading messages",async()=>{
  let messageReads=0;
  const store=fixtureStore();
  const guarded:AvitoConversationReadStore={
    getConversationById:input=>store.getConversationById({...input,avitoAccountId:99}),
    listMessages:async input=>{messageReads++;return store.listMessages(input);},
  };
  const result=await readAvitoConversationPage({
    store:guarded,avitoAccountId:99,conversationId,
    encryptionKey:activeKey,encryptionKeyVersion:"v2",
  });
  assert.equal(result,null);
  assert.equal(messageReads,0);
});

test("conversation read fails closed when a historical encryption key is unavailable",async()=>{
  await assert.rejects(()=>readAvitoConversationPage({
    store:fixtureStore(),avitoAccountId:42,conversationId,
    encryptionKey:activeKey,encryptionKeyVersion:"v2",
  }),/unavailable encryption key version/);
});

test("conversation read rejects invalid account and pagination",async()=>{
  await assert.rejects(()=>readAvitoConversationPage({
    store:fixtureStore(),avitoAccountId:0,conversationId,
    encryptionKey:activeKey,encryptionKeyVersion:"v2",
  }),/account or identifier is invalid/);
  await assert.rejects(()=>readAvitoConversationPage({
    store:fixtureStore(),avitoAccountId:42,conversationId,
    encryptionKey:activeKey,encryptionKeyVersion:"v2",limit:101,
  }),/pagination is invalid/);
});
