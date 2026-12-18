import assert from "node:assert/strict";
import test from "node:test";
import { BulkPreparationLeaseLostError } from "../src/application/bulk-publication/preparation-contract.js";
import { runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import type { BulkPreparationItem } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresBulkPublicationPreparationStore } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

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
      if(sql.includes("FROM content_studio_users"))return {rows:[{id:USER_ID,role:"admin"}]};
      if(sql.includes("FROM properties"))return {rows:[{id:"55555555-5555-4555-8555-555555555555"}]};
      if(sql.includes("FROM passport_documents"))return {rows:[{id:"77777777-7777-4777-8777-777777777777",reviewed_fields:{rooms:"2"}}]};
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
      reviewedPassportFields:{rooms:"2"},verifiedFacts:[],strictExistingProperty:true,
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
      if(sql.includes("FROM content_studio_users"))return {rows:[{id:USER_ID,role:"admin"}]};
      if(sql.includes("FROM properties"))return {rows:[{id:"55555555-5555-4555-8555-555555555555"}]};
      if(sql.includes("FROM passport_documents"))return {rows:[{id:"77777777-7777-4777-8777-777777777777",reviewed_fields:{rooms:"2"}}]};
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
      reviewedPassportFields:{rooms:"2"},verifiedFacts:[],strictExistingProperty:true,
      bulkPreparation:{batchId:BATCH_ID,itemId:ITEM_ID,userId:USER_ID,batchLeaseToken:TOKEN,itemClaimToken:TOKEN},
    }),
    error=>error instanceof BulkPreparationLeaseLostError,
  );
  assert.ok(statements.some(sql=>sql.includes("preparation_property_id=$4::uuid")));
  assert.equal(statements.some(sql=>sql.includes("INSERT INTO content_versions")),false);
});


test("worker renews active batch and item leases while a long item is processing",async()=>{
  let renewCalls=0;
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
    async claimNextChunk(){return {batchId:BATCH_ID,userId:USER_ID,leaseToken:TOKEN,leaseExpiresAt:"2026-12-17T20:45:00.000Z",items:[item]};},
    async renewLease(input:{itemIds:readonly string[]}){renewCalls++;assert.deepEqual(input.itemIds,[ITEM_ID]);},
    async completeChunk(){completeCalls++;return {completedItems:1,nextSequence:2,status:"COMPLETED"};},
  };
  await runBulkPreparationWorkerOnce(store as any,async()=> {
    await new Promise(resolve=>setTimeout(resolve,35));
    return {itemId:ITEM_ID,status:"GENERATED_NEEDS_REVIEW"};
  },{batchLimit:1,maxChunks:1,chunkSize:1,leaseSeconds:30,heartbeatIntervalMs:10});
  assert.ok(renewCalls>=1,"long-running work must renew its lease before completion");
  assert.equal(completeCalls,1);
});

test("worker stops without completing a chunk when heartbeat loses the lease",async()=>{
  let completeCalls=0;
  let processCalls=0;
  const item:BulkPreparationItem={
    id:ITEM_ID,sequenceNo:1,rowNumber:2,sourceId:"source-001",
    sourceNamespace:"agency-export",mappingSnapshotVerified:true,claimToken:TOKEN,
    action:"CREATE",sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"source-001",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:1,
  };
  const store={
    async listRunnableBatches(){return [{batchId:BATCH_ID,userId:USER_ID}];},
    async claimNextChunk(){return {batchId:BATCH_ID,userId:USER_ID,leaseToken:TOKEN,leaseExpiresAt:"2026-12-17T20:45:00.000Z",items:[item]};},
    async renewLease(){throw new BulkPreparationLeaseLostError("heartbeat lease lost");},
    async completeChunk(){completeCalls++;return {completedItems:1,nextSequence:2,status:"QUEUED"};},
  };
  await assert.rejects(
    runBulkPreparationWorkerOnce(store as any,async()=> {
      processCalls++;
      await new Promise(resolve=>setTimeout(resolve,35));
      return {itemId:ITEM_ID,status:"GENERATED_NEEDS_REVIEW"};
    },{batchLimit:1,maxChunks:1,chunkSize:1,leaseSeconds:30,heartbeatIntervalMs:10}),
    error=>error instanceof BulkPreparationLeaseLostError,
  );
  assert.equal(processCalls,1);
  assert.equal(completeCalls,0,"a worker that loses its heartbeat must not complete the chunk");
});

