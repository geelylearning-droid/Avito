import assert from "node:assert/strict";
import test from "node:test";
import { BulkPreparationIdentityConflictError } from "../src/application/bulk-publication/preparation-contract.js";
import { createReviewedDraftBatchItemProcessor } from "../src/application/bulk-publication/preparation-worker.js";
import { NotionInventoryExportIdentityResolver } from "../src/application/bulk-publication/notion-inventory-export-identity-resolver.js";
import type { BulkPreparationItem } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

const PROPERTY_ID="55555555-5555-4555-8555-555555555555";
const PASSPORT_ID="77777777-7777-4777-8777-777777777777";

function item(overrides:Record<string,unknown>={}):BulkPreparationItem {
  return {
    id:"33333333-3333-4333-8333-333333333333",sequenceNo:1,rowNumber:2,
    sourceId:"NOTION-OBJ-001",sourceNamespace:"agency-notion-inventory-v1",
    mappingSnapshotVerified:true,claimToken:"44444444-4444-4444-8444-444444444444",
    action:"CREATE",sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
    mappedFields:{
      propertyType:"apartment",areaM2:"54.25",
      sourceId:"NOTION-OBJ-001",verifiedPropertyId:PROPERTY_ID,verifiedPassportId:PASSPORT_ID,
      operatorReviewStatus:"Подтверждён",identityStatus:"Сопоставлен",
      sourceRevision:"revision-7",reviewedSourceRevision:"revision-7",
      operatorReviewedAt:"2026-12-17T10:30:00+03:00",operatorReviewer:"operator-user",
      agencyRelationship:"Собственный",city:"Москва",district:"ЦАО",
      ...overrides,
    },
    fieldProvenance:{},mappingIssues:[],mappingSnapshotSha256:"a".repeat(64),attempts:1,
  };
}

test("resolves only the exact property and reviewed passport from a confirmed Notion export",async()=>{
  const result=await new NotionInventoryExportIdentityResolver().resolve(
    "agency-notion-inventory-v1","NOTION-OBJ-001",item(),
  );
  assert.deepEqual(result,{propertyId:PROPERTY_ID,passportId:PASSPORT_ID,city:"Москва",district:"ЦАО"});
});

test("rejects stale Notion source revision after operator review",async()=>{
  await assert.rejects(
    new NotionInventoryExportIdentityResolver().resolve(
      "agency-notion-inventory-v1","NOTION-OBJ-001",item({sourceRevision:"revision-8"}),
    ),
    error=>error instanceof BulkPreparationIdentityConflictError&&/revision changed/.test(error.message),
  );
});

test("rejects Notion rows without operator confirmation or matched identity",async()=>{
  for(const overrides of [
    {operatorReviewStatus:"Ожидает проверки"},
    {identityStatus:"Не сопоставлен"},
  ]){
    await assert.rejects(
      new NotionInventoryExportIdentityResolver().resolve(
        "agency-notion-inventory-v1","NOTION-OBJ-001",item(overrides),
      ),
      error=>error instanceof BulkPreparationIdentityConflictError,
    );
  }
});

test("rejects missing or malformed canonical property and passport UUIDs",async()=>{
  for(const overrides of [{verifiedPropertyId:""}, {verifiedPassportId:"not-a-uuid"}]){
    await assert.rejects(
      new NotionInventoryExportIdentityResolver().resolve(
        "agency-notion-inventory-v1","NOTION-OBJ-001",item(overrides),
      ),
      error=>error instanceof BulkPreparationIdentityConflictError,
    );
  }
});

test("rejects unknown agency relationship and missing reviewer evidence",async()=>{
  for(const overrides of [{agencyRelationship:"Неизвестно"},{operatorReviewer:""},{operatorReviewedAt:"not-a-date"}]){
    await assert.rejects(
      new NotionInventoryExportIdentityResolver().resolve(
        "agency-notion-inventory-v1","NOTION-OBJ-001",item(overrides),
      ),
      error=>error instanceof BulkPreparationIdentityConflictError,
    );
  }
});

test("rejects any mismatch between persisted and mapped stable source identity",async()=>{
  await assert.rejects(
    new NotionInventoryExportIdentityResolver().resolve(
      "agency-notion-inventory-v1","NOTION-OBJ-001",item({sourceId:"OTHER-OBJ"}),
    ),
    error=>error instanceof BulkPreparationIdentityConflictError&&/do not match/.test(error.message),
  );
});


test("rejects an item namespace that differs from the immutable mapping snapshot",async()=>{
  await assert.rejects(
    new NotionInventoryExportIdentityResolver().resolve(
      "agency-notion-inventory-v1","NOTION-OBJ-001",{...item(),sourceNamespace:"other-agency"},
    ),
    error=>error instanceof BulkPreparationIdentityConflictError&&/namespace/.test(error.message),
  );
});


test("converts resolver identity conflicts into BLOCKED rows without invoking the model",async()=>{
  let modelCalls=0;
  const processor=createReviewedDraftBatchItemProcessor({
    db:{} as never,
    contentStore:{} as never,
    modelFactory:()=>{modelCalls++;throw new Error("model must not run");},
    apiKeyConfigured:true,
    modelName:"fixture-test",
    identityResolver:{
      resolve:async()=>{throw new BulkPreparationIdentityConflictError("The exact operator-confirmed identity is invalid.");},
    },
    identityBinder:{bind:async()=>undefined},
  });
  const result=await processor("batch-id","user-id",item());
  assert.equal(result.status,"BLOCKED");
  assert.equal(result.errorCode,"PROPERTY_IDENTITY_CONFLICT");
  assert.equal(result.issues?.[0]?.code,"property_identity_conflict");
  assert.equal(modelCalls,0);
});
