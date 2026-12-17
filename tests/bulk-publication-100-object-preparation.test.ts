import { BulkPreparationAuthorizationError, BulkPreparationLeaseLostError } from "../src/application/bulk-publication/preparation-contract.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { ContentVersion, Property } from "../src/domain/model.js";
import type { ReviewedDraftContentStore, ReviewedDraftResponse } from "../src/application/content/reviewed-draft-service.js";
import type { BulkPreparationItem } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";
import {
  createReviewedDraftBatchItemProcessor,
  runBulkPreparationWorkerOnce,
  type BulkPreparationIdentityResolver,
  type BulkPreparationWorkerStore,
} from "../src/application/bulk-publication/preparation-worker.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const BATCH_ID = "22222222-2222-4222-8222-222222222222";
const now = new Date().toISOString();

class MemoryContentStore implements ReviewedDraftContentStore {
  readonly records = new Map<string,{ inputSha256:string; generatedByUserId:string; propertyId:string; passportId:string; payload:ReviewedDraftResponse }>();
  saveCalls = 0;

  async saveDraft(
    _property:Property,
    _versions:readonly ContentVersion[],
    _context:{city?:string;district?:string;searchIntent?:string},
    audit:{generatedByUserId:string;passportId?:string;model:string;inputSha256:string;generatedVersionIds:readonly string[];idempotencyKey?:string;resultPayload?:ReviewedDraftResponse},
  ):Promise<boolean> {
    this.saveCalls += 1;
    if (audit.idempotencyKey && audit.resultPayload) {
      const existing = this.records.get(audit.idempotencyKey);
      if (existing && (existing.inputSha256 !== audit.inputSha256 ||
          existing.generatedByUserId !== audit.generatedByUserId ||
          existing.propertyId !== _property.id ||
          existing.passportId !== String(audit.passportId ?? ""))) throw new Error("idempotency conflict");
      if (!existing) this.records.set(audit.idempotencyKey,{
        inputSha256:audit.inputSha256,generatedByUserId:audit.generatedByUserId,
        propertyId:_property.id,passportId:String(audit.passportId ?? ""),payload:audit.resultPayload,
      });
    }
    return true;
  }

  async findIdempotentDraft(input:{
    idempotencyKey:string;inputSha256:string;generatedByUserId:string;propertyId:string;passportId:string;
    reviewedPassportFields:Record<string,unknown>;verifiedFacts:readonly import("../src/application/content/content-engine.js").VerifiedPropertyFact[];
  }):Promise<ReviewedDraftResponse|undefined> {
    const record=this.records.get(input.idempotencyKey);
    if(!record)return undefined;
    if(record.inputSha256!==input.inputSha256 || record.generatedByUserId!==input.generatedByUserId ||
       record.propertyId!==input.propertyId || record.passportId!==input.passportId) {
      throw new Error("idempotency conflict");
    }
    return record.payload;
  }
}

class MemoryPreparationStore implements BulkPreparationWorkerStore {
  readonly items: Array<BulkPreparationItem & { preparationStatus:"PENDING"|"PROCESSING"|"GENERATED_NEEDS_REVIEW"|"BLOCKED"|"FAILED" }>=[];
  private leaseNumber=0;

  constructor(items:BulkPreparationItem[]){this.items=items.map(item=>({...item,preparationStatus:item.sourceStatus==="BLOCKED"||item.mappingStatus==="BLOCKED"?"BLOCKED":"PENDING"}));}

  async listRunnableBatches():Promise<Array<{batchId:string;userId:string}>> {
    return this.items.some(item=>item.preparationStatus==="PENDING"||item.preparationStatus==="PROCESSING")
      ? [{batchId:BATCH_ID,userId:USER_ID}] : [];
  }

  async claimNextChunk(input:{batchId:string;userId:string;chunkSize?:number}):Promise<any> {
    const pending=this.items.filter(item=>item.preparationStatus==="PENDING").slice(0,input.chunkSize??25);
    if(!pending.length)return undefined;
    const leaseToken=randomUUID();
    for(const item of pending)item.preparationStatus="PROCESSING";
    return {batchId:input.batchId,userId:input.userId,leaseToken,leaseExpiresAt:new Date(Date.now()+300000).toISOString(),items:pending};
  }