test("Postgres lease renewal locks batch then every claimed item and renews them atomically",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("SELECT id FROM bulk_publication_batches"))return {rows:[{id:BATCH_ID}]};
      if(sql.includes("SELECT id::text FROM bulk_publication_batch_items"))return {rows:[{id:ITEM_ID}]};
      if(sql.includes("UPDATE bulk_publication_batches"))return {rows:[{id:BATCH_ID}]};
      if(sql.includes("UPDATE bulk_publication_batch_items"))return {rows:[{id:ITEM_ID}]};
      return {rows:[]};
    },
    release(){},
  };
  const db={async connect(){return client;}};
  const store=new PostgresBulkPublicationPreparationStore(db as any);
  await store.renewLease({batchId:BATCH_ID,userId:USER_ID,leaseToken:TOKEN,itemIds:[ITEM_ID],leaseSeconds:300});
  const batchLock=statements.findIndex(sql=>sql.includes("SELECT id FROM bulk_publication_batches"));
  const itemLock=statements.findIndex(sql=>sql.includes("SELECT id::text FROM bulk_publication_batch_items"));
  const batchRenew=statements.findIndex(sql=>sql.includes("UPDATE bulk_publication_batches"));
  const itemRenew=statements.findIndex(sql=>sql.includes("UPDATE bulk_publication_batch_items"));
  assert.ok(batchLock>0&&itemLock>batchLock&&batchRenew>itemLock&&itemRenew>batchRenew);
  assert.ok((statements[batchRenew] ?? "").includes("clock_timestamp()"));
  assert.ok((statements[itemRenew] ?? "").includes("clock_timestamp()"));
  assert.equal(statements.at(-1),"COMMIT");
});


test("queue preparation locks active employee before the batch row",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){statements.push(sql);return {rows:[]};},
    release(){},
  };
  const store=new PostgresBulkPublicationPreparationStore({async connect(){return client;},async query(){return {rows:[]};}} as any);
  assert.equal(await store.queuePreparation(BATCH_ID,USER_ID),false);
  assert.ok(statements[1]?.includes("FROM content_studio_users"));
  assert.equal(statements.some(sql=>sql.includes("FROM bulk_publication_batches")),false);
});

test("reviewer queue preflight requires a current property grant before locking the batch",async()=>{
  const statements:string[]=[];
  const propertyId="55555555-5555-4555-8555-555555555555";
  const client={
    async query(sql:string,params:unknown[]=[]){
      statements.push(sql);
      if(sql.includes("FROM content_studio_users"))return {rows:[{id:USER_ID,role:"reviewer"}]};
      if(sql.includes("SELECT DISTINCT item.mapped_payload"))return {rows:[{property_id:propertyId}]};
      if(sql.includes("FROM content_studio_property_grants"))return {rows:[]};
      return {rows:[]};
    },
    release(){},
  };
  const store=new PostgresBulkPublicationPreparationStore({async connect(){return client;},async query(){return {rows:[]};}} as any);
  assert.equal(await store.queuePreparation(BATCH_ID,USER_ID),false);
  const employee=statements.findIndex(sql=>sql.includes("FROM content_studio_users"));
  const candidates=statements.findIndex(sql=>sql.includes("SELECT DISTINCT item.mapped_payload"));
  const grants=statements.findIndex(sql=>sql.includes("FROM content_studio_property_grants"));
  const batch=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batches"));
  assert.ok(employee>0&&candidates>employee&&grants>candidates);
  assert.match(statements[grants]!,/ORDER BY property_id FOR SHARE/);
  assert.equal(batch,-1,"a missing grant must stop queueing before the batch lock");
});


test("claim preparation locks active employee before the batch row",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){statements.push(sql);return {rows:[]};},
    release(){},
  };
  const store=new PostgresBulkPublicationPreparationStore({async connect(){return client;},async query(){return {rows:[]};}} as any);
  assert.equal(await store.claimNextChunk({batchId:BATCH_ID,userId:USER_ID}),undefined);
  assert.ok(statements[1]?.includes("FROM content_studio_users"));
  assert.equal(statements.some(sql=>sql.includes("FROM bulk_publication_batches")),false);
});

test("identity binding locks employee, grant, property and passport before batch and item",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("FROM content_studio_users"))return {rows:[{role:"reviewer"}]};
      if(sql.includes("FROM content_studio_property_grants"))return {rows:[{user_id:USER_ID}]};
      if(sql.includes("FROM properties"))return {rows:[{id:"55555555-5555-4555-8555-555555555555"}]};
      if(sql.includes("FROM passport_documents"))return {rows:[{id:"77777777-7777-4777-8777-777777777777"}]};
      if(sql.includes("FROM bulk_publication_batches"))return {rows:[{id:BATCH_ID}]};
      if(sql.includes("FROM bulk_publication_batch_items"))return {rows:[]};
      return {rows:[]};
    },
    release(){},
  };
  const store=new PostgresBulkPublicationPreparationStore({async connect(){return client;},async query(){return {rows:[]};}} as any);
  await assert.rejects(store.bindResolvedIdentity(
    {batchId:BATCH_ID,itemId:ITEM_ID,userId:USER_ID,batchLeaseToken:TOKEN,itemClaimToken:TOKEN},
    {propertyId:"55555555-5555-4555-8555-555555555555",passportId:"77777777-7777-4777-8777-777777777777"},
    {sourceNamespace:"agency-export",sourceId:"source-001"},
  ),error=>error instanceof BulkPreparationLeaseLostError);
  const employee=statements.findIndex(sql=>sql.includes("FROM content_studio_users"));
  const grant=statements.findIndex(sql=>sql.includes("FROM content_studio_property_grants"));
  const property=statements.findIndex(sql=>sql.includes("FROM properties"));
  const passport=statements.findIndex(sql=>sql.includes("FROM passport_documents"));
  const batch=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batches"));
  const item=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batch_items"));
  assert.ok(employee>0&&grant>employee&&property>grant&&passport>property&&batch>passport&&item>batch);
});

