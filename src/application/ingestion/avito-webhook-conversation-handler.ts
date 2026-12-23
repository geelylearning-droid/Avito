import type {
  AvitoConversationStorage,
} from "./avito-conversation-storage.js";
import {
  avitoConversationReferenceHash,
  avitoConversationStorageId,
  avitoMessageReferenceHash,
  persistAvitoConversationPage,
} from "./avito-conversation-persistence-adapter.js";
import { AvitoWebhookPermanentError, type AvitoWebhookInboxEvent } from "./avito-webhook-inbox.js";

const PAGE_SIZE=100;
const MAX_OFFSET=1000;
type Row=Record<string,unknown>;

function asObject(value:unknown):Row|undefined {
  return value!==null&&typeof value==="object"&&!Array.isArray(value)?value as Row:undefined;
}

function positiveInteger(value:unknown):number|undefined {
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>0?value:undefined;
}

function providerTimestamp(value:unknown):string|undefined {
  if(value===undefined||value===null)return undefined;
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<=0) {
    throw new Error("Avito webhook message timestamp is invalid");
  }
  return new Date(value*1000).toISOString();
}

function extractMessagePage(value:unknown):unknown[] {
  if(!Array.isArray(value))throw new Error("Avito chat message response must be an array");
  return value;
}

export interface AvitoWebhookConversationClient {
  chatMessages(input:{chatId:string;limit:number;offset:number;userId:number}):Promise<unknown>;
}

export interface AvitoWebhookConversationHandlerConfig {
  avitoAccountId:number;
  referenceHmacKey:string;
  encryptionKey:Buffer;
  encryptionKeyVersion:string;
}

export interface AvitoWebhookConversationHandlerResult {
  conversationId:string;
  messagesReceived:number;
  messagesInserted:number;
  messagesAlreadyPresent:number;
}

/**
 * Converts one durable webhook delivery into an idempotent, read-only refresh
 * of exactly that conversation. No CRM/person identity or outbound action exists here.
 */
export class AvitoWebhookConversationHandler {
  private readonly conversationQueues=new Map<string,Promise<void>>();

  constructor(
    private readonly client:AvitoWebhookConversationClient,
    private readonly store:Pick<AvitoConversationStorage,"listMessages"|"saveConversation"|"saveMessage"> & {withConversationLock:<T>(key:string,work:()=>Promise<T>)=>Promise<T>},
    private readonly config:AvitoWebhookConversationHandlerConfig,
    private readonly options:{resolveListing?:(externalItemId:string)=>string|undefined}={},
  ) {}

  async handle(input:{
    metadata:Pick<AvitoWebhookInboxEvent,"avitoAccountId"|"conversationRefHash">;
    payload:unknown;
  }):Promise<AvitoWebhookConversationHandlerResult> {
    const queueKey=input.metadata.avitoAccountId+":"+input.metadata.conversationRefHash;
    const previous=this.conversationQueues.get(queueKey);
    let release!:()=>void;
    const current=new Promise<void>(resolve=>{release=resolve;});
    this.conversationQueues.set(queueKey,current);
    if(previous)await previous;
    try {
      return await this.store.withConversationLock(queueKey,()=>this.handleSerialized(input));
    } finally {
      release();
      if(this.conversationQueues.get(queueKey)===current)this.conversationQueues.delete(queueKey);
    }
  }

