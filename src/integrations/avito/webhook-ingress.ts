import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  normalizeAvitoWebhookEvent,
  type AvitoWebhookCryptoConfig,
  type AvitoWebhookInboxStore,
} from "../../application/ingestion/avito-webhook-inbox.js";

export function assertAvitoWebhookSecretStrength(secret:string):void {
  if(Buffer.byteLength(secret,"utf8")<32) {
    throw new Error("AVITO_WEBHOOK_SECRET must contain at least 32 UTF-8 bytes");
  }
}

export interface AvitoWebhookIngressConfig {
  secret: string;
  path: string;
  crypto: AvitoWebhookCryptoConfig;
  maxBodyBytes?: number;
  bodyDeadlineMs?: number;
  persistenceDeadlineMs?: number;
}

export function avitoWebhookSecretsMatch(provided: string, expected: string): boolean {
  const providedHash=createHash("sha256").update(provided,"utf8").digest();
  const expectedHash=createHash("sha256").update(expected,"utf8").digest();
  return timingSafeEqual(providedHash,expectedHash);
}

function sendJson(res:ServerResponse,status:number,value:unknown):void {
  if(res.headersSent||res.destroyed||res.writableEnded) return;
  res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
  res.end(JSON.stringify(value));
}

async function uniformOk(res:ServerResponse,startedAt:number,status=200):Promise<void> {
  const remaining=15-(Date.now()-startedAt);
  if(remaining>0) await new Promise(resolve=>setTimeout(resolve,remaining));
  sendJson(res,status,status===200?{ok:true}:{ok:false});
}

async function readBoundedBody(
  req:IncomingMessage,maxBytes:number,deadlineMs:number,
):Promise<{body?:Buffer;tooLarge:boolean;timedOut:boolean}> {
  return new Promise(resolve=>{
    const chunks:Buffer[]=[];
    let total=0,tooLarge=false,settled=false;
    const finish=(result:{body?:Buffer;tooLarge:boolean;timedOut:boolean})=>{
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      req.off("data",onData);req.off("end",onEnd);req.off("aborted",onAborted);req.off("error",onError);
      resolve(result);
    };
    const onData=(chunk:Buffer)=>{
      total+=chunk.length;
      if(total>maxBytes){tooLarge=true;chunks.length=0;return;}
      if(!tooLarge)chunks.push(chunk);
    };
    const onEnd=()=>finish({...(tooLarge?{}:{body:Buffer.concat(chunks,total)}),tooLarge,timedOut:false});
    const onAborted=()=>finish({tooLarge,timedOut:false});
    const onError=()=>finish({tooLarge,timedOut:false});
    const timer=setTimeout(()=>finish({tooLarge,timedOut:true}),deadlineMs);
    req.on("data",onData);req.once("end",onEnd);req.once("aborted",onAborted);req.once("error",onError);
    if(req.readableEnded) onEnd();
  });
}

/**
 * Handles only the configured Avito webhook path. The path secret is an
 * application-level shared-secret guard; Avito's public webhook contract does
 * not document a signature header or callback authentication scheme.
 * A valid delivery is acknowledged only after the encrypted inbox commit.
 * The handler keeps the total response budget below Avito's documented 2s timeout.
 */
export async function handleAvitoWebhookIngress(
  req:IncomingMessage,
  res:ServerResponse,
  config:AvitoWebhookIngressConfig,
  store:AvitoWebhookInboxStore,
):Promise<boolean> {
  assertAvitoWebhookSecretStrength(config.secret);
  const prefix=config.path.replace(/\/+$/,"");
  const rawPath=(req.url??"").split("?",1)[0]??"";
  if(rawPath!==prefix&&!rawPath.startsWith(prefix+"/")) return false;
  if(req.method!=="POST") { sendJson(res,404,{error:"not found"}); return true; }
  const candidateSegment=rawPath.slice(prefix.length+1);
  let provided="";
  try {
    if(candidateSegment&&!candidateSegment.includes("/")) provided=decodeURIComponent(candidateSegment);
  } catch { provided=""; }
  const secretValid=avitoWebhookSecretsMatch(provided,config.secret);
  const startedAt=Date.now();
  const responseBudgetMs=1_750;
  const bodyBudgetMs=Math.min(config.bodyDeadlineMs??750,Math.max(1,responseBudgetMs-(Date.now()-startedAt)));
  const bodyResult=await readBoundedBody(req,config.maxBodyBytes??1_000_000,bodyBudgetMs);
  if(bodyResult.timedOut) res.once("finish",()=>{if(!req.complete&&!req.destroyed)req.destroy();});
  if(!secretValid||bodyResult.tooLarge||bodyResult.timedOut||!bodyResult.body) {
    await uniformOk(res,startedAt);
    return true;
  }
  let raw:unknown;
  try { raw=JSON.parse(bodyResult.body.toString("utf8")) as unknown; }
  catch { await uniformOk(res,startedAt); return true; }
  try {
    const event=normalizeAvitoWebhookEvent(raw,config.crypto);
    if(event) {
      const remainingMs=Math.min(config.persistenceDeadlineMs??1_000,responseBudgetMs-(Date.now()-startedAt));
      if(remainingMs<=0) throw new Error("Avito webhook acknowledgement deadline exceeded");
      let timeout:ReturnType<typeof setTimeout>|undefined;
      const persistence=store.accept(event);
      const deadline=new Promise<never>((_,reject)=>{
        timeout=setTimeout(()=>reject(new Error("Avito webhook persistence deadline exceeded")),remainingMs);
        timeout.unref();
      });
      try { await Promise.race([persistence,deadline]); }
      finally { if(timeout) clearTimeout(timeout); }
    }
    await uniformOk(res,startedAt);
  } catch {
    // A durable-commit failure must not be acknowledged as accepted.
    // Avito's public callback docs do not specify delivery retry semantics;
    // scheduled read-only reconciliation is the recovery fallback.
    await uniformOk(res,startedAt,503);
  }
  return true;
}
