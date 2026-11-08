import assert from "node:assert/strict";
import test from "node:test";
import { buildEconomicSnapshot } from "../src/application/analytics/economic-snapshot.js";

const listingId="00000000-0000-4000-8000-000000000010";

test("economic snapshot grants full ROMI only from direct deal finance",()=>{
  const snapshot=buildEconomicSnapshot({
    listingIds:[listingId],
    windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[{id:"d",listingId,personKey:"p",stage:"DEAL",occurredAt:"2026-10-20T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"f",dealId:"deal",listingId,personKey:"p",marginKopecks:300000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
  });
  const item=snapshot.listings.get(listingId)!;
  assert.equal(item.unitEconomics.status,"FULL_ROMI");
  assert.equal(item.unitEconomics.romi,2);
  assert.equal(item.financialEvidence,"DIRECT_ONLY");
});

test("economic snapshot refuses full ROMI for property inferred finance",()=>{
  const propertyId="00000000-0000-4000-8000-000000000020";
  const snapshot=buildEconomicSnapshot({
    listingIds:[listingId],
    windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[{id:"d",listingId,personKey:"p",stage:"DEAL",occurredAt:"2026-10-20T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"f",dealId:"deal",propertyId,personKey:"p",marginKopecks:300000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
    activeListingIdsByProperty:new Map([[propertyId,[listingId]]]),
  });
  const item=snapshot.listings.get(listingId)!;
  assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
  assert.equal(item.unitEconomics.marginKopecks,undefined);
  assert.equal(item.financialEvidence,"NO_DIRECT_FINANCIAL_OUTCOME");
});


test("ambiguous property financial outcome blocks full ROMI for every active candidate listing", () => {
  const windows = ["a","b"].map((listingId) => ({id:"w-"+listingId,listingId,source:"avito" as const,from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:1000,views:100,contacts:10,spendKopecks:10000,capturedAt:"2026-10-30T00:00:00Z"}));
  const snap = buildEconomicSnapshot({
    listingIds:["a","b"],
    windows,
    leads:[],
    dealFinancialOutcomes:[{id:"f",dealId:"d",propertyId:"property-1",personKey:"p",marginKopecks:500000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-d"}],
    activeListingIdsByProperty:new Map([["property-1",["a","b"]]]),
  });
  assert.notEqual(snap.listings.get("a")!.unitEconomics.status,"FULL_ROMI");
  assert.notEqual(snap.listings.get("b")!.unitEconomics.status,"FULL_ROMI");
  assert.equal(snap.listings.get("a")!.unitEconomics.marginKopecks,undefined);
  assert.equal(snap.listings.get("b")!.unitEconomics.marginKopecks,undefined);
});

test("unattributed financial outcomes anywhere block listing FULL ROMI",()=>{
  const snapshot=buildEconomicSnapshot({
    listingIds:[listingId],
    windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[{id:"d",listingId,personKey:"p",stage:"DEAL",occurredAt:"2026-10-20T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[
      {id:"f1",dealId:"deal-1",listingId,personKey:"p",marginKopecks:300000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-deal-1"},
      {id:"f2",dealId:"deal-2",personKey:"unknown",marginKopecks:500000,occurredAt:"2026-10-21T00:00:00Z",source:"crm",sourceRecordId:"crm-deal-2"}
    ],
  });
  const item=snapshot.listings.get(listingId)!;
  assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
  assert.ok(item.unitEconomics.limitations.includes("global_financial_attribution_incomplete"));
});

test("economic snapshot aligns CRM outcomes and funnel stages to the Avito evidence period",()=>{
  const snapshot=buildEconomicSnapshot({
    listingIds:[listingId],
    windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[
      {id:"inside",listingId,personKey:"p1",stage:"DEAL",occurredAt:"2026-10-20T00:00:00Z",source:"crm"},
      {id:"outside",listingId,personKey:"p2",stage:"DEAL",occurredAt:"2026-11-05T00:00:00Z",source:"crm"}
    ],
    dealFinancialOutcomes:[
      {id:"inside-finance",dealId:"inside-deal",listingId,personKey:"p1",marginKopecks:200000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-inside"},
      {id:"outside-finance",dealId:"outside-deal",listingId,personKey:"p2",marginKopecks:900000,occurredAt:"2026-11-05T00:00:00Z",source:"crm",sourceRecordId:"crm-outside"}
    ],
  });
  const item=snapshot.listings.get(listingId)!;
  assert.equal(item.funnel.deals,1);
  assert.equal(item.financialDealCount,1);
  assert.equal(item.dealEconomics?.marginKopecks,200000);
  assert.equal(item.unitEconomics.romi,1);
  assert.equal(item.unitEconomics.status,"FULL_ROMI");
});

test("economic snapshot blocks FULL_ROMI when Avito evidence has a time gap",()=>{
  const snapshot=buildEconomicSnapshot({
    listingIds:[listingId],
    windows:[
      {id:"w1",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-10T00:00:00Z",contacts:5,spendKopecks:50000,capturedAt:"2026-10-10T00:00:00Z"},
      {id:"w2",listingId,source:"avito",from:"2026-10-20T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:5,spendKopecks:50000,capturedAt:"2026-10-30T00:00:00Z"}
    ],
    leads:[{id:"d",listingId,personKey:"p",stage:"DEAL",occurredAt:"2026-10-25T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"f",dealId:"deal",listingId,personKey:"p",marginKopecks:300000,occurredAt:"2026-10-25T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
  });
  const item=snapshot.listings.get(listingId)!;
  assert.equal(item.evidenceFrom,undefined);
  assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
  assert.ok(item.unitEconomics.limitations.includes("global_financial_attribution_incomplete"));
});


test("financial deal records provide deal count without requiring duplicate CRM DEAL stage events",()=>{
 const snapshot=buildEconomicSnapshot({
  listingIds:[listingId],
  windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
  leads:[{id:"q",listingId,personKey:"p",stage:"QUALIFIED",occurredAt:"2026-10-10T00:00:00Z",source:"crm"}],
  dealFinancialOutcomes:[{id:"f",dealId:"deal",listingId,personKey:"p",marginKopecks:300000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
 });
 const item=snapshot.listings.get(listingId)!;
 assert.equal(item.funnel.deals,1);
 assert.equal(item.unitEconomics.romi,2);
 assert.equal(item.unitEconomics.status,"FULL_ROMI");
});

test("more CRM DEAL-stage people than attributed financial deals blocks full ROMI",()=>{
 const snapshot=buildEconomicSnapshot({
  listingIds:[listingId],
  windows:[{id:"w",listingId,source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",contacts:10,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
  leads:[
   {id:"d1",listingId,personKey:"p1",stage:"DEAL",occurredAt:"2026-10-20T00:00:00Z",source:"crm"},
   {id:"d2",listingId,personKey:"p2",stage:"DEAL",occurredAt:"2026-10-21T00:00:00Z",source:"crm"}
  ],
  dealFinancialOutcomes:[{id:"f",dealId:"deal",listingId,personKey:"p1",marginKopecks:300000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
 });
 const item=snapshot.listings.get(listingId)!;
 assert.equal(item.funnel.deals,1);
 assert.equal(item.unitEconomics.romi,undefined);
 assert.ok(item.unitEconomics.limitations.includes("crm_deal_stage_exceeds_financial_records"));
});
