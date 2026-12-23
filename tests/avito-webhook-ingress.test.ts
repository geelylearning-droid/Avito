import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import {
  assertAvitoWebhookSecretStrength,
  handleAvitoWebhookIngress,
  avitoWebhookSecretsMatch,
  type AvitoWebhookIngressConfig,
} from "../src/integrations/avito/webhook-ingress.js";
import {
  type AvitoWebhookInboxEvent,
  type AvitoWebhookInboxStore,
} from "../src/application/ingestion/avito-webhook-inbox.js";

const secret="synthetic-avito-webhook-path-secret-at-least-32-bytes";
const payload={
  id:"ingress-event-1",version:"v1.1",timestamp:1790000200,
  payload:{type:"message",value:{chat_id:"private-chat",user_id:321,author_id:99,item_id:777,
    type:"text",id:"private-message",created:1790000190,content:{text:"private body"}}},
};
const config:AvitoWebhookIngressConfig={
  secret,path:"/avito/webhook",
  crypto:{
    referenceHmacKey:"synthetic-avito-webhook-reference-key-at-least-32-bytes",
    encryptionKey:Buffer.from("0123456789abcdef0123456789abcdef","utf8"),
    encryptionKeyVersion:"test-k1",
  },
};

class Inbox implements AvitoWebhookInboxStore {
  events:AvitoWebhookInboxEvent[]=[];
  fail=false;
  delayMs=0;
  async accept(event:AvitoWebhookInboxEvent):Promise<"ACCEPTED"|"DUPLICATE">{
    if(this.delayMs) await new Promise(resolve=>setTimeout(resolve,this.delayMs));
    if(this.fail) throw new Error("database unavailable");
    const existing=this.events.find(x=>x.eventRefHash===event.eventRefHash);
    if(existing) return "DUPLICATE";
    this.events.push(event);return "ACCEPTED";
  }
  async claimBatch():Promise<AvitoWebhookInboxEvent[]>{return [];}
  async renew():Promise<boolean>{return false;}
  async complete():Promise<boolean>{return false;}
  async retry():Promise<boolean>{return false;}
}

async function withServer(
  handler:(req:Parameters<typeof handleAvitoWebhookIngress>[0],res:Parameters<typeof handleAvitoWebhookIngress>[1])=>Promise<boolean>,
  run:(url:string)=>Promise<void>,
):Promise<void>{
  const server=createServer((req,res)=>{
    void handler(req,res).then(handled=>{
      if(!handled&&!res.writableEnded){res.writeHead(404);res.end("not found");}
    }).catch(()=>{if(!res.writableEnded){res.writeHead(500);res.end();}});
  });
  await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
  const address=server.address() as AddressInfo;
  try{await run(`http://127.0.0.1:${address.port}`);}
  finally{await new Promise<void>(resolve=>server.close(()=>resolve()));}
}

function post(url:string,path:string,body:string):Promise<{status:number;body:string}>{
  return new Promise((resolve,reject)=>{
    const target=new URL(path,url);
    const req=request(target,{method:"POST",headers:{"content-type":"application/json","content-length":Buffer.byteLength(body)}},res=>{
      const chunks:Buffer[]=[];res.on("data",chunk=>chunks.push(Buffer.from(chunk)));
      res.on("end",()=>resolve({status:res.statusCode??0,body:Buffer.concat(chunks).toString("utf8")}));
    });
    req.on("error",reject);req.end(body);
  });
}

test("Avito webhook route secret must contain at least 32 UTF-8 bytes",()=>{
  assert.doesNotThrow(()=>assertAvitoWebhookSecretStrength(secret));
  assert.throws(()=>assertAvitoWebhookSecretStrength("too-short-secret"),/at least 32 UTF-8 bytes/);
});

test("Avito webhook path secret comparison accepts only exact configured secret",()=>{
  assert.equal(avitoWebhookSecretsMatch(secret,secret),true);
  assert.equal(avitoWebhookSecretsMatch(secret+"x",secret),false);
  assert.equal(avitoWebhookSecretsMatch("",secret),false);
});

test("valid webhook is durably accepted before HTTP 200 and duplicate deliveries are idempotent",async()=>{
  const inbox=new Inbox();
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,config,inbox),async url=>{
    const body=JSON.stringify(payload);
    const first=await post(url,"/avito/webhook/"+secret,body);
    const second=await post(url,"/avito/webhook/"+secret,body);
    assert.equal(first.status,200);assert.equal(second.status,200);
    assert.equal(inbox.events.length,1);
    assert.equal(inbox.events[0]?.avitoAccountId,321);
  });
});

test("oversized webhook body is bounded and never reaches the durable inbox",async()=>{
  const inbox=new Inbox();
  const boundedConfig={...config,maxBodyBytes:64};
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,boundedConfig,inbox),async url=>{
    const oversizedBody=JSON.stringify(payload)+" ".repeat(256);
    const response=await post(url,"/avito/webhook/"+secret,oversizedBody);
    assert.equal(response.status,200);
    assert.deepEqual(JSON.parse(response.body),{ok:true});
    assert.equal(inbox.events.length,0,"oversized payload must never be persisted");
  });
});

test("invalid secret is acknowledged uniformly and never reaches durable inbox",async()=>{
  const inbox=new Inbox();
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,config,inbox),async url=>{
    const response=await post(url,"/avito/webhook/not-the-secret",JSON.stringify(payload));
    assert.equal(response.status,200);
    assert.deepEqual(JSON.parse(response.body),{ok:true});
    assert.equal(inbox.events.length,0);
  });
});

test("empty registration verification ping returns 200 without queueing",async()=>{
  const inbox=new Inbox();
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,config,inbox),async url=>{
    const response=await post(url,"/avito/webhook/"+secret,"{}");
    assert.equal(response.status,200);
    assert.equal(inbox.events.length,0);
  });
});

test("database failure is not acknowledged as accepted",async()=>{
  const inbox=new Inbox();inbox.fail=true;
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,config,inbox),async url=>{
    const response=await post(url,"/avito/webhook/"+secret,JSON.stringify(payload));
    assert.equal(response.status,503);
    assert.deepEqual(JSON.parse(response.body),{ok:false});
  });
});

test("unrelated paths are left to the host application",async()=>{
  const inbox=new Inbox();
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,config,inbox),async url=>{
    const response=await post(url,"/other/path","{}");
    assert.equal(response.status,404);
    assert.equal(inbox.events.length,0);
  });
});


test("slow durable inbox write returns 503 before the configured acknowledgement deadline",async()=>{
  const inbox=new Inbox();inbox.delayMs=80;
  const boundedConfig={...config,persistenceDeadlineMs:20};
  await withServer(async(req,res)=>handleAvitoWebhookIngress(req,res,boundedConfig,inbox),async url=>{
    const response=await post(url,"/avito/webhook/"+secret,JSON.stringify(payload));
    assert.equal(response.status,503);
    assert.deepEqual(JSON.parse(response.body),{ok:false});
  });
});
