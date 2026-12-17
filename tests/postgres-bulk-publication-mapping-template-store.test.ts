import assert from "node:assert/strict";
import test from "node:test";
import {fingerprintBulkHeaders,type BulkFieldMappingDefinition} from "../src/application/bulk-publication/field-mapping.js";
import {
  PostgresBulkPublicationMappingTemplateStore,
  type CreateBulkMappingTemplateVersionInput,
} from "../src/infrastructure/db/postgres-bulk-publication-mapping-template-store.js";
import type {BulkBatchQueryResult} from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

class FakeClient {
  calls:Array<{sql:string;params:unknown[]}>=[];
  constructor(private readonly respond:(sql:string,params:unknown[])=>BulkBatchQueryResult=()=>({rows:[]})){}
  async query(sql:string,params:unknown[]=[]):Promise<BulkBatchQueryResult>{this.calls.push({sql,params});return this.respond(sql,params);}
  release(){}
}
class FakeDb {
  readonly client:FakeClient;
  constructor(respond:(sql:string,params:unknown[])=>BulkBatchQueryResult=()=>({rows:[]})){this.client=new FakeClient(respond);}
  async query(sql:string,params:unknown[]=[]):Promise<BulkBatchQueryResult>{return this.client.query(sql,params);}
  async connect():Promise<FakeClient>{return this.client;}
}
const owner="11111111-1111-4111-8111-111111111111";
const creator="22222222-2222-4222-8222-222222222222";
const templateKey="33333333-3333-4333-8333-333333333333";
const templateRow={
 id:"44444444-4444-4444-8444-444444444444",template_key:templateKey,template_version:1,
 name:"Экспорт агентства",source_namespace:"agency-export",header_fingerprint:"a".repeat(64),
 source_headers:["external_id","Адрес","Тип","Площадь","Цена","Статус"],
 mapping_definition:null,definition_sha256:"b".repeat(64),created_at:"2026-12-17T10:00:00.000Z",
};
function definition(headers:string[],version=1):BulkFieldMappingDefinition {
 return {templateId:templateKey,templateVersion:version,sourceNamespace:"agency-export",
  headerFingerprint:fingerprintBulkHeaders(headers),
  rules:[
   {targetField:"sourceId",sourceColumn:"external_id",transformation:{type:"trim"}},
   {targetField:"address",sourceColumn:"Адрес",transformation:{type:"normalize_whitespace"}},
   {targetField:"propertyType",sourceColumn:"Тип",transformation:{type:"trim"}},
   {targetField:"areaM2",sourceColumn:"Площадь",transformation:{type:"decimal",decimalSeparator:",",scale:2}},
   {targetField:"priceKopecks",sourceColumn:"Цена",transformation:{type:"money_kopecks",decimalSeparator:",",groupSeparator:" "}},
   {targetField:"status",sourceColumn:"Статус",transformation:{type:"enum_map",values:{"В продаже":"AVAILABLE","Продан":"SOLD"}}},
  ],requiredFields:["sourceId","address","propertyType","areaM2","priceKopecks","status"]};
}
function input(headers:string[],overrides:Partial<CreateBulkMappingTemplateVersionInput>={}):CreateBulkMappingTemplateVersionInput {
 return {ownerUserId:owner,createdByUserId:creator,templateKey,expectedLatestVersion:0,name:"Экспорт агентства",
  sourceHeaders:headers,definition:definition(headers),...overrides};
}
test("creates immutable owner-scoped version 1 under an advisory lock",async()=>{
 const db=new FakeDb(sql=>sql.includes("SELECT COALESCE(MAX(template_version)")
  ?{rows:[{latest_version:0}]}
  :sql.includes("INSERT INTO bulk_publication_mapping_templates")
   ?{rows:[{...templateRow,mapping_definition:definition(templateRow.source_headers)}]}
   :{rows:[]});
 const result=await new PostgresBulkPublicationMappingTemplateStore(db).createVersion(input(templateRow.source_headers));
 assert.equal(result.templateKey,templateKey);assert.equal(result.version,1);assert.equal(result.name,"Экспорт агентства");
 assert.equal(result.definition.templateVersion,1);
 assert.ok(db.client.calls.some(x=>x.sql.includes("pg_advisory_xact_lock")));
 assert.ok(db.client.calls.some(x=>x.sql.includes("INSERT INTO bulk_publication_mapping_templates")));
 assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});
test("rejects stale expected version and rolls back without inserting",async()=>{
 const db=new FakeDb(sql=>sql.includes("SELECT COALESCE(MAX(template_version)")?{rows:[{latest_version:2}]}:{rows:[]});
 await assert.rejects(()=>new PostgresBulkPublicationMappingTemplateStore(db).createVersion(input(templateRow.source_headers)),/version changed/);
 assert.equal(db.client.calls.some(x=>x.sql.includes("INSERT INTO bulk_publication_mapping_templates")),false);
 assert.equal(db.client.calls.at(-1)?.sql,"ROLLBACK");
});
test("rejects invalid mappings and normalized duplicate source headers before opening a transaction",async()=>{
 const db=new FakeDb(),store=new PostgresBulkPublicationMappingTemplateStore(db);
 await assert.rejects(()=>store.createVersion(input(["external_id","Адрес","адрес","Тип","Площадь","Цена","Статус"])),/duplicate normalized/);
 await assert.rejects(()=>store.createVersion(input(templateRow.source_headers,{definition:{...definition(templateRow.source_headers),rules:[]}})),/Mapping definition is invalid/);
 assert.equal(db.client.calls.length,0);
});
test("lists and fetches templates only inside the requested owner scope",async()=>{
 const db=new FakeDb(sql=>sql.includes("DISTINCT ON")
  ?{rows:[{template_key:templateKey,template_version:3,name:"Latest",source_namespace:"agency-export",header_fingerprint:"c".repeat(64),created_at:"2026-12-17T10:00:00.000Z"}]}
  :sql.includes("WHERE owner_user_id=$1::uuid AND template_key=$2")
   ?{rows:[{...templateRow,template_version:2,name:"Version 2",header_fingerprint:"d".repeat(64),mapping_definition:definition(templateRow.source_headers,2)}]}
   :{rows:[]});
 const store=new PostgresBulkPublicationMappingTemplateStore(db);
 const latest=await store.listLatest(owner,20);
 assert.equal(latest[0]?.latestVersion,3);
 assert.match(db.client.calls[0]?.sql??"",/WHERE owner_user_id=\$1::uuid/);
 const version=await store.getVersion(owner,templateKey,2);
 assert.equal(version?.version,2);
 assert.match(db.client.calls[1]?.sql??"",/owner_user_id=\$1::uuid AND template_key=\$2 AND template_version=\$3/);
});
test("rejects invalid owner, template version and oversized list limits",async()=>{
 const store=new PostgresBulkPublicationMappingTemplateStore(new FakeDb());
 await assert.rejects(()=>store.listLatest("not-a-uuid"),/valid employee UUID/);
 await assert.rejects(()=>store.listLatest(owner,101),/between 1 and 100/);
 await assert.rejects(()=>store.getVersion(owner,templateKey,0),/between 1 and 10000/);
});
