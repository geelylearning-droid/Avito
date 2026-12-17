import assert from "node:assert/strict";
import test from "node:test";
import {
  PostgresBulkPublicationBatchStore,
  type BulkBatchQueryResult,
} from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

class FakeClient {
  readonly calls:Array<{sql:string;params:unknown[]}>=[];
  constructor(private readonly respond:(sql:string,params:unknown[])=>BulkBatchQueryResult=()=>({rows:[]})) {}
  async query(sql:string,params:unknown[]=[]):Promise<BulkBatchQueryResult> {
    this.calls.push({sql,params});
    return this.respond(sql,params);
  }
  release() {}
}
class FakeDb {
  readonly client:FakeClient;
  constructor(respond:(sql:string,params:unknown[])=>BulkBatchQueryResult=()=>({rows:[]})) {
    this.client=new FakeClient(respond);
  }
  async query(sql:string,params:unknown[]=[]):Promise<BulkBatchQueryResult> {
    return this.client.query(sql,params);
  }
  async connect():Promise<FakeClient> { return this.client; }
}
const userId="11111111-1111-4111-8111-111111111111";
const batchId="22222222-2222-4222-8222-222222222222";
const itemId="33333333-3333-4333-8333-333333333333";
const leaseToken="44444444-4444-4444-8444-444444444444";
const items=[{
  rowNumber:2,sourceId:"object-001",contentHash:"b".repeat(64),action:"CREATE" as const,
  issues:[],values:{source_id:"object-001",title:"Квартира"},
}];
function createInput(overrides:Record<string,unknown>={}) {
  return {
    createdByUserId:userId,idempotencyKey:"bulk-import-2026-01",
    sourceFileName:"/tmp/inventory.csv",sourceFormat:"CSV" as const,
    sourceSha256:"c".repeat(64),batchFingerprint:"a".repeat(64),items,...overrides,
  };
}

test("creates an owner-bound batch and inserts row payloads in bounded recordset chunks",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[{id:batchId,status:"IMPORTED",total_items:1}]}
    :{rows:[],rowCount:1});
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.createBatch(createInput());
  assert.deepEqual(result,{
    batchId,created:true,status:"IMPORTED",totalItems:1,
    actionCounts:{CREATE:1,UPDATE_CANDIDATE:0,NOOP:0,CONFLICT:0},
  });
  assert.equal(db.client.calls[0]?.sql,"BEGIN");
  const batchInsert=db.client.calls.find(x=>x.sql.includes("INSERT INTO bulk_publication_batches"));
  assert.ok(batchInsert);
  assert.match(batchInsert.sql,/created_by_user_id/);
  const itemInsert=db.client.calls.find(x=>x.sql.includes("jsonb_to_recordset"));
  assert.ok(itemInsert);
  assert.equal(itemInsert.params[1] && JSON.parse(String(itemInsert.params[1])).length,1);
  assert.match(db.client.calls.find(x=>x.sql.includes("BATCH_IMPORTED"))?.sql ?? "",/bulk_publication_batch_events/);
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("idempotent retry returns existing batch and rejects a different source fingerprint",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[]}
    :sql.includes("SELECT id::text, status, total_items, source_format")
      ?{rows:[{id:batchId,status:"QUEUED",total_items:1,source_format:"CSV",
        batch_fingerprint:"a".repeat(64),source_sha256:"c".repeat(64)}]}
      :{rows:[]});
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.createBatch(createInput());
  assert.equal(result.batchId,batchId);
  assert.equal(result.created,false);
  assert.equal(result.status,"QUEUED");
  await assert.rejects(()=>store.createBatch(createInput({batchFingerprint:"d".repeat(64)})),
    /different source batch/);
});

