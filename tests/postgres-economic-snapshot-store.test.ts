import test from "node:test";
import assert from "node:assert/strict";
import { PostgresEconomicSnapshotStore } from "../src/infrastructure/db/postgres-economic-snapshot-store.js";

const listingId="00000000-0000-4000-8000-000000000010";
const propertyId="00000000-0000-4000-8000-000000000020";

test("Postgres economic snapshot store loads direct mature CRM attribution and completeness watermarks",async()=>{
  const calls:string[]=[];
  const db={async query(sql:string){
    calls.push(sql);
    if(sql.includes("FROM metric_windows"))return{rows:[{
      id:"window-1",listing_id:listingId,window_from:"2026-10-01T00:00:00.000Z",window_to:"2026-10-30T00:00:00.000Z",
      impressions:1000,views:100,contacts:10,qualified_leads:null,spend_kopecks:"100000",source:"avito",captured_at:"2026-10-30T01:00:00.000Z",
    }]};
    if(sql.includes("FROM lead_events"))return{rows:[{
      id:"lead-row",property_id:propertyId,listing_id:listingId,person_key:"person-1",stage:"CONTACT",
      occurred_at:"2026-10-20T00:00:00.000Z",source:"crm",source_record_id:"crm-contact-1",first_response_seconds:120,
    }]};
    if(sql.includes("FROM deal_financial_outcomes"))return{rows:[{
      id:"outcome-row",deal_id:"deal-1",property_id:propertyId,listing_id:listingId,person_key:"person-1",
      lead_source_record_id:"crm-contact-1",revenue_kopecks:"500000",margin_kopecks:"300000",
      occurred_at:"2026-11-15T00:00:00.000Z",source:"crm",source_record_id:"crm-deal-1",
    }]};
    if(sql.includes("FROM listings"))return{rows:[{property_id:propertyId,id:listingId}]};
    if(sql.includes("crm_lead_sync_state"))return{rows:[{complete_through:"2026-10-30T00:00:00.000Z"}]};
    if(sql.includes("crm_financial_sync_state"))return{rows:[{complete_through:"2027-01-29T00:00:00.000Z"}]};
    throw new Error("Unexpected SQL: "+sql);
  }};
  const store=new PostgresEconomicSnapshotStore(db);
  const snapshot=await store.build([listingId],"2027-01-30T00:00:00.000Z");
  const item=snapshot.listings.get(listingId)!;
  assert.equal(item.financialEvidence,"DIRECT_ONLY");
  assert.equal(item.unitEconomics.status,"FULL_ROMI");
  assert.equal(item.unitEconomics.romi,2);
  assert.equal(item.financialDealCount,1);
  assert.equal(item.dealEconomics?.marginKopecks,300000);
  assert.equal(calls.length,6);
  assert.ok(calls.some(sql=>sql.includes("crm_lead_sync_state")));
  assert.ok(calls.some(sql=>sql.includes("crm_financial_sync_state")));
});

test("Postgres economic snapshot store returns no fabricated economics for an empty listing set",async()=>{
  let queried=false;
  const store=new PostgresEconomicSnapshotStore({async query(){queried=true;return{rows:[]};}});
  const snapshot=await store.build([]);
  assert.equal(queried,false);
  assert.equal(snapshot.listings.size,0);
});
