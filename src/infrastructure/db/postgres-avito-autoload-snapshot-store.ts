import type { Pool } from "pg";
import type { AvitoAutoloadItem, AvitoAutoloadUpload } from "../../integrations/avito/read-only-api.js";

export interface AvitoAutoloadSnapshotSummary {
  id:string; accountId:number; uploadId:number; status:string|null; source:string|null;
  startedAt:string|null; capturedAt:string; totalItems:number; sections:Record<string,number>;
  events:Array<{code:number;type:string;description:string}>;
  items:Array<{adId:string;avitoId:number|null;avitoStatus:string|null;section:{slug:string;title:string};
    feedName:string|null;url:string|null;messages:Array<{code:number;title:string;description:string;type:string;updatedAt:string}>}>;
}

/** Remove URLs and credential-like values from untrusted free-form Avito strings. */
function sanitizeExternalText(value:string):string {
  return value
    .replace(/\bBearer\s+[^\s,;]+/gi,"Bearer [redacted]")
    .replace(/\b(access_token|refresh_token|client_secret|authorization|token)\b(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s&,;]+)/gi,"$1$2[redacted]")
    .replace(/\b(?:https?|ftp):\/\/[^\s"'<>]+/gi,"[URL redacted]");
}
function sanitizeExternalJson(value:unknown):unknown {
  if(typeof value==="string")return sanitizeExternalText(value);
  if(Array.isArray(value))return value.map(sanitizeExternalJson);
  if(value&&typeof value==="object"){
    return Object.fromEntries(Object.entries(value).map(([key,entry])=>[key,sanitizeExternalJson(entry)]));
  }
  return value;
}

/**
 * Persist only normalized allow-listed fields.
 * Raw payloads and feed/item URLs may contain private feed credentials.
 */
export class PostgresAvitoAutoloadSnapshotStore {
  constructor(private readonly pool:Pick<Pool,"connect"|"query">) {}

  async recordSnapshot(input:{accountId:number;upload:AvitoAutoloadUpload;items:readonly AvitoAutoloadItem[];capturedAt?:string}):Promise<{snapshotId:string;itemsSaved:number}> {
    if(!Number.isSafeInteger(input.accountId)||input.accountId<=0) throw new Error("Autoload account ID must be a positive safe integer");
    if(!Number.isSafeInteger(input.upload.uploadId)||input.upload.uploadId<=0) throw new Error("Autoload upload ID must be a positive safe integer");
    const capturedAt=input.capturedAt??new Date().toISOString();
    if(!Number.isFinite(Date.parse(capturedAt))) throw new Error("Autoload capture timestamp is invalid");
    if(input.items.length>50000) throw new Error("Autoload snapshot exceeds the 50000-item safety limit");
    const seen=new Set<string>();
    for(const item of input.items){
      if(!item.adId.trim()||item.adId.length>500||seen.has(item.adId)) throw new Error("Autoload snapshot contains an invalid or duplicate ad ID");
      seen.add(item.adId);
    }
    const client=await this.pool.connect();
    try{
      await client.query("BEGIN");
      const inserted=await client.query<{id:string}>(`INSERT INTO avito_autoload_upload_snapshots
        (account_id,upload_id,status,source,started_at,captured_at,stats,events,raw_payload)
        VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,'{}'::jsonb) RETURNING id`,
        [input.accountId,input.upload.uploadId,input.upload.status,
          input.upload.source===null?null:sanitizeExternalText(input.upload.source),input.upload.startedAt,capturedAt,
          JSON.stringify(sanitizeExternalJson(input.upload.stats)),JSON.stringify(sanitizeExternalJson(input.upload.events))]);
      const snapshotId=inserted.rows[0]?.id;
      if(!snapshotId) throw new Error("Autoload snapshot insert did not return an ID");
      if(input.items.length){
        const payload=input.items.map(item=>({ad_id:item.adId,avito_id:item.avitoId,avito_status:item.avitoStatus,
          section_slug:sanitizeExternalText(item.section.slug),section_title:sanitizeExternalText(item.section.title),
          feed_name:item.feedName===null?null:sanitizeExternalText(item.feedName),
          messages:sanitizeExternalJson(item.messages)}));
        await client.query(`INSERT INTO avito_autoload_upload_items
          (snapshot_id,ad_id,avito_id,avito_status,section_slug,section_title,feed_name,item_url,messages,raw_payload)
          SELECT $1::uuid,item.ad_id,item.avito_id,item.avito_status,item.section_slug,item.section_title,
            item.feed_name,NULL,item.messages,'{}'::jsonb
          FROM jsonb_to_recordset($2::jsonb) AS item(ad_id text,avito_id bigint,avito_status text,
            section_slug text,section_title text,feed_name text,messages jsonb)`,
          [snapshotId,JSON.stringify(payload)]);
      }
      await client.query("COMMIT");
      return {snapshotId,itemsSaved:input.items.length};
    }catch(error){
      try{await client.query("ROLLBACK");}catch{/* Preserve the original persistence error. */}
      throw error;
    }finally{client.release();}
  }

  async getLatest(accountId:number):Promise<AvitoAutoloadSnapshotSummary|null>{
    if(!Number.isSafeInteger(accountId)||accountId<=0) throw new Error("Autoload account ID must be a positive safe integer");
    const result=await this.pool.query(`SELECT id,account_id,upload_id,status,source,started_at,captured_at,events
      FROM avito_autoload_upload_snapshots WHERE account_id=$1 ORDER BY captured_at DESC,id DESC LIMIT 1`,[accountId]);
    const row=result.rows[0]; if(!row)return null;
    const itemResult=await this.pool.query(`SELECT ad_id,avito_id,avito_status,section_slug,section_title,feed_name,messages
      FROM avito_autoload_upload_items WHERE snapshot_id=$1::uuid ORDER BY ad_id ASC`,[String(row.id)]);
    const items=itemResult.rows.map(item=>({
      adId:String(item.ad_id),avitoId:item.avito_id==null?null:Number(item.avito_id),
      avitoStatus:item.avito_status==null?null:String(item.avito_status),
      section:{slug:sanitizeExternalText(String(item.section_slug)),title:sanitizeExternalText(String(item.section_title))},
      feedName:item.feed_name==null?null:sanitizeExternalText(String(item.feed_name)),url:null,
      messages:Array.isArray(item.messages)?sanitizeExternalJson(item.messages) as AvitoAutoloadSnapshotSummary["items"][number]["messages"]:[]
    }));
    const sections:Record<string,number>={}; for(const item of items)sections[item.section.slug]=(sections[item.section.slug]??0)+1;
    return {id:String(row.id),accountId:Number(row.account_id),uploadId:Number(row.upload_id),
      status:row.status==null?null:String(row.status),source:row.source==null?null:sanitizeExternalText(String(row.source)),
      startedAt:row.started_at?new Date(String(row.started_at)).toISOString():null,
      capturedAt:new Date(String(row.captured_at)).toISOString(),totalItems:items.length,sections,
      events:Array.isArray(row.events)?sanitizeExternalJson(row.events) as AvitoAutoloadSnapshotSummary["events"]:[],items};
  }
}
