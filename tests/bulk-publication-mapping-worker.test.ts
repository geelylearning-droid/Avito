import assert from "node:assert/strict";
import test from "node:test";
import {
  runBulkMappingWorkerOnce,
  type BulkMappingWorkerStore,
  type ClaimedBulkMappingChunk,
} from "../src/application/bulk-publication/mapping-worker.js";
import type { BulkBatchItemRecord } from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";
import { fingerprintBulkHeaders } from "../src/application/bulk-publication/field-mapping.js";

const item:BulkBatchItemRecord={
  id:"33333333-3333-4333-8333-333333333333",sequenceNo:1,rowNumber:2,
  sourceId:"flat-001",contentHash:"a".repeat(64),action:"CREATE",status:"PENDING",
  values:{external_id:"flat-001",location:" Main Street 1 "},issues:[],attempts:0,
};
const definition={
  templateId:"template-001",templateVersion:1,sourceNamespace:"agency-export",
  headerFingerprint:fingerprintBulkHeaders(["external_id","location"]),
  rules:[
    {targetField:"sourceId" as const,sourceColumn:"external_id",transformation:{type:"trim" as const}},
    {targetField:"address" as const,sourceColumn:"location",transformation:{type:"normalize_whitespace" as const}},
  ],
  requiredFields:["sourceId" as const],
};
function claim(overrides:Partial<ClaimedBulkMappingChunk>={}):ClaimedBulkMappingChunk{
  return {
    batchId:"22222222-2222-4222-8222-222222222222",
    mappingRunId:"55555555-5555-4555-8555-555555555555",
    leaseToken:"44444444-4444-4444-8444-444444444444",
    snapshotSha256:"c".repeat(64),definition,headers:["external_id","location"],items:[item],
    ...overrides,
  };
}
function fakeStore(source:ClaimedBulkMappingChunk):{store:BulkMappingWorkerStore;completed:unknown[]}{
  let claimed=false;const completed:unknown[]=[];
  const store:BulkMappingWorkerStore={
    async startMappingRun(){return {mappingRunId:source.mappingRunId,status:"PENDING"};},
    async claimNextMappingChunk(){if(claimed)return undefined;claimed=true;return source;},
    async completeMappingChunk(input){
      completed.push(input.results);
      return {processedItems:input.results.length,blockedItems:input.results.filter(x=>x.readiness==="BLOCKED").length,nextSequence:2,status:"COMPLETED"};
    },
  };
  return {store,completed};
}

test("mapping worker persists normalized values with raw-value provenance and review status",async()=>{
  const {store,completed}=fakeStore(claim());
  const result=await runBulkMappingWorkerOnce(store,{batchId:claim().batchId,userId:"11111111-1111-4111-8111-111111111111",chunkSize:1});
  assert.equal(result.processedItems,1);
  assert.equal(result.blockedItems,0);
  const rows=completed[0] as Array<Record<string,unknown>>;
  const row=rows[0]!;
  assert.equal(row.readiness,"NEEDS_REVIEW");
  assert.deepEqual(row.fields,{sourceId:"flat-001",address:"Main Street 1"});
  assert.equal((row.provenance as Record<string,Record<string,unknown>>).address?.rawValue," Main Street 1 ");
  assert.equal((row.provenance as Record<string,Record<string,unknown>>).address?.reviewStatus,"UNVERIFIED_SOURCE_VALUE");
  assert.equal(row.snapshotSha256,"c".repeat(64));
});

test("mapping worker does not treat pending intake gates as malformed source data",async()=>{
  const gatedItem:BulkBatchItemRecord={
    ...item,
    status:"NEEDS_REVIEW",
    issues:[
      {code:"property_mapping_required",message:"A versioned property-field mapping must be selected before preparation."},
      {code:"passport_link_required",message:"The row is not yet linked to a reviewed property passport."},
      {code:"inventory_reconciliation_required",message:"The internal property inventory has not been reconciled."},
    ],
  };
  const gated=claim({items:[gatedItem]});
  const {store,completed}=fakeStore(gated);
  const result=await runBulkMappingWorkerOnce(store,{batchId:gated.batchId,userId:"11111111-1111-4111-8111-111111111111"});
  assert.equal(result.processedItems,1);
  assert.equal(result.blockedItems,0);
  const rows=completed[0] as Array<Record<string,unknown>>;
  assert.equal(rows[0]?.readiness,"NEEDS_REVIEW");
  assert.deepEqual(rows[0]?.issues,[]);
});

test("mapping worker blocks a template that remaps the imported stable ID",async()=>{
  const wrong=claim({items:[{...item,values:{external_id:"different-id",location:"Main Street 1"}}]});
  const {store,completed}=fakeStore(wrong);
  const result=await runBulkMappingWorkerOnce(store,{batchId:wrong.batchId,userId:"11111111-1111-4111-8111-111111111111"});
  assert.equal(result.blockedItems,1);
  const rows=completed[0] as Array<Record<string,unknown>>;
  assert.equal(rows[0]?.readiness,"BLOCKED");
  assert.ok((rows[0]?.issues as Array<{message:string}>).some(issue=>issue.message.includes("differs from the stable ID")));
});

test("mapping worker never emits READY and bounds chunks",async()=>{
  const {store}=fakeStore(claim());
  await assert.rejects(()=>runBulkMappingWorkerOnce(store,{batchId:claim().batchId,userId:"11111111-1111-4111-8111-111111111111",chunkSize:251}),/chunkSize/);
});
