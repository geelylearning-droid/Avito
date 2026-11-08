import assert from "node:assert/strict";
import test from "node:test";
import { ingestCrmBatch, type CrmIngestionStore } from "../src/application/ingestion/crm-ingestion.js";

const listingId="00000000-0000-4000-8000-000000000010";
const lead={sourceRecordId:"crm-lead-1",personKey:"hashed-person-1",stage:"CONTACT" as const,occurredAt:"2026-11-01T10:00:00Z",listingId,firstResponseSeconds:45};
const deal={sourceRecordId:"crm-deal-1",dealId:"deal-1",personKey:"hashed-person-1",leadSourceRecordId:"crm-lead-1",occurredAt:"2026-11-02T10:00:00Z",marginKopecks:250000,revenueKopecks:900000,listingId};

test("CRM batch normalizes and atomically hands leads and financial outcomes to the store",async()=>{
 let saved:any;
 const store:CrmIngestionStore={async saveBatch(input){saved=input;}};
 const result=await ingestCrmBatch({store,leads:[lead],deals:[deal]});
 assert.deepEqual(result,{leadsReceived:1,dealsReceived:1,financialsWatermarkUpdated:false,leadsWatermarkUpdated:false});
 assert.equal(saved.leads[0].source,"crm");
 assert.equal(saved.leads[0].sourceRecordId,"crm-lead-1");
 assert.equal(saved.leads[0].firstResponseSeconds,45);
 assert.equal(saved.deals[0].source,"crm");
 assert.equal(saved.deals[0].marginKopecks,250000);
 assert.equal(saved.deals[0].leadSourceRecordId,"crm-lead-1");
});

test("repeated source IDs in one batch fail before persistence",async()=>{
 let called=false;
 const store:CrmIngestionStore={async saveBatch(){called=true;}};
 await assert.rejects(ingestCrmBatch({store,leads:[lead,{...lead,stage:"QUALIFIED"}]}),/duplicate lead sourceRecordId/);
 assert.equal(called,false);
});

test("duplicate CRM deal IDs in one batch fail before persistence",async()=>{
 let called=false;
 const store:CrmIngestionStore={async saveBatch(){called=true;}};
 await assert.rejects(ingestCrmBatch({store,deals:[deal,{...deal,sourceRecordId:"crm-deal-2",marginKopecks:999999}]}),/duplicate dealId in CRM batch/);
 assert.equal(called,false);
});

test("invalid originating lead link fails before persistence",async()=>{
 const store:CrmIngestionStore={async saveBatch(){assert.fail("must not persist");}};
 await assert.rejects(ingestCrmBatch({store,deals:[{...deal,leadSourceRecordId:"  "}]}),/deal.leadSourceRecordId is required/);
});

test("invalid financial values fail before persistence",async()=>{
 let called=false;
 const store:CrmIngestionStore={async saveBatch(){called=true;}};
 await assert.rejects(ingestCrmBatch({store,deals:[{...deal,marginKopecks:1.5}]}),/marginKopecks must be a safe integer/);
 assert.equal(called,false);
});

test("invalid listing identity fails closed",async()=>{
 const store:CrmIngestionStore={async saveBatch(){assert.fail("must not persist");}};
 await assert.rejects(ingestCrmBatch({store,leads:[{...lead,listingId:"not-a-uuid"}]}),/listingId must be a UUID/);
});

test("empty CRM batch is a no-op",async()=>{
 let called=false;
 const result=await ingestCrmBatch({store:{async saveBatch(){called=true;}}});
 assert.deepEqual(result,{leadsReceived:0,dealsReceived:0,financialsWatermarkUpdated:false,leadsWatermarkUpdated:false});
 assert.equal(called,false);
});

test("CRM batch parser accepts normalized lead and deal arrays",async()=>{
 const {parseCrmBatchPayload}=await import("../src/application/ingestion/crm-ingestion.js");
 const parsed=parseCrmBatchPayload({leads:[lead],deals:[deal]});
 assert.equal(parsed.leads?.length,1);
 assert.equal(parsed.deals?.length,1);
});

