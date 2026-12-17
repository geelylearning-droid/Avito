import assert from "node:assert/strict";
import test from "node:test";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

const BATCH_ID="22222222-2222-4222-8222-222222222222";
const USER_ID="11111111-1111-4111-8111-111111111111";

test("preparation progress and item reads require an active permitted employee and current property grant",async()=>{
  const calls:Array<{sql:string;params:unknown[]}>=[];
  const db={
    async query(sql:string,params:unknown[]=[]){
      calls.push({sql,params});
      if(sql.includes("SELECT batch.id::text"))return {rows:[{
        id:BATCH_ID,preparation_status:"RUNNING",total_items:1,preparation_next_sequence:1,
      }]};
      if(sql.includes("SELECT item.preparation_status,COUNT(*)::int AS count"))return {rows:[{
        preparation_status:"GENERATED_NEEDS_REVIEW",count:1,
      }]};
      if(sql.includes("SELECT item.id::text, item.sequence_no"))return {rows:[{
        id:"33333333-3333-4333-8333-333333333333",sequence_no:1,row_number:2,
        source_id:"source-001",preparation_status:"GENERATED_NEEDS_REVIEW",
        preparation_result:{propertyId:"44444444-4444-4444-8444-444444444444"},
        preparation_issues:[],preparation_processed_at:null,
      }]};
      throw new Error("Unexpected query: "+sql.slice(0,100));
    },
  };
  const store=new PostgresBulkPublicationPreparationStore(db as any);
  const progress=await store.getProgress(BATCH_ID,USER_ID);
  assert.equal(progress?.totalItems,1);
  const items=await store.listPreparationItems({batchId:BATCH_ID,userId:USER_ID});
  assert.equal(items.length,1);
  assert.ok(calls.every(call=>call.params[0]===BATCH_ID&&call.params[1]===USER_ID));
  for(const call of calls){
    assert.match(call.sql,/content_studio_users/);
    assert.match(call.sql,/is_active=true/);
    assert.match(call.sql,/role IN \('admin','reviewer'\)/);
  }
  for(const call of calls.filter(call=>call.sql.includes("SELECT item.preparation_status")||call.sql.includes("SELECT item.id::text, item.sequence_no"))){
    assert.match(call.sql,/content_studio_property_grants/);
    assert.match(call.sql,/employee\.role='admin'/);
    assert.match(call.sql,/preparation_property_id::text/);
  }
});


test("claimed preparation rows obtain namespace only from the immutable batch snapshot",async()=>{
  const calls:Array<{sql:string;params:unknown[]}>=[];
  const client={
    async query(sql:string,params:unknown[]=[]){
      calls.push({sql,params});
      if(sql.includes("SELECT id FROM content_studio_users"))return {rows:[{id:USER_ID}]};
      if(sql.includes("SELECT id::text,status,mapping_status,total_items"))return {rows:[{
        id:BATCH_ID,status:"COMPLETED",mapping_status:"COMPLETED",total_items:1,
        preparation_status:"QUEUED",preparation_next_sequence:1,
        preparation_lease_token:null,preparation_lease_expires_at:null,lease_active:false,
      }]};
      if(sql.includes("SELECT item.id::text,item.sequence_no"))return {rows:[{
        id:"33333333-3333-4333-8333-333333333333",sequence_no:1,row_number:2,
        source_id:"source-001",action:"CREATE",status:"NEEDS_REVIEW",mapping_status:"APPLIED",
        mapped_payload:{sourceId:"source-001",propertyType:"apartment"},
        field_provenance:{},mapping_issues:[],mapping_snapshot_sha256:"a".repeat(64),
        preparation_attempts:0,source_namespace:"agency-export",snapshot_valid:true,
      }]};
      if(sql.includes("UPDATE bulk_publication_batches")&&sql.includes("RETURNING preparation_lease_expires_at"))return {rows:[{
        preparation_lease_expires_at:"2026-12-17T20:45:00.000Z",
      }]};
      return {rows:[]};
    },
    release(){},
  };
  const db={async query(){return {rows:[]};},async connect(){return client;}};
  const store=new PostgresBulkPublicationPreparationStore(db as any);
  const chunk=await store.claimNextChunk({batchId:BATCH_ID,userId:USER_ID,chunkSize:1});
  assert.equal(chunk?.items[0]?.sourceNamespace,"agency-export");
  assert.equal(chunk?.items[0]?.mappingSnapshotVerified,true);
  const claimQuery=calls.find(call=>call.sql.includes("SELECT item.id::text,item.sequence_no"));
  assert.ok(claimQuery);
  assert.match(claimQuery.sql,/bulk_publication_batch_mapping_snapshots/);
  assert.match(claimQuery.sql,/snapshot\.snapshot_sha256=item\.mapping_snapshot_sha256/);
  assert.match(claimQuery.sql,/mapping_definition->>'sourceNamespace'/);
});
