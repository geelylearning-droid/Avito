import assert from "node:assert/strict";
import test from "node:test";
import { PostgresCrmIngestionStore } from "../src/infrastructure/db/postgres-crm-ingestion-store.js";
import { ingestCrmBatch } from "../src/application/ingestion/crm-ingestion.js";

const lead={sourceRecordId:"crm-lead-1",personKey:"hashed-person-1",stage:"CONTACT" as const,occurredAt:"2026-11-01T10:00:00Z"};
const deal={sourceRecordId:"crm-deal-1",dealId:"deal-1",personKey:"hashed-person-1",leadSourceRecordId:"crm-lead-1",occurredAt:"2026-11-02T10:00:00Z",marginKopecks:250000};

function fakePool(failAt?:number, originatingLead:any={person_key:"hashed-person-1",listing_id:null,property_id:null,occurred_at:"2026-11-01T10:00:00Z",stage:"CONTACT"}, rejectLeadIdentityConflict=false, rejectDealIdentityConflict=false){
 const calls:string[]=[];let released=false;
 const client:any={query:async(sql:string)=>{calls.push(sql.trim().split(/\s+/).slice(0,3).join(" "));if(failAt===calls.length)throw new Error("db failure");return{rows:(sql.includes("SELECT person_key, listing_id")||sql.includes("SELECT person_key,listing_id"))?(originatingLead?[originatingLead]:[]):[],rowCount:(rejectLeadIdentityConflict && sql.includes("INSERT INTO lead_events")) || (rejectDealIdentityConflict && sql.includes("INSERT INTO deal_financial_outcomes"))?0:1};},release(){released=true;}};
 return{pool:{connect:async()=>client},calls,get released(){return released;}};
}

test("Postgres CRM store validates lead identity before writing financial outcomes",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,leads:[lead],deals:[deal]});
 assert.deepEqual(fake.calls,["BEGIN","INSERT INTO lead_events(id,property_id,listing_id,person_key,stage,occurred_at,source,first_response_seconds,source_record_id,originating_contact_source_record_id)","SELECT person_key, listing_id,","INSERT INTO deal_financial_outcomes(id,deal_id,property_id,listing_id,person_key,lead_source_record_id,revenue_kopecks,margin_kopecks,occurred_at,source,source_record_id)","COMMIT"]);
 assert.equal(fake.released,true);
});

test("Postgres CRM store rolls back the entire batch after a write failure",async()=>{
 const fake=fakePool(4);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(ingestCrmBatch({store,leads:[lead],deals:[deal]}),/db failure/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
 assert.equal(fake.released,true);
});

test("Postgres CRM store persists financial watermark in the same transaction",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,financialsCompleteThrough:"2026-11-08T10:00:00Z"});
 assert.deepEqual(fake.calls,["BEGIN","INSERT INTO crm_financial_sync_state(source_key,complete_through)","COMMIT"]);
 assert.equal(fake.released,true);
});

test("Postgres CRM store rolls back financial watermark with the rest of the batch",async()=>{
 const fake=fakePool(2);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(ingestCrmBatch({store,financialsCompleteThrough:"2026-11-08T10:00:00Z"}),/db failure/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
});

test("Postgres CRM store rejects a deal linked to a missing originating lead",async()=>{
 const fake=fakePool(undefined,null);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(ingestCrmBatch({store,deals:[deal]}),/does not reference an imported CRM lead/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
 assert.equal(fake.released,true);
});

test("Postgres CRM store rejects originating lead person or listing mismatches",async()=>{
 const wrongPerson=fakePool(undefined,{person_key:"another-person",listing_id:null,property_id:null,occurred_at:"2026-11-01T10:00:00Z",stage:"CONTACT"});
 await assert.rejects(ingestCrmBatch({store:new PostgresCrmIngestionStore(wrongPerson.pool as any),deals:[deal]}),/personKey does not match/);
 const wrongListing=fakePool(undefined,{person_key:"hashed-person-1",listing_id:"00000000-0000-4000-8000-000000000011",property_id:null,occurred_at:"2026-11-01T10:00:00Z",stage:"CONTACT"});
 await assert.rejects(ingestCrmBatch({store:new PostgresCrmIngestionStore(wrongListing.pool as any),deals:[{...deal,listingId:"00000000-0000-4000-8000-000000000010"}]}),/listingId does not match/);
});

test("Postgres CRM store rejects a deal dated before its originating lead",async()=>{
 const fake=fakePool(undefined,{person_key:"hashed-person-1",listing_id:null,property_id:null,occurred_at:"2026-11-03T10:00:00Z",stage:"CONTACT"});
 await assert.rejects(ingestCrmBatch({store:new PostgresCrmIngestionStore(fake.pool as any),deals:[deal]}),/precedes its originating lead/);
});


test("Postgres CRM store persists lead completeness watermark in the batch transaction",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,leadsCompleteThrough:"2026-11-08T10:00:00Z"});
 assert.deepEqual(fake.calls,["BEGIN","INSERT INTO crm_lead_sync_state(source_key,complete_through)","COMMIT"]);
 assert.equal(fake.released,true);
});