  async renewLease(input:{batchId:string;userId:string;leaseToken:string;itemIds:readonly string[];leaseSeconds:number}):Promise<void> {
    const claimed=this.items.filter(item=>item.preparationStatus==="PROCESSING" && input.itemIds.includes(item.id));
    if(claimed.length!==input.itemIds.length) throw new BulkPreparationLeaseLostError("memory store no longer owns every claimed item");
  }

  async completeChunk(input:{batchId:string;userId:string;leaseToken:string;results:readonly {itemId:string;status:"GENERATED_NEEDS_REVIEW"|"BLOCKED"|"FAILED";result?:Record<string,unknown>;issues?:readonly {code:string;message:string}[]}[]}):Promise<{completedItems:number;nextSequence:number;status:string}> {
    for(const result of input.results){
      const item=this.items.find(candidate=>candidate.id===result.itemId);
      assert.ok(item);
      assert.equal(item.preparationStatus,"PROCESSING");
      item.preparationStatus=result.status;
    }
    const remaining=this.items.filter(item=>item.preparationStatus==="PENDING"||item.preparationStatus==="PROCESSING");
    return {completedItems:input.results.length,nextSequence:remaining[0]?.sequenceNo??this.items.length+1,status:remaining.length?"QUEUED":"COMPLETED"};
  }
}

test("100-object preparation reuses reviewed draft service, isolates failures and resumes safely",async()=>{
  const propertyBySource=new Map<string,string>();
  const passportBySource=new Map<string,string>();
  const passportByProperty=new Map<string,string>();
  const sourceIds=Array.from({length:100},(_,i)=>"fixture-"+String(i+1).padStart(3,"0"));
  // Two repeated stable IDs are deliberately blocked by the mapping stage.
  sourceIds[49]="fixture-duplicate";
  sourceIds[50]="fixture-duplicate";
  const items:BulkPreparationItem[]=sourceIds.map((sourceId,index)=>{
    const propertyId=randomUUID();
    const passportId=randomUUID();
    propertyBySource.set(sourceId,propertyId);
    passportBySource.set(sourceId,passportId);
    passportByProperty.set(propertyId,passportId);
    const duplicate=index===49||index===50;
    const mappingError=index===98;
    return {
      id:randomUUID(),sequenceNo:index+1,rowNumber:index+2,sourceId,sourceNamespace:"agency-fixture",mappingSnapshotVerified:true,action:"CREATE",
      sourceStatus:duplicate||mappingError?"BLOCKED":"NEEDS_REVIEW",
      mappingStatus:duplicate||mappingError?"BLOCKED":"APPLIED",
      mappedFields:{sourceId,propertyType:"apartment",areaM2:42},
      fieldProvenance:{areaM2:{sourceColumn:"area",rawValue:"42",reviewStatus:"UNVERIFIED_SOURCE_VALUE"}},
      mappingIssues:mappingError?[{code:"mapping_invalid_value",message:"Area could not be converted."}]:[],
      mappingSnapshotSha256:"a".repeat(64),attempts:0,
    };
  });
  const invalidPassportSource=sourceIds[3]!;
  const resolver:BulkPreparationIdentityResolver={
    async resolve(_sourceNamespace,sourceId){
      const propertyId=propertyBySource.get(sourceId);
      const passportId=passportBySource.get(sourceId);
      if(!propertyId||!passportId)return undefined;
      return {propertyId,passportId,city:"Тестовый город",audience:"Покупатели квартир"};
    },
  };
  const db={
    async query(sql:string,params:unknown[]=[]):Promise<{rows:any[]}>{
      if(sql.includes("FROM content_studio_users employee"))return {rows:[{role:"reviewer"}]};
      if(sql.includes("SELECT id,reviewed_fields FROM passport_documents")){
        const passportId=String(params[0]);
        const propertyId=String(params[1]);
        if(passportId===passportBySource.get(invalidPassportSource))return {rows:[]};
        const expected=passportByProperty.get(propertyId);
        return expected===passportId?{rows:[{id:passportId,reviewed_fields:{area:"42"}}]}:{rows:[]};
      }
      if(sql.includes("SELECT id, field_key, normalized_value FROM property_facts")){
        const propertyId=String(params[0]);
        return {rows:[{id:propertyId,field_key:"area",normalized_value:"42"}]};
      }
      if(sql.includes("SELECT f.id, f.status, f.field_key")){
        const propertyId=String(params[0]);
        const passportId=passportByProperty.get(propertyId);
        return {rows:passportId?[{
          id:propertyId,status:"confirmed",field_key:"area",valid_until:null,verified_at:now,
          evidence_id:"evidence-"+propertyId,observed_at:now,evidence_role:"supports",
          source_url:"passport-document:"+passportId,source_record_id:null,access_review_status:null,
          latest_review_decision:"confirm",latest_review_status:"confirmed",latest_review_at:now,active_value_count:1,
        }]:[]};
      }
      if(sql.includes("SELECT id FROM listing_media"))return {rows:[]};
      throw new Error("Unexpected test query: "+sql.slice(0,100));
    },
  };
  const contentStore=new MemoryContentStore();
  let modelCalls=0;
  const modelFactory=()=>({
    async generate(input:{allowedFacts:Readonly<Record<string,string|number>>;requiredAngles:Array<"FACT_FIRST"|"LIFESTYLE"|"INVESTMENT">}){
      modelCalls+=1;
      assert.equal(input.allowedFacts.areaM2,42);
      const description="Общая площадь квартиры составляет 42 м². Планировку и условия покупки можно уточнить у специалиста. Запишитесь на просмотр в удобное время.";
      return input.requiredAngles.map((angle,index)=>({
        angle,title:["Квартира 42 м²","Планировка 42 м²","Объект 42 м²"][index]!,
        description,usedFactKeys:["areaM2"],
      }));
    },
  });
  const processor=createReviewedDraftBatchItemProcessor({
    db,contentStore,modelFactory,apiKeyConfigured:true,modelName:"synthetic-test-model",identityResolver:resolver,
    identityBinder:{async bind(){}},
  });
  const store=new MemoryPreparationStore(items);
  const first=await runBulkPreparationWorkerOnce(store,processor,{batchLimit:1,maxChunks:2,chunkSize:25});
  assert.equal(first.processedItems,50);
  assert.equal(first.remainingWork,true);
  const second=await runBulkPreparationWorkerOnce(store,processor,{batchLimit:1,maxChunks:10,chunkSize:25});
  assert.equal(second.processedItems,47);
  assert.equal(second.remainingWork,false);
  assert.equal(second.completedBatches,1);

  const generated=store.items.filter(item=>item.preparationStatus==="GENERATED_NEEDS_REVIEW");
  const blocked=store.items.filter(item=>item.preparationStatus==="BLOCKED");
  assert.equal(generated.length,96);
  assert.equal(blocked.length,4);
  assert.equal(store.items.filter(item=>(item.preparationStatus as string)==="READY").length,0);
  assert.equal(modelCalls,96);
  assert.equal(contentStore.saveCalls,96);
  assert.equal(contentStore.records.size,96);

  // Simulate a crash after the content/audit transaction committed but before the
  // batch-item completion transaction: the stable item key returns the stored result.
  const firstEligible=items.find(item=>item.sourceId!== "fixture-duplicate" && item.sequenceNo!==99)!;
  const retry=await processor(BATCH_ID,USER_ID,firstEligible,{
    batchId:BATCH_ID,itemId:firstEligible.id,userId:USER_ID,
    batchLeaseToken:randomUUID(),itemClaimToken:randomUUID(),
  });
  assert.equal(retry.status,"GENERATED_NEEDS_REVIEW");
  assert.equal(modelCalls,96,"retry must not call the model again");
  assert.equal(contentStore.saveCalls,96,"retry must not duplicate content/audit persistence");
});


