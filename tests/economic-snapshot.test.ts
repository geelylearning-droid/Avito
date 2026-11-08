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