test("Postgres CRM store requires the deal source link to reference the initial CONTACT event",async()=>{
 const fake=fakePool(undefined,{person_key:"hashed-person-1",listing_id:null,property_id:null,occurred_at:"2026-11-01T10:00:00Z",stage:"QUALIFIED"});
 await assert.rejects(ingestCrmBatch({store:new PostgresCrmIngestionStore(fake.pool as any),deals:[deal]}),/must reference a CRM CONTACT event/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
});


test("Postgres CRM store rejects mutation of an existing source event identity",async()=>{
 const fake=fakePool(undefined,undefined,true);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(
  ingestCrmBatch({store,leads:[{...lead,stage:"QUALIFIED"}]}),
  /sourceRecordId conflicts with an existing event identity/,
 );
 assert.equal(fake.calls.at(-1),"ROLLBACK");
 assert.equal(fake.released,true);
});


test("Postgres CRM store rejects mutation of an existing financial source identity",async()=>{
 const fake=fakePool(undefined,undefined,false,true);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(
  ingestCrmBatch({store,deals:[{...deal,dealId:"replacement-deal"}]}),
  /financial sourceRecordId conflicts with an existing deal identity/,
 );
 assert.equal(fake.calls.at(-1),"ROLLBACK");
 assert.equal(fake.released,true);
});

test("Postgres CRM store allows financial amount corrections without changing deal identity",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,deals:[{...deal,marginKopecks:275000,revenueKopecks:900000}]});
 assert.equal(fake.calls.at(-1),"COMMIT");
});


test("Postgres CRM store validates and persists later pipeline events against exact CONTACT source IDs",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 const qualified={sourceRecordId:"crm-qualified-1",originatingContactSourceRecordId:"crm-lead-1",
  personKey:"hashed-person-1",stage:"QUALIFIED" as const,occurredAt:"2026-11-01T11:00:00Z"};
 await ingestCrmBatch({store,leads:[qualified,lead]});
 assert.deepEqual(fake.calls,[
  "BEGIN",
  "INSERT INTO lead_events(id,property_id,listing_id,person_key,stage,occurred_at,source,first_response_seconds,source_record_id,originating_contact_source_record_id)",
  "SELECT person_key,listing_id,property_id,occurred_at,stage FROM",
  "INSERT INTO lead_events(id,property_id,listing_id,person_key,stage,occurred_at,source,first_response_seconds,source_record_id,originating_contact_source_record_id)",
  "COMMIT",
 ]);
});

test("Postgres CRM store rejects a pipeline event linked to another person's CONTACT",async()=>{
 const fake=fakePool(undefined,{person_key:"another-person",listing_id:null,property_id:null,occurred_at:"2026-11-01T10:00:00Z",stage:"CONTACT"});
 const qualified={sourceRecordId:"crm-qualified-1",originatingContactSourceRecordId:"crm-lead-1",
  personKey:"hashed-person-1",stage:"QUALIFIED" as const,occurredAt:"2026-11-01T11:00:00Z"};
 await assert.rejects(ingestCrmBatch({store:new PostgresCrmIngestionStore(fake.pool as any),leads:[lead,qualified]}),/originating CONTACT personKey does not match/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
});
