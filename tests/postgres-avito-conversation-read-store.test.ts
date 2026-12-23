import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";

test("conversation lookup always scopes by Avito account and internal conversation ID",async()=>{
  let sql="";
  let values:unknown[]=[];
  const pool={
    query:async(statement:string,params:unknown[])=>{
      sql=statement;values=params;
      return {rows:[{
        id:"conversation-1",avito_account_id:"42",provider_chat_ref_hash:"a".repeat(64),
        provider_chat_id_ciphertext:Buffer.from("cipher"),provider_chat_id_nonce:Buffer.alloc(12),
        provider_chat_id_auth_tag:Buffer.alloc(16),provider_chat_id_key_version:"v2",history_complete:false,
        listing_id:"listing-1",listing_external_item_id:"12345",chat_type:"u2i",
        provider_created_at:null,provider_updated_at:null,last_message_at:null,
      }],rowCount:1};
    },
    connect:async()=>{throw new Error("connect must not be used by a conversation lookup");},
  };
  const store=new PostgresAvitoConversationStore(pool as never);
  const result=await store.getConversationById({avitoAccountId:42,conversationId:"conversation-1"});
  assert.match(sql,/WHERE avito_account_id=\$1 AND id=\$2/);
  assert.deepEqual(values,[42,"conversation-1"]);
  assert.equal(result?.avitoAccountId,42);
  assert.equal(result?.historyComplete,false);
  assert.equal(result?.providerChatId.keyVersion,"v2");
});

test("conversation lookup returns null when the ID belongs to another account",async()=>{
  let values:unknown[]=[];
  const pool={
    query:async(_statement:string,params:unknown[])=>{values=params;return {rows:[],rowCount:0};},
    connect:async()=>{throw new Error("connect must not be used");},
  };
  const store=new PostgresAvitoConversationStore(pool as never);
  const result=await store.getConversationById({avitoAccountId:99,conversationId:"conversation-1"});
  assert.equal(result,null);
  assert.deepEqual(values,[99,"conversation-1"]);
});

test("conversation lookup rejects invalid account or identifier before querying",async()=>{
  let queries=0;
  const pool={
    query:async()=>{queries++;return {rows:[],rowCount:0};},
    connect:async()=>{throw new Error("connect must not be used");},
  };
  const store=new PostgresAvitoConversationStore(pool as never);
  await assert.rejects(()=>store.getConversationById({avitoAccountId:0,conversationId:"conversation-1"}),/lookup identity is invalid/);
  await assert.rejects(()=>store.getConversationById({avitoAccountId:42,conversationId:""}),/lookup identity is invalid/);
  assert.equal(queries,0);
});
