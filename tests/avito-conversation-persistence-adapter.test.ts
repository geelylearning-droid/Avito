import assert from "node:assert/strict";
import test from "node:test";
import { decryptAvitoValue, type AvitoConversationMessageRecord, type AvitoConversationRecord } from "../src/application/ingestion/avito-conversation-storage.js";
import { persistAvitoConversationPage } from "../src/application/ingestion/avito-conversation-persistence-adapter.js";

const encryptionKey=Buffer.from("0123456789abcdef0123456789abcdef","utf8");
const config={avitoAccountId:987654,referenceHmacKey:"test-reference-hmac-key-with-at-least-32-characters",encryptionKey,encryptionKeyVersion:"test-v1"};

test("persists chat and messages with encrypted identifiers and message body",async()=>{
  let conversation:AvitoConversationRecord|undefined;
  const messages:AvitoConversationMessageRecord[]=[];
  const result=await persistAvitoConversationPage({
    config,
    chat:{
      id:"provider-chat-001",created:1790000000,updated:1790000100,
      context:{type:"item",value:{id:123456,title:"Do not persist title"}},
      last_message:{created:1790000200},
    },
    messages:[{
      id:"provider-message-001",direction:"in",type:"text",created:1790000200,
      author_id:1234,content:{text:"Покупатель оставил личный номер +7 900 000-00-00"},
    }],
    store:{
      async saveConversation(value){conversation=value;},
      async saveMessage(value){messages.push(value);return "INSERTED";},
    },
  });
  assert.equal(result.insertedMessages,1);
  assert.equal(conversation?.avitoAccountId,987654);
  assert.equal(conversation?.listingExternalItemId,"123456");
  assert.equal(conversation?.chatType,"item");
  assert.notEqual(conversation?.providerChatId.ciphertext.toString("utf8"),"provider-chat-001");
  assert.equal(decryptAvitoValue(conversation!.providerChatId,encryptionKey,`avito-chat:987654:${conversation!.conversationRefHash}`),"provider-chat-001");
  assert.equal(messages.length,1);
  assert.equal(decryptAvitoValue(messages[0]!.providerMessageId,encryptionKey,`avito-message-id:${result.conversationId}:${messages[0]!.messageRefHash}`),"provider-message-001");
  assert.equal(JSON.parse(decryptAvitoValue(messages[0]!.body!,encryptionKey,`avito-message-body:${result.conversationId}:${messages[0]!.messageRefHash}`)).text,"Покупатель оставил личный номер +7 900 000-00-00");
  assert.equal(JSON.stringify(conversation).includes("Do not persist title"),false);
  assert.equal(JSON.stringify(messages).includes("provider-message-001"),false);
  assert.equal(JSON.stringify(messages).includes("author_id"),false);
});

test("reprocessing the same page retains stable conversation and message identities",async()=>{
  const conversations:string[]=[];
  const messages:string[]=[];
  const store={
    async saveConversation(value:AvitoConversationRecord){conversations.push(value.id);},
    async saveMessage(value:AvitoConversationMessageRecord){messages.push(value.id);return "ALREADY_EXISTS" as const;},
  };
  const page={
    config,store,
    chat:{id:"same-chat",created:1790000000,updated:1790000100},
    messages:[{id:"same-message",direction:"out" as const,type:"text",created:1790000200,content:{text:"same body"}}],
  };
  const first=await persistAvitoConversationPage(page);
  const second=await persistAvitoConversationPage(page);
  assert.equal(first.conversationId,second.conversationId);
  assert.equal(first.existingMessages,1);
  assert.equal(second.existingMessages,1);
  assert.equal(conversations[0],conversations[1]);
  assert.equal(messages[0],messages[1]);
});

test("rejects malformed chat or message data instead of creating partial identities",async()=>{
  const store={async saveConversation(){},async saveMessage(){return "INSERTED" as const;}};
  await assert.rejects(()=>persistAvitoConversationPage({
    config,store,chat:{id:""},messages:[],
  }),/chat ID/);
  await assert.rejects(()=>persistAvitoConversationPage({
    config,store,chat:{id:"valid-chat"},
    messages:[{id:"m1",direction:"unknown",type:"text",created:1790000200}],
  }),/direction/);
});

test("history completeness is committed only after every message has been persisted",async()=>{
  const completenessWrites:(boolean|undefined)[]=[];
  let writes=0;
  const store={
    async saveConversation(value:AvitoConversationRecord){completenessWrites.push(value.historyComplete);},
    async saveMessage(){
      writes++;
      if(writes===2)throw new Error("synthetic persistence failure");
      return "INSERTED" as const;
    },
  };
  await assert.rejects(()=>persistAvitoConversationPage({
    config,store,chat:{id:"incomplete-on-failure"},
    messages:[
      {id:"message-1",direction:"in",type:"text",created:1790000200,content:{text:"first"}},
      {id:"message-2",direction:"in",type:"text",created:1790000201,content:{text:"second"}},
    ],
    historyComplete:true,
  }),/synthetic persistence failure/);
  assert.deepEqual(completenessWrites,[false]);
});

test("successful full history persistence marks completeness after message writes",async()=>{
  const order:string[]=[];
  const store={
    async saveConversation(value:AvitoConversationRecord){order.push("conversation:"+String(value.historyComplete));},
    async saveMessage(){order.push("message");return "INSERTED" as const;},
  };
  await persistAvitoConversationPage({
    config,store,chat:{id:"complete-after-success"},
    messages:[{id:"message-1",direction:"in",type:"text",created:1790000200,content:{text:"first"}}],
    historyComplete:true,
  });
  assert.deepEqual(order,["conversation:false","message","conversation:true"]);
});