test("item pagination joins through an owner-scoped batch",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INNER JOIN bulk_publication_batches")
    ?{rows:[{id:itemId,sequence_no:1,row_number:2,source_id:"object-001",
      content_hash:"b".repeat(64),action:"CREATE",status:"NEEDS_REVIEW",
      value_payload:{source_id:"object-001"},issues:[],attempts:1,
      mapping_status:"APPLIED",mapped_payload:{sourceId:"object-001",address:"Main 1"},
      field_provenance:{sourceId:{sourceColumn:"external_id",rawValue:"object-001",transformation:"trim",templateVersion:1}},
      mapping_issues:[],mapping_snapshot_sha256:"d".repeat(64)}]}
    :{rows:[]});
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.listItems({batchId,userId,afterSequence:0,limit:10});
  assert.equal(result.length,1);
  assert.equal(result[0]?.mappingStatus,"APPLIED");
  assert.deepEqual(result[0]?.mappedFields,{sourceId:"object-001",address:"Main 1"});
  const sourceIdProvenance=result[0]?.fieldProvenance?.sourceId as Record<string,unknown>|undefined;
  assert.equal(sourceIdProvenance?.sourceColumn,"external_id");
  assert.equal(result[0]?.mappingSnapshotSha256,"d".repeat(64));
  const query=db.client.calls[0];
  assert.match(query?.sql ?? "",/INNER JOIN bulk_publication_batches/);
  assert.match(query?.sql ?? "",/batch.created_by_user_id=\$2::uuid/);
});


test("batch detail returns mapping stage state and row-level mapping counts",async()=>{
  const db=new FakeDb((sql)=>{
    if(sql.includes("SELECT * FROM bulk_publication_batches")){
      return {rows:[{
        id:batchId,status:"COMPLETED",source_file_name:"inventory.csv",source_format:"CSV",
        total_items:9000,next_sequence:9001,chunk_size:250,
        action_counts:{CREATE:9000,UPDATE_CANDIDATE:0,NOOP:0,CONFLICT:0},
        mapping_status:"RUNNING",mapping_next_sequence:2501,
        created_at:"2026-12-17T10:00:00.000Z",updated_at:"2026-12-17T10:10:00.000Z",
      }]};
    }
    if(sql.includes("GROUP BY status"))return {rows:[
      {status:"NEEDS_REVIEW",count:9000},
    ]};
    if(sql.includes("GROUP BY mapping_status"))return {rows:[
      {mapping_status:"APPLIED",count:2500},
      {mapping_status:"PENDING",count:6500},
    ]};
    return {rows:[]};
  });
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.getBatch(batchId,userId);
  assert.ok(result);
  assert.equal(result.mappingStatus,"RUNNING");
  assert.equal(result.mappingNextSequence,2501);
  assert.deepEqual(result.mappingCounts,{APPLIED:2500,PENDING:6500});
  assert.equal(db.client.calls.length,3);
  assert.match(db.client.calls[2]?.sql??"",/WHERE batch_id=\$1::uuid/);
});

test("claim uses the persisted cursor, bounded chunk size and database-clock lease",async()=>{
  const db=new FakeDb((sql)=> {
    if(sql.includes("SELECT id::text, status, total_items")) return {rows:[{
      id:batchId,status:"QUEUED",total_items:1,next_sequence:1,lease_token:null,
      lease_expires_at:null,chunk_size:100,lease_active:false,
    }]};
    if(sql.includes("SELECT id::text, sequence_no")) return {rows:[{
      id:itemId,sequence_no:1,row_number:2,source_id:"object-001",content_hash:"b".repeat(64),
      action:"CREATE",status:"PENDING",value_payload:{source_id:"object-001"},issues:[],attempts:0,
    }]};
    if(sql.includes("RETURNING lease_expires_at")) return {rows:[{lease_expires_at:"2026-12-17T10:05:00.000Z"}]};
    return {rows:[],rowCount:1};
  });
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.claimNextChunk({batchId,userId});
  assert.ok(result);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0]?.status,"PROCESSING");
  const pending=db.client.calls.find(x=>x.sql.includes("sequence_no >= $2"));
  assert.equal(pending?.params[2],100);
  assert.match(pending?.sql ?? "",/FOR UPDATE$/);
  assert.match(db.client.calls.find(x=>x.sql.includes("SELECT id::text, status, total_items"))?.sql ?? "",/FOR UPDATE$/);
  assert.match(db.client.calls.find(x=>x.sql.includes("lease_expires_at=now()+"))?.sql ?? "",/interval '1 second'/);
});

