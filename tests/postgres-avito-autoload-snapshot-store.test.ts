import assert from "node:assert/strict";
import test from "node:test";
import {PostgresAvitoAutoloadSnapshotStore} from "../src/infrastructure/db/postgres-avito-autoload-snapshot-store.js";
import type {AvitoAutoloadItem,AvitoAutoloadUpload} from "../src/integrations/avito/read-only-api.js";
const secretUrl="https://example.test/private-token.xml?access_token=secret";
const upload:AvitoAutoloadUpload={uploadId:12345,stats:{count:1,slug:"sections_stats",title:"Processed",sections:[]},
 events:[{code:600,type:"warning",description:"Warning https://private.test/feed?token=event-secret"}],feedUrls:[{name:"feed",url:secretUrl}],
 source:"OpenAPI",startedAt:"2026-12-24T08:00:00Z",status:"success_warning",raw:{feed_url:secretUrl,access_token:"secret"}};
const item:AvitoAutoloadItem={adId:"passport-1:lot-101",avitoId:null,avitoStatus:null,
 section:{slug:"error_params",title:"Ошибки параметров"},
 messages:[{code:4012,title:"Нет цены",description:"Поле price обязательно; Authorization: Bearer message-secret; access_token=inline-secret; https://private.test/feed.xml",type:"error",updatedAt:"2026-12-24T08:01:00Z"}],
 avitoDateEnd:null,feedName:"feed https://private.test?token=feed-secret",url:secretUrl,raw:{ad_id:"passport-1:lot-101",url:secretUrl,authorization:"Bearer secret"}};

test("Autoload snapshot persists normalized diagnostics without URLs or embedded credentials",async()=>{
 const calls:Array<{sql:string;params:unknown[]}>=[];let released=false;
 const store=new PostgresAvitoAutoloadSnapshotStore({
  async query(sql:string,params:unknown[]=[]){calls.push({sql,params});return {rows:[]};},
  async connect(){return {async query(sql:string,params:unknown[]=[]){calls.push({sql,params});
   if(sql.includes("INSERT INTO avito_autoload_upload_snapshots"))return {rows:[{id:"11111111-1111-4111-8111-111111111111"}]};
   return {rows:[]};},release(){released=true;}};}
 } as never);
 const result=await store.recordSnapshot({accountId:77,upload,items:[item],capturedAt:"2026-12-24T08:02:00Z"});
 assert.deepEqual(result,{snapshotId:"11111111-1111-4111-8111-111111111111",itemsSaved:1});
 assert.equal(calls[0]?.sql,"BEGIN");assert.match(calls[1]!.sql,/INSERT INTO avito_autoload_upload_snapshots/);
 assert.equal(calls[1]!.params.length,8);assert.match(calls[2]!.sql,/'{}'::jsonb/);
 const persisted=JSON.stringify(calls.map(x=>x.params));
 for(const secret of ["private-token","access_token","event-secret","message-secret","inline-secret","feed-secret","Bearer secret","https://"])assert.equal(persisted.includes(secret),false,secret);
 assert.match(persisted,/\[redacted\]/);assert.equal(calls.at(-1)?.sql,"COMMIT");assert.equal(released,true);
});

test("Autoload snapshot rolls back if item persistence fails",async()=>{
 const calls:string[]=[];let released=false;
 const store=new PostgresAvitoAutoloadSnapshotStore({async query(){return {rows:[]};},
  async connect(){return {async query(sql:string){calls.push(sql);if(sql.includes("INSERT INTO avito_autoload_upload_snapshots"))return {rows:[{id:"11111111-1111-4111-8111-111111111111"}]};
   if(sql.includes("INSERT INTO avito_autoload_upload_items"))throw new Error("write failed");return {rows:[]};},release(){released=true;}};}
 } as never);
 await assert.rejects(()=>store.recordSnapshot({accountId:77,upload,items:[item]}),/write failed/);
 assert.equal(calls.at(-1),"ROLLBACK");assert.equal(released,true);
});

test("Autoload read model is account-scoped and sanitizes legacy diagnostics",async()=>{
 const calls:Array<{sql:string;params:unknown[]}>=[];let itemQuery="";
 const store=new PostgresAvitoAutoloadSnapshotStore({async connect(){throw new Error("not used");},
  async query(sql:string,params:unknown[]=[]){calls.push({sql,params});
   if(sql.includes("FROM avito_autoload_upload_snapshots"))return {rows:[{id:"11111111-1111-4111-8111-111111111111",account_id:"77",upload_id:"12345",
    status:"success_warning",source:"OpenAPI https://private.test?token=legacy-source",started_at:"2026-12-24T08:00:00Z",captured_at:"2026-12-24T08:02:00Z",events:upload.events}]};
   if(sql.includes("FROM avito_autoload_upload_items")){itemQuery=sql;return {rows:[{ad_id:item.adId,avito_id:null,avito_status:null,section_slug:item.section.slug,
    section_title:item.section.title,feed_name:"feed",item_url:secretUrl,messages:item.messages}]};}throw new Error("unexpected query");}
 } as never);
 const result=await store.getLatest(77);assert.equal(calls[0]?.params[0],77);assert.equal(result?.totalItems,1);
 assert.deepEqual(result?.sections,{error_params:1});assert.equal(result?.items[0]?.messages[0]?.code,4012);
 assert.equal(result?.items[0]?.url,null);assert.doesNotMatch(itemQuery,/item_url/);
 const serialized=JSON.stringify(result);
 for(const secret of ["private-token","legacy-source","message-secret","inline-secret","https://","Bearer message-secret"])assert.equal(serialized.includes(secret),false,secret);
 assert.match(serialized,/\[redacted\]/);
});

test("Autoload snapshot rejects invalid and duplicate lot identities before connecting",async()=>{
 let connected=false;const store=new PostgresAvitoAutoloadSnapshotStore({async query(){return {rows:[]};},
  async connect(){connected=true;throw new Error("unexpected");}} as never);
 await assert.rejects(()=>store.recordSnapshot({accountId:0,upload,items:[item]}),/account ID/);
 await assert.rejects(()=>store.recordSnapshot({accountId:77,upload,items:[item,item]}),/duplicate ad ID/);
 assert.equal(connected,false);
});
