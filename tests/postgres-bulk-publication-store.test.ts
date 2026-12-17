import assert from "node:assert/strict";
import test from "node:test";
import {
  PostgresBulkPublicationStore,
  type CreateBulkBatchInput,
} from "../src/infrastructure/db/postgres-bulk-publication-store.js";

interface Result { rows: Record<string,unknown>[]; rowCount?: number }
class FakeClient {
  readonly calls:Array<{sql:string;params:unknown[]}>=[];
  constructor(private readonly responder:(sql:string,params:unknown[])=>Result=()=>({rows:[]})) {}
  async query(sql:string,params:unknown[]=[]):Promise<Result> {
    this.calls.push({sql,params});
    return this.responder(sql,params);
  }
  release() {}
}
class FakeDb {
  readonly client:FakeClient;
  constructor(responder:(sql:string,params:unknown[])=>Result=()=>({rows:[]})) {
    this.client=new FakeClient(responder);
  }
  async query(sql:string,params:unknown[]=[]):Promise<Result> {
    return this.client.query(sql,params);
  }
  async connect():Promise<FakeClient> { return this.client; }
}
const owner="11111111-1111-4111-8111-111111111111";
const batchId="22222222-2222-4222-8222-222222222222";
const itemId="33333333-3333-4333-8333-333333333333";
const token="44444444-4444-4444-8444-444444444444";
const plan={
  batchFingerprint:"a".repeat(64),
  counts:{CREATE:1,UPDATE_CANDIDATE:0,NOOP:0,CONFLICT:0},
  items:[{
    rowNumber:2,sourceId:"external-1",contentHash:"b".repeat(64),action:"CREATE" as const,
    issues:[],values:{source_id:"external-1",title:"Квартира"},
  }],
};
function input(overrides:Partial<CreateBulkBatchInput>={}):CreateBulkBatchInput {
  return {
    ownerUserId:owner,idempotencyKey:"request-2026-0001",sourceFileName:"inventory.csv",
    sourceFormat:"CSV",sourceSha256:"c".repeat(64),plan,...overrides,
  };
}

test("creates a durable preview batch and persists its item payload atomically",async()=>{
  const db=new FakeDb((sql)=>sql.includes("RETURNING id")&&sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[{id:batchId}]}:{rows:[],rowCount:1});
  const store=new PostgresBulkPublicationStore(db);
  const result=await store.createImportedBatch(input());
  assert.deepEqual(result,{id:batchId,created:true});
  const calls=db.client.calls;
  assert.equal(calls[0]?.sql,"BEGIN");
  const insertBatch=calls.find(x=>x.sql.includes("INSERT INTO bulk_publication_batches"));
  assert.ok(insertBatch);
  assert.match(insertBatch.sql,/ON CONFLICT \(created_by_user_id,idempotency_key\) DO NOTHING/);
  const insertItems=calls.find(x=>x.sql.includes("INSERT INTO bulk_publication_batch_items"));
  assert.ok(insertItems);
  assert.match(insertItems.sql,/value_payload/);
  assert.ok(insertItems.params.includes(JSON.stringify(plan.items[0]?.values)));
  assert.match(calls.find(x=>x.sql.includes("BATCH_IMPORTED"))?.sql ?? "",/bulk_publication_batch_events/);
  assert.equal(calls.at(-1)?.sql,"COMMIT");
});

