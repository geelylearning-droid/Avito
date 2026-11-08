import assert from "node:assert/strict";
import test from "node:test";
import { PostgresCrmIngestionStore } from "../src/infrastructure/db/postgres-crm-ingestion-store.js";
import { ingestCrmBatch } from "../src/application/ingestion/crm-ingestion.js";

const lead={sourceRecordId:"crm-lead-1",personKey:"hashed-person-1",stage:"CONTACT" as const,occurredAt:"2026-11-01T10:00:00Z"};
const deal={sourceRecordId:"crm-deal-1",dealId:"deal-1",personKey:"hashed-person-1",occurredAt:"2026-11-02T10:00:00Z",marginKopecks:250000};

function fakePool(failAt?:number){
 const calls:string[]=[];let released=false;
 const client:any={query:async(sql:string)=>{calls.push(sql.trim().split(/\s+/).slice(0,3).join(" "));if(failAt===calls.length)throw new Error("db failure");return{rows:[]};},release(){released=true;}};
 return{pool:{connect:async()=>client},calls,get released(){return released;}};
}

test("Postgres CRM store uses source identity upserts inside one transaction",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,leads:[lead],deals:[deal]});
 assert.deepEqual(fake.calls,["BEGIN","INSERT INTO lead_events(id,property_id,listing_id,person_key,stage,occurred_at,source,first_response_seconds,source_record_id)","INSERT INTO deal_financial_outcomes(id,deal_id,property_id,listing_id,person_key,revenue_kopecks,margin_kopecks,occurred_at,source,source_record_id)","COMMIT"]);
 assert.equal(fake.released,true);
});

test("Postgres CRM store rolls back the entire batch after a write failure",async()=>{
 const fake=fakePool(3);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(ingestCrmBatch({store,leads:[lead],deals:[deal]}),/db failure/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
 assert.equal(fake.released,true);
});


test("Postgres CRM store persists financial watermark in the same transaction",async()=>{
 const fake=fakePool();
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await ingestCrmBatch({store,financialsCompleteThrough:"2026-11-08T10:00:00Z"});
 assert.deepEqual(fake.calls,["BEGIN","INSERT INTO crm_financial_sync_state(source_key,complete_through) VALUES('crm',$1) ON CONFLICT (source_key) DO UPDATE SET complete_through=GREATEST(crm_financial_sync_state.complete_through,EXCLUDED.complete_through), updated_at=now()","COMMIT"]);
 assert.equal(fake.released,true);
});

test("Postgres CRM store rolls back financial watermark with the rest of the batch",async()=>{
 const fake=fakePool(2);
 const store=new PostgresCrmIngestionStore(fake.pool as any);
 await assert.rejects(ingestCrmBatch({store,financialsCompleteThrough:"2026-11-08T10:00:00Z"}),/db failure/);
 assert.equal(fake.calls.at(-1),"ROLLBACK");
});