test("a live lease prevents a second worker from claiming the same batch",async()=>{
  const db=new FakeDb((sql)=>sql.includes("SELECT id::text, status, total_items")
    ?{rows:[{id:batchId,status:"RUNNING",total_items:1,next_sequence:1,lease_token:leaseToken,
      lease_expires_at:"2026-12-17T10:05:00.000Z",chunk_size:100,lease_active:true}]}
    :{rows:[]});
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.claimNextChunk({batchId,userId});
  assert.equal(result,undefined);
  assert.equal(db.client.calls.some(x=>x.sql.includes("sequence_no >= $2")),false);
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("chunk completion requires every and only item from the active lease",async()=>{
  const db=new FakeDb((sql)=> {
    if(sql.includes("SELECT id::text, total_items")) return {rows:[{id:batchId,total_items:1}]};
    if(sql.includes("SELECT id::text FROM bulk_publication_batch_items")) return {rows:[{id:itemId}]};
    if(sql.includes("SELECT MIN(sequence_no)")) return {rows:[{next_sequence:null,remaining:0}]};
    return {rows:[],rowCount:1};
  });
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.completeChunk({
    batchId,userId,leaseToken,
    results:[{itemId,status:"READY"}],
  });
  assert.deepEqual(result,{completedItems:1,nextSequence:2,batchStatus:"COMPLETED"});
  assert.match(db.client.calls.find(x=>x.sql.includes("lease_expires_at>now()"))?.sql ?? "",/status='RUNNING'/);
  assert.ok(db.client.calls.some(x=>x.sql.includes("ITEM_COMPLETED")));
  assert.ok(db.client.calls.some(x=>x.sql.includes("BATCH_COMPLETED")));
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("pause returns claimed rows to PENDING in the same transaction",async()=>{
  const db=new FakeDb((sql)=> {
    if(sql.includes("SELECT status, lease_token::text")) return {rows:[{status:"RUNNING",lease_token:leaseToken}]};
    return {rows:[],rowCount:1};
  });
  const store=new PostgresBulkPublicationBatchStore(db);
  assert.equal(await store.pauseBatch(batchId,userId),true);
  const reset=db.client.calls.find(x=>x.sql.includes("SET status='PENDING'"));
  assert.ok(reset);
  assert.match(reset.sql,/claim_token=\$2::uuid/);
  assert.ok(db.client.calls.some(x=>x.sql.includes("BATCH_PAUSED")));
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("invalid identity, hash and chunk limits fail before opening a transaction",async()=>{
  const db=new FakeDb();
  const store=new PostgresBulkPublicationBatchStore(db);
  await assert.rejects(()=>store.createBatch(createInput({createdByUserId:"not-a-uuid"})),/valid employee UUID/);
  await assert.rejects(()=>store.createBatch(createInput({sourceSha256:"bad"})),/SHA-256/);
  await assert.rejects(()=>store.createBatch(createInput({chunkSize:999})),/between 1 and 250/);
  assert.equal(db.client.calls.length,0);
});


test("runnable batch scan is bounded and returns only queued or expired-lease jobs",async()=>{
  const db=new FakeDb((sql)=>sql.includes("SELECT id::text AS batch_id")
    ?{rows:[{batch_id:batchId,user_id:userId}]}
    :{rows:[]});
  const store=new PostgresBulkPublicationBatchStore(db);
  const result=await store.listRunnableBatches(7);
  assert.deepEqual(result,[{batchId,userId}]);
  assert.match(db.client.calls[0]?.sql ?? "",/status IN \('QUEUED','RUNNING'\)/);
  assert.match(db.client.calls[0]?.sql ?? "",/lease_expires_at <= now\(\)/);
  assert.equal(db.client.calls[0]?.params[0],7);
  await assert.rejects(()=>store.listRunnableBatches(51),/between 1 and 50/);
});

test("persists original source headers and rejects duplicate normalized headers",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[{id:batchId,status:"IMPORTED",total_items:1}]}
    :{rows:[],rowCount:1});
  const store=new PostgresBulkPublicationBatchStore(db);
  await store.createBatch(createInput({sourceHeaders:["external_id","Адрес","Цена"]}));
  const insert=db.client.calls.find(x=>x.sql.includes("INSERT INTO bulk_publication_batches"));
  assert.ok(insert);
  assert.match(insert.sql,/source_headers, source_header_fingerprint/);
  assert.deepEqual(JSON.parse(String(insert.params[9])),["external_id","Адрес","Цена"]);
  assert.match(String(insert.params[10]),/^[0-9a-f]{64}$/);
  const duplicateDb=new FakeDb();
  await assert.rejects(()=>new PostgresBulkPublicationBatchStore(duplicateDb).createBatch(
    createInput({sourceHeaders:["Адрес"," адрес "]}),
  ),/duplicate normalized/);
  assert.equal(duplicateDb.client.calls.length,0);
});