test("idempotent retry returns the original batch without inserting duplicate items",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[]}
    :sql.includes("SELECT id,source_sha256,batch_fingerprint")
      ?{rows:[{id:batchId,source_sha256:"c".repeat(64),batch_fingerprint:plan.batchFingerprint,source_format:"CSV",total_items:1}]}
      :{rows:[]});
  const store=new PostgresBulkPublicationStore(db);
  assert.deepEqual(await store.createImportedBatch(input()),{id:batchId,created:false});
  assert.equal(db.client.calls.some(x=>x.sql.includes("INSERT INTO bulk_publication_batch_items")),false);
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("idempotency key cannot silently refer to a different source batch",async()=>{
  const db=new FakeDb((sql)=>sql.includes("INSERT INTO bulk_publication_batches")
    ?{rows:[]}
    :sql.includes("SELECT id,source_sha256,batch_fingerprint")
      ?{rows:[{id:batchId,source_sha256:"d".repeat(64),batch_fingerprint:plan.batchFingerprint,source_format:"CSV",total_items:1}]}
      :{rows:[]});
  const store=new PostgresBulkPublicationStore(db);
  await assert.rejects(()=>store.createImportedBatch(input()),/different source batch/);
  assert.equal(db.client.calls.at(-1)?.sql,"ROLLBACK");
});

test("chunk claiming is owner-scoped, bounded and uses a database lease",async()=>{
  const db=new FakeDb((sql)=> {
    if(sql.includes("SELECT id,status,chunk_size,lease_token")) return {rows:[{id:batchId,status:"QUEUED",chunk_size:250,lease_token:null,lease_expires_at:null}]};
    if(sql.includes("RETURNING i.id,i.sequence_no")) return {rows:[{
      id:itemId,sequence_no:1,row_number:2,source_id:"external-1",action:"CREATE",
      value_payload:{source_id:"external-1"},issues:[],content_hash:"b".repeat(64),
    }]};
    return {rows:[],rowCount:1};
  });
  const store=new PostgresBulkPublicationStore(db);
  const result=await store.claimNextChunk(owner,batchId);
  assert.ok(result);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0]?.id,itemId);
  const lock=db.client.calls.find(x=>x.sql.includes("SELECT id,status,chunk_size,lease_token"));
  assert.ok(lock);
  assert.match(lock.sql,/created_by_user_id=\$2::uuid/);
  const claim=db.client.calls.find(x=>x.sql.includes("FOR UPDATE SKIP LOCKED"));
  assert.ok(claim);
  assert.match(claim.sql,/LIMIT \$2/);
  assert.match(db.client.calls.find(x=>x.sql.includes("SET status='RUNNING'"))?.sql ?? "",/lease_expires_at/);
});

test("partial chunk completion returns unreported rows to PENDING before releasing lease",async()=>{
  const db=new FakeDb((sql)=> {
    if(sql.includes("SELECT id,lease_token")) return {rows:[{id:batchId,lease_token:token}]};
    if(sql.includes("RETURNING id")&&sql.includes("UPDATE bulk_publication_batch_items")) return {rows:[{id:itemId}]};
    if(sql.includes("COUNT(*) FILTER")) return {rows:[{remaining:1,next_sequence:2,leased:0}]};
    return {rows:[],rowCount:1};
  });
  const store=new PostgresBulkPublicationStore(db);
  const result=await store.completeClaimedItems(owner,batchId,token,[{itemId,status:"READY"}]);
  assert.deepEqual(result,{accepted:1,remaining:1,status:"QUEUED"});
  const reset=db.client.calls.find(x=>x.sql.includes("SET status='PENDING'")&&x.sql.includes("claim_token=$2::uuid"));
  assert.ok(reset,"unreported rows must be returned to the queue");
  assert.ok(db.client.calls.findIndex(x=>x.sql===reset.sql)<db.client.calls.findIndex(x=>x.sql.includes("COUNT(*) FILTER")));
  assert.equal(db.client.calls.at(-1)?.sql,"COMMIT");
});

test("invalid lease and chunk bounds are rejected before database access",async()=>{
  const db=new FakeDb();
  const store=new PostgresBulkPublicationStore(db);
  await assert.rejects(()=>store.claimNextChunk(owner,batchId,5),/15 and 900/);
  await assert.rejects(()=>store.createImportedBatch(input({chunkSize:500})),/between 1 and 250/);
  assert.equal(db.client.calls.length,0);
});
