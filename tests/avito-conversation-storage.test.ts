import assert from "node:assert/strict";
import test from "node:test";
import {
  decryptAvitoValue,
  encryptAvitoValue,
  fingerprintAvitoBody,
  validateAvitoConversationMessageRecord,
  validateAvitoConversationRecord,
} from "../src/application/ingestion/avito-conversation-storage.js";

const key=Buffer.from("0123456789abcdef0123456789abcdef","utf8");

test("Avito message payload encryption round-trips and uses a fresh nonce",()=>{
  const first=encryptAvitoValue("Покупатель спрашивает о планировке",key,"k1");
  const second=encryptAvitoValue("Покупатель спрашивает о планировке",key,"k1");
  assert.equal(decryptAvitoValue(first,key),"Покупатель спрашивает о планировке");
  assert.notDeepEqual(first.nonce,second.nonce);
  assert.notDeepEqual(first.ciphertext,second.ciphertext);
  assert.equal(fingerprintAvitoBody("same",key),fingerprintAvitoBody("same",key));
  assert.notEqual(fingerprintAvitoBody("same",key),fingerprintAvitoBody("different",key));
  assert.throws(()=>decryptAvitoValue(first,Buffer.alloc(32,1)));
  const bound=encryptAvitoValue("private",key,"k1","conversation:1:message:2");
  assert.equal(decryptAvitoValue(bound,key,"conversation:1:message:2"),"private");
  assert.throws(()=>decryptAvitoValue(bound,key,"conversation:other:message:2"),
    "authenticated encryption must reject ciphertext moved to another record");
});

test("conversation and message storage contracts reject invalid identities",()=>{
  const encrypted=encryptAvitoValue("provider-id",key,"k1");
  assert.throws(()=>validateAvitoConversationRecord({
    id:"c1",avitoAccountId:0,conversationRefHash:"a".repeat(64),providerChatId:encrypted,
  }),/identity/);
  assert.throws(()=>validateAvitoConversationMessageRecord({
    id:"m1",conversationId:"c1",messageRefHash:"bad",providerMessageId:encrypted,
    direction:"in",contentType:"text",occurredAt:"2026-12-23T00:00:00.000Z",
  }),/reference hash/);
  assert.throws(()=>validateAvitoConversationMessageRecord({
    id:"m1",conversationId:"c1",messageRefHash:"b".repeat(64),providerMessageId:encrypted,
    direction:"in",contentType:"text",occurredAt:"2026-12-23T00:00:00.000Z",
    body:encrypted,
  }),/fingerprint/);
});