test("worker reports no remaining work when the final batch completes at the chunk limit",async()=>{
  const item:BulkPreparationItem={
    id:randomUUID(),sequenceNo:1,rowNumber:2,sourceId:"single-fixture",sourceNamespace:"agency-fixture",mappingSnapshotVerified:true,action:"CREATE",
    sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"single-fixture",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:0,
  };
  const store=new MemoryPreparationStore([item]);
  const result=await runBulkPreparationWorkerOnce(
    store,
    async(_batchId,_userId,claimed)=>({
      itemId:claimed.id,status:"GENERATED_NEEDS_REVIEW",result:{reviewRequired:true},
    }),
    {batchLimit:1,maxChunks:1,chunkSize:1},
  );
  assert.equal(result.processedChunks,1);
  assert.equal(result.completedBatches,1);
  assert.equal(result.remainingWork,false);
});


test("worker stops the rest of a claimed chunk when current employee authorization is revoked",async()=>{
  const items:BulkPreparationItem[]=[1,2,3].map(index=>({
    id:randomUUID(),sequenceNo:index,rowNumber:index+1,sourceId:"source-"+index,action:"CREATE",
    sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",mappedFields:{sourceId:"source-"+index},
    fieldProvenance:{},mappingIssues:[],attempts:0,
  }));
  const store=new MemoryPreparationStore(items);
  let generatedCalls=0;
  const result=await runBulkPreparationWorkerOnce(store,async(_batchId,_userId,item)=>{
    generatedCalls+=1;
    return {itemId:item.id,status:"BLOCKED",errorCode:"EMPLOYEE_AUTHORIZATION_REVOKED",
      issues:[{code:"employee_authorization_revoked",message:"Access revoked"}]};
  },{chunkSize:3,maxChunks:1});
  assert.equal(generatedCalls,1);
  assert.equal(result.blockedItems,3);
  assert.ok(store.items.every(item=>item.preparationStatus==="BLOCKED"));
});


