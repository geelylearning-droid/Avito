import assert from "node:assert/strict";
import test from "node:test";
import { readAvitoConversationMessages } from "../src/application/ingestion/avito-conversation-reader.js";
import { encryptAvitoValue, type AvitoConversationMessageRecord, type AvitoConversationRecord } from "../src/application/ingestion/avito-conversation-storage.js";

const key=Buffer.from("0123456789abcdef0123456789abcdef","utf8");
const conversation:AvitoConversationRecord={
  id:"conversation-1",avitoAccountId:321,conversationRefHash:"a".repeat(64),
  providerChatId:encryptAvitoValue("private-chat-id",key,"v1","chat-aad"),
};
const message:AvitoConversationMessageRecord={
  id:"message-1",conversationId:conversation.id,messageRefHash:"b".repeat(64),
  providerMessageId:encryptAvitoValue("private-message-id",key,"v1","message-id-aad"),
  direction:"in",contentType:"text",occurredAt:"2026-12-23T10:00:00.000Z",
  body:encryptAvitoValue(JSON.stringify({text:"Synthetic buyer message"}),key,"v1",
    "avito-message-body:conversation-1:"+ "b".repeat(64)),
  bodyFingerprint:"c".repeat(64),
};

test("reads persisted encrypted messages after a fresh runtime loads the same key version",async()=>{
  const freshRuntimeKey=Buffer.from(key);
  const rows=await readAvitoConversationMessages(
    {async listMessages(){return [message];}},
    {conversation,encryptionKey:freshRuntimeKey,encryptionKeyVersion:"v1"},
  );
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0]?.content,{text:"Synthetic buyer message"});
  assert.equal(rows[0]?.direction,"in");
});

test("refuses to decrypt stored message bodies with a different configured key version",async()=>{
  await assert.rejects(
    readAvitoConversationMessages(
      {async listMessages(){return [message];}},
      {conversation,encryptionKey:key,encryptionKeyVersion:"v2"},
    ),
    /unavailable encryption key version/,
  );
});


test("decrypts historical message versions through the retained keyring", async () => {
  const historicalKey = Buffer.from("abcdef0123456789abcdef0123456789", "utf8");
  const historicalMessage = {
    ...message,
    body: encryptAvitoValue(JSON.stringify({ text: "Encrypted before key rotation" }), historicalKey, "v1",
      "avito-message-body:conversation-1:" + "b".repeat(64)),
  };
  const rows = await readAvitoConversationMessages(
    { async listMessages() { return [historicalMessage]; } },
    { conversation, encryptionKey: key, encryptionKeyVersion: "v2", encryptionKeys: new Map([["v1", historicalKey], ["v2", key]]) },
  );
  assert.deepEqual(rows[0]?.content, { text: "Encrypted before key rotation" });
});

test("does not fall back to the active key when a stored historical key version is unavailable", async () => {
  await assert.rejects(
    readAvitoConversationMessages(
      { async listMessages() { return [message]; } },
      { conversation, encryptionKey: key, encryptionKeyVersion: "v2", encryptionKeys: new Map([["v2", key]]) },
    ),
    /unavailable encryption key version/,
  );
});