test("CRM batch parser rejects malformed and unknown top-level data",async()=>{
 const {parseCrmBatchPayload}=await import("../src/application/ingestion/crm-ingestion.js");
 assert.throws(()=>parseCrmBatchPayload([]),/must be a JSON object/);
 assert.throws(()=>parseCrmBatchPayload({leads:{}}),/leads must be an array/);
 assert.throws(()=>parseCrmBatchPayload({leads:[],rawPhoneNumbers:[]}),/unsupported top-level fields/);
});


test("CRM import accepts a financial completeness watermark and can advance it without deal rows",async()=>{
 let saved:any;
 const store:CrmIngestionStore={async saveBatch(input){saved=input;}};
 const result=await ingestCrmBatch({store,financialsCompleteThrough:"2026-11-08T10:00:00+00:00"});
 assert.deepEqual(result,{leadsReceived:0,dealsReceived:0,financialsWatermarkUpdated:true,leadsWatermarkUpdated:false});
 assert.equal(saved.financialsCompleteThrough,"2026-11-08T10:00:00.000Z");
});

test("CRM import rejects an invalid financial completeness watermark before persistence",async()=>{
 let called=false;
 const store:CrmIngestionStore={async saveBatch(){called=true;}};
 await assert.rejects(ingestCrmBatch({store,financialsCompleteThrough:"not-a-date"}),/financialsCompleteThrough must be a valid timestamp/);
 assert.equal(called,false);
});

test("CRM batch parser accepts and validates financial completeness watermark",async()=>{
 const {parseCrmBatchPayload}=await import("../src/application/ingestion/crm-ingestion.js");
 assert.equal(parseCrmBatchPayload({leads:[],deals:[],financialsCompleteThrough:"2026-11-08T10:00:00Z"}).financialsCompleteThrough,"2026-11-08T10:00:00Z");
 assert.throws(()=>parseCrmBatchPayload({leads:[],financialsCompleteThrough:"yesterday"}),/financialsCompleteThrough must be a valid timestamp/);
});


test("CRM import can advance the lead completeness watermark without lead rows",async()=>{
 let saved:any;
 const store:CrmIngestionStore={async saveBatch(input){saved=input;}};
 const result=await ingestCrmBatch({store,leadsCompleteThrough:"2026-11-08T10:00:00Z"});
 assert.deepEqual(result,{leadsReceived:0,dealsReceived:0,financialsWatermarkUpdated:false,leadsWatermarkUpdated:true});
 assert.equal(saved.leadsCompleteThrough,"2026-11-08T10:00:00.000Z");
});

test("CRM import rejects an invalid lead completeness watermark before persistence",async()=>{
 let called=false;
 const store:CrmIngestionStore={async saveBatch(){called=true;}};
 await assert.rejects(ingestCrmBatch({store,leadsCompleteThrough:"not-a-date"}),/leadsCompleteThrough must be a valid timestamp/);
 assert.equal(called,false);
});

test("CRM batch parser accepts and validates lead completeness watermark",async()=>{
 const {parseCrmBatchPayload}=await import("../src/application/ingestion/crm-ingestion.js");
 assert.equal(parseCrmBatchPayload({leads:[],leadsCompleteThrough:"2026-11-08T10:00:00Z"}).leadsCompleteThrough,"2026-11-08T10:00:00Z");
 assert.throws(()=>parseCrmBatchPayload({leads:[],leadsCompleteThrough:"yesterday"}),/leadsCompleteThrough must be a valid timestamp/);
});


test("CRM batch parser rejects misspelled pipeline attribution fields", async () => {
  const {parseCrmBatchPayload}=await import("../src/application/ingestion/crm-ingestion.js");
  assert.throws(() => parseCrmBatchPayload({leads:[{
    sourceRecordId:"crm-stage-1",originatingContactSourceId:"crm-contact-1",
    personKey:"person-1",stage:"QUALIFIED",occurredAt:"2026-11-08T10:00:00Z",
  }]}),/unsupported fields: originatingContactSourceId/);
  assert.throws(() => parseCrmBatchPayload({leads:[null]}),/lead 0 must be an object/);
});