test("preparation blocks rows without a verified immutable mapping snapshot before identity resolution",async()=>{
  let resolverCalls=0;
  const processor=createReviewedDraftBatchItemProcessor({
    db:{async query(){throw new Error("database must not be queried");}},
    contentStore:new MemoryContentStore(),
    modelFactory:()=>({async generate(){throw new Error("model must not be called");}}),
    apiKeyConfigured:true,modelName:"synthetic-test-model",
    identityResolver:{async resolve(){resolverCalls+=1;return undefined;}},
    identityBinder:{async bind(){}},
  });
  const item:BulkPreparationItem={
    id:randomUUID(),sequenceNo:1,rowNumber:2,sourceId:"stable-001",
    sourceNamespace:"agency-fixture",mappingSnapshotVerified:false,action:"CREATE",
    sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"stable-001",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:0,
  };
  const result=await processor(BATCH_ID,USER_ID,item);
  assert.equal(result.status,"BLOCKED");
  assert.equal(result.errorCode,"MAPPING_SNAPSHOT_INVALID");
  assert.equal(resolverCalls,0);
});

test("preparation blocks mismatched persisted and mapped source IDs before identity resolution",async()=>{
  let resolverCalls=0;
  const processor=createReviewedDraftBatchItemProcessor({
    db:{async query(){throw new Error("database must not be queried");}},
    contentStore:new MemoryContentStore(),
    modelFactory:()=>({async generate(){throw new Error("model must not be called");}}),
    apiKeyConfigured:true,modelName:"synthetic-test-model",
    identityResolver:{async resolve(){resolverCalls+=1;return undefined;}},
    identityBinder:{async bind(){}},
  });
  const item:BulkPreparationItem={
    id:randomUUID(),sequenceNo:1,rowNumber:2,sourceId:"stable-001",
    sourceNamespace:"agency-fixture",mappingSnapshotVerified:true,action:"CREATE",
    sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"different-002",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:0,
  };
  const result=await processor(BATCH_ID,USER_ID,item);
  assert.equal(result.status,"BLOCKED");
  assert.equal(result.errorCode,"SOURCE_ID_MISMATCH");
  assert.equal(resolverCalls,0);
});


test("preparation blocks a revoked property grant before any model call",async()=>{
  let modelCalls=0;
  const propertyId=randomUUID(),passportId=randomUUID();
  const processor=createReviewedDraftBatchItemProcessor({
    db:{async query(){throw new Error("database must not be queried after authorization denial");}},
    contentStore:new MemoryContentStore(),
    modelFactory:()=>({async generate(){modelCalls+=1;throw new Error("model must not be called");}}),
    apiKeyConfigured:true,modelName:"synthetic-test-model",
    identityResolver:{async resolve(){return {propertyId,passportId};}},
    identityBinder:{async bind(){throw new BulkPreparationAuthorizationError("grant revoked");}},
  });
  const item:BulkPreparationItem={
    id:randomUUID(),sequenceNo:1,rowNumber:2,sourceId:"stable-001",
    sourceNamespace:"agency-fixture",mappingSnapshotVerified:true,action:"CREATE",
    sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{sourceId:"stable-001",propertyType:"apartment"},
    fieldProvenance:{},mappingIssues:[],attempts:0,
  };
  const result=await processor(BATCH_ID,USER_ID,item,{
    batchId:BATCH_ID,itemId:item.id,userId:USER_ID,batchLeaseToken:randomUUID(),itemClaimToken:randomUUID(),
  });
  assert.equal(result.status,"BLOCKED");
  assert.equal(result.errorCode,"EMPLOYEE_AUTHORIZATION_REVOKED");
  assert.equal(modelCalls,0);
});