  private async handleSerialized(input:{
    metadata:Pick<AvitoWebhookInboxEvent,"avitoAccountId"|"conversationRefHash">;
    payload:unknown;
  }):Promise<AvitoWebhookConversationHandlerResult> {
    const envelope=asObject(input.payload);
    const payload=asObject(envelope?.payload);
    const value=asObject(payload?.value);
    if(!payload||!value||typeof value.chat_id!=="string"||!value.chat_id.trim()) {
      throw new Error("Avito webhook message payload is invalid");
    }
    if(payload.type!=="message") {
      throw new AvitoWebhookPermanentError("WEBHOOK_EVENT_UNSUPPORTED","Avito webhook event type is unsupported");
    }
    const accountId=positiveInteger(value.user_id);
    if(!accountId||accountId!==this.config.avitoAccountId||accountId!==input.metadata.avitoAccountId) {
      throw new Error("Avito webhook account does not match the configured account");
    }
    if(!Number.isSafeInteger(this.config.avitoAccountId)||this.config.avitoAccountId<=0||
        Buffer.byteLength(this.config.referenceHmacKey,"utf8")<32||
        this.config.encryptionKey.length!==32||!this.config.encryptionKeyVersion.trim()) {
      throw new Error("Avito webhook conversation handler configuration is invalid");
    }
    const chatId=value.chat_id;
    const conversationRefHash=avitoConversationReferenceHash(chatId,this.config.referenceHmacKey);
    if(conversationRefHash!==input.metadata.conversationRefHash) {
      throw new Error("Avito webhook conversation reference does not match its encrypted inbox metadata");
    }
    const chatType=value.chat_type;
    if(chatType!==undefined&&chatType!==null&&
        !["u2i","u2u","a2u"].includes(String(chatType))) {
      throw new AvitoWebhookPermanentError("WEBHOOK_CHAT_TYPE_UNSUPPORTED","Avito webhook chat type is unsupported");
    }
    const rawItemId=value.item_id;
    const itemId=positiveInteger(rawItemId);
    if(rawItemId!==undefined&&rawItemId!==null&&!itemId) {
      throw new Error("Avito webhook listing identifier is invalid");
    }
    const targetMessageId=value.id;
    if(targetMessageId!==undefined&&(typeof targetMessageId!=="string"||!targetMessageId.trim())) {
      throw new Error("Avito webhook message identifier is invalid");
    }
    const messageCreated=providerTimestamp(value.created);
    const conversationId=avitoConversationStorageId(accountId,conversationRefHash);
    const knownMessages=await this.store.listMessages({conversationId,limit:100,offset:0});
    const knownHashes=new Set(knownMessages.map(message=>message.messageRefHash));
    const targetHash=typeof targetMessageId==="string"
      ? avitoMessageReferenceHash(conversationRefHash,targetMessageId,this.config.referenceHmacKey)
      : undefined;
    let targetFound=!targetHash||knownHashes.has(targetHash);
    let messagesReceived=0;
    let paginationLimitReached=false;
    const newMessages:unknown[]=[];

    for(let offset=0;offset<=MAX_OFFSET;offset+=PAGE_SIZE) {
      const page=extractMessagePage(await this.client.chatMessages({
        chatId,limit:PAGE_SIZE,offset,userId:accountId,
      }));
      messagesReceived+=page.length;
      // The pinned MCP contract caps offset at 1000; a full final page means older rows are unreachable.
      if(offset===MAX_OFFSET&&page.length===PAGE_SIZE)paginationLimitReached=true;
      let overlapFound=false;
      for(const rawMessage of page) {
        const message=asObject(rawMessage);
        const providerMessageId=typeof message?.id==="string"&&message.id.trim()?message.id:undefined;
        if(providerMessageId) {
          const messageHash=avitoMessageReferenceHash(conversationRefHash,providerMessageId,this.config.referenceHmacKey);
          if(knownHashes.has(messageHash)) {
            if(targetFound) { overlapFound=true;break; }
            // An out-of-order webhook can refer to an older message than the
            // latest saved overlap. Skip known rows but keep looking for its ID.
            continue;
          }
          if(providerMessageId===targetMessageId)targetFound=true;
        }
        newMessages.push(rawMessage);
      }
      if(overlapFound||targetFound||page.length<PAGE_SIZE)break;
    }

    if(!targetFound) {
      if(paginationLimitReached) {
        throw new AvitoWebhookPermanentError(
          "WEBHOOK_HISTORY_OFFSET_LIMIT",
          "Avito webhook message is older than the maximum readable Messenger history offset",
        );
      }
      throw new Error("Avito webhook message is not yet visible in the read-only chat history");
    }

    const chat={
      id:chatId,
      context:{type:typeof chatType==="string"?chatType:"unknown",value:itemId?{id:itemId}:{}},
      ...(messageCreated?{last_message:{created:value.created as number}}:{}),
    };
    const externalItemId=itemId?String(itemId):undefined;
    const listingId=externalItemId?this.options.resolveListing?.(externalItemId):undefined;
    const persisted=await persistAvitoConversationPage({
      store:this.store,
      config:{
        avitoAccountId:accountId,
        referenceHmacKey:this.config.referenceHmacKey,
        encryptionKey:this.config.encryptionKey,
        encryptionKeyVersion:this.config.encryptionKeyVersion,
      },
      chat,
      messages:newMessages,
      ...(externalItemId?{listing:{externalItemId,...(listingId?{listingId}:{})}}:{}),
    });
    return {
      conversationId:persisted.conversationId,
      messagesReceived,
      messagesInserted:persisted.insertedMessages,
      messagesAlreadyPresent:persisted.existingMessages,
    };
  }
}