test("final save checks authorization before locking the batch and item lease",async()=>{
  const statements:string[]=[];
  const propertyId="55555555-5555-4555-8555-555555555555";
  const passportId="77777777-7777-4777-8777-777777777777";
  const versionId="66666666-6666-4666-8666-666666666666";
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("FROM content_studio_users"))return {rows:[{id:USER_ID,role:"reviewer"}]};
      if(sql.includes("FROM content_studio_property_grants"))return {rows:[{user_id:USER_ID}]};
      if(sql.includes("FROM properties"))return {rows:[{id:propertyId}]};
      if(sql.includes("FROM passport_documents"))return {rows:[{id:passportId,reviewed_fields:{rooms:"2"}}]};
      if(sql.includes("FROM bulk_publication_batches"))return {rows:[{id:BATCH_ID}]};
      if(sql.includes("FROM bulk_publication_batch_items"))return {rows:[]};
      return {rows:[]};
    },
    release(){},
  };
  const store=new PostgresContentStudioStore({async query(){return {rows:[]};},async connect(){return client;}} as any);
  const property={id:propertyId,propertyType:"apartment"} as any;
  const versions=[{id:versionId,propertyId,title:"title",description:"description"}] as any;
  const resultPayload={propertyId,variants:[{id:versionId}]} as any;
  await assert.rejects(store.saveDraft(property,versions,{},{
    generatedByUserId:USER_ID,passportId,model:"test",inputSha256:"a".repeat(64),
    generatedVersionIds:[versionId],idempotencyKey:"bulk-preparation:"+BATCH_ID+":"+ITEM_ID,
    resultPayload,reviewedPassportFields:{rooms:"2"},verifiedFacts:[],strictExistingProperty:true,
    bulkPreparation:{batchId:BATCH_ID,itemId:ITEM_ID,userId:USER_ID,batchLeaseToken:TOKEN,itemClaimToken:TOKEN},
  }),error=>error instanceof BulkPreparationLeaseLostError);
  const employee=statements.findIndex(sql=>sql.includes("FROM content_studio_users"));
  const grant=statements.findIndex(sql=>sql.includes("FROM content_studio_property_grants"));
  const propertyLock=statements.findIndex(sql=>sql.includes("FROM properties"));
  const passport=statements.findIndex(sql=>sql.includes("FROM passport_documents"));
  const batch=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batches"));
  const item=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batch_items"));
  assert.ok(employee>0&&grant>employee&&propertyLock>grant&&passport>propertyLock&&batch>passport&&item>batch);
  assert.equal(statements.some(sql=>sql.includes("INSERT INTO content_versions")),false);
});


test("pause preparation invalidates the batch lease before releasing processing item claims",async()=>{
  const statements:string[]=[];
  const client={
    async query(sql:string){
      statements.push(sql);
      if(sql.includes("FROM content_studio_users"))return {rows:[{id:USER_ID}]};
      if(sql.includes("FROM bulk_publication_batches"))return {rows:[{preparation_status:"RUNNING",lease_token:TOKEN}]};
      return {rows:[]};
    },
    release(){},
  };
  const store=new PostgresBulkPublicationPreparationStore({async connect(){return client;},async query(){return {rows:[]};}} as any);
  assert.equal(await store.pausePreparation(BATCH_ID,USER_ID),true);
  const employee=statements.findIndex(sql=>sql.includes("FROM content_studio_users"));
  const batchLock=statements.findIndex(sql=>sql.includes("FROM bulk_publication_batches"));
  const batchPause=statements.findIndex(sql=>sql.includes("SET preparation_status='PAUSED'"));
  const itemRelease=statements.findIndex(sql=>sql.includes("SET preparation_status='PENDING'"));
  assert.ok(employee>0&&batchLock>employee&&batchPause>batchLock&&itemRelease>batchPause);
  assert.ok(statements.some(sql=>sql.includes("BATCH_PREPARATION_PAUSED")));
  assert.equal(statements.at(-1),"COMMIT");
});
