import assert from "node:assert/strict";
import test from "node:test";
import { BulkPreparationLeaseLostError } from "../src/application/bulk-publication/preparation-contract.js";
import { runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import type { BulkPreparationItem } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

const BATCH_ID="22222222-2222-4222-8222-222222222222";
const USER_ID="11111111-1111-4111-8111-111111111111";
const ITEM_ID="33333333-3333-4333-8333-333333333333";
const TOKEN="44444444-4444-4444-8444-444444444444";

test("worker stops and does not complete a chunk after lease loss",async()=>{
  let completeCalls=0;
  const item:BulkPreparationItem={
    id:ITEM_ID,sequenceNo:1,rowNumber:2,sourceId:"source-001",
    sourceNamespace:"agency-export",mappingSnapshotVerified:true,claimToken:TOKEN,
    action:"CREATE",sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"source-001",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:1,
  };
  const store={
    async listRunnableBatches(){return [{batchId:BATCH_ID,userId:USER_ID}];},
    async claimNextChunk(){return {
      batchId:BATCH_ID,userId:USER_ID,leaseToken:TOKEN,
      leaseExpiresAt:"2026-12-17T20:45:00.000Z",items:[item],
    };},
    async heartbeatLease(){return {leaseExpiresAt:"2026-12-17T20:50:00.000Z",renewedItems:1};},
    async completeChunk(){completeCalls++;return {completedItems:1,nextSequence:2,status:"QUEUED"};},
  };
  await assert.rejects(
    runBulkPreparationWorkerOnce(store as any,async()=>{throw new BulkPreparationLeaseLostError();},{batchLimit:1,maxChunks:1,chunkSize:1}),
    error=>error instanceof BulkPreparationLeaseLostError,
  );
  assert.equal(completeCalls,0,"a stale worker must not write completion state");
});

test("final content save rejects an expired batch lease before any version or audit insert",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("SELECT id FROM bulk_publication_batches"))return {rows:[]};
      return {rows:[]};
    },
    release(){},
  };
  const db={async query(){return {rows:[]};},async connect(){return client;}};
  const store=new PostgresContentStudioStore(db as any);
  const property={id:"55555555-5555-4555-8555-555555555555",propertyType:"apartment"} as any;
  const versions=[{id:"66666666-6666-4666-8666-666666666666",propertyId:property.id,title:"title",description:"description"}] as any;
  const resultPayload={propertyId:property.id,variants:[{id:versions[0].id}]} as any;
  await assert.rejects(
    store.saveDraft(property,versions,{},{
      generatedByUserId:USER_ID,passportId:"77777777-7777-4777-8777-777777777777",
      model:"test",inputSha256:"a".repeat(64),generatedVersionIds:[versions[0].id],
      idempotencyKey:"bulk-preparation:"+BATCH_ID+":"+ITEM_ID,resultPayload,
      reviewedPassportFields:{},verifiedFacts:[],strictExistingProperty:true,
      bulkPreparation:{batchId:BATCH_ID,itemId:ITEM_ID,userId:USER_ID,batchLeaseToken:TOKEN,itemClaimToken:TOKEN},
    }),
    error=>error instanceof BulkPreparationLeaseLostError,
  );
  assert.ok(statements.includes("BEGIN"));
  assert.ok(statements.includes("ROLLBACK"));
  assert.ok(statements.some(sql=>sql.includes("preparation_lease_expires_at>clock_timestamp()")), "final lease check must use wall clock after transaction start");
  assert.equal(statements.some(sql=>sql.includes("INSERT INTO content_versions")),false);
  assert.equal(statements.some(sql=>sql.includes("INSERT INTO content_generation_audit")),false);
});


test("final content save rejects a lease whose item is bound to another property or passport",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("SELECT id FROM bulk_publication_batches"))return {rows:[{id:BATCH_ID}]};
      if(sql.includes("SELECT id FROM bulk_publication_batch_items"))return {rows:[]};
      return {rows:[]};
    },
    release(){},
  };
  const db={async query(){return {rows:[]};},async connect(){return client;}};
  const store=new PostgresContentStudioStore(db as any);
  const property={id:"55555555-5555-4555-8555-555555555555",propertyType:"apartment"} as any;
  const version={id:"66666666-6666-4666-8666-666666666666",propertyId:property.id,title:"title",description:"description"} as any;
  const resultPayload={propertyId:property.id,variants:[{id:version.id}]} as any;
  await assert.rejects(
    store.saveDraft(property,[version],{},{
      generatedByUserId:USER_ID,passportId:"77777777-7777-4777-8777-777777777777",
      model:"test",inputSha256:"a".repeat(64),generatedVersionIds:[version.id],
      idempotencyKey:"bulk-preparation:"+BATCH_ID+":"+ITEM_ID,resultPayload,
      reviewedPassportFields:{},verifiedFacts:[],strictExistingProperty:true,
      bulkPreparation:{batchId:BATCH_ID,itemId:ITEM_ID,userId:USER_ID,batchLeaseToken:TOKEN,itemClaimToken:TOKEN},
    }),
    error=>error instanceof BulkPreparationLeaseLostError,
  );
  assert.ok(statements.some(sql=>sql.includes("preparation_property_id=$4::uuid")));
  assert.equal(statements.some(sql=>sql.includes("INSERT INTO content_versions")),false);
});
