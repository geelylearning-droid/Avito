import assert from "node:assert/strict";
import test from "node:test";
import { attributeDealFinancialOutcomes } from "../src/application/analytics/deal-financial-attribution.js";

const direct={
  id:"00000000-0000-4000-8000-000000000001",
  dealId:"deal-1",
  listingId:"00000000-0000-4000-8000-000000000010",
  personKey:"person-1",
  revenueKopecks:1_000_000,
  marginKopecks:300_000,
  occurredAt:"2026-10-30T00:00:00Z",
  source:"crm" as const,
  sourceRecordId:"crm-1",
};

test("financial economics aggregate only directly attributed deals",()=>{
  const inferred={...direct,id:"00000000-0000-4000-8000-000000000002",dealId:"deal-2",listingId:undefined,propertyId:"00000000-0000-4000-8000-000000000020",sourceRecordId:"crm-2",marginKopecks:200_000};
  const result=attributeDealFinancialOutcomes({
    outcomes:[direct,inferred],
    activeListingIdsByProperty:new Map([[inferred.propertyId!,["00000000-0000-4000-8000-000000000011"]]]),
  });
  assert.equal(result.attributed.length,1);
  assert.equal(result.unresolved.length,1);
  assert.equal(result.unresolved[0]?.attribution.status,"PROPERTY_SINGLETON");
  assert.deepEqual(result.byListing.get(direct.listingId!),{
    listingId:direct.listingId,
    deals:1,
    revenueKopecks:1_000_000,
    marginKopecks:300_000,
  });
  assert.equal(result.coverage.directRate,0.5);
});

test("duplicate deal financial outcomes fail closed",()=>{
  assert.throws(()=>attributeDealFinancialOutcomes({
    outcomes:[direct,{...direct,id:"00000000-0000-4000-8000-000000000003",sourceRecordId:"crm-other"}],
  }),/duplicate deal financial outcome/);
});

test("duplicate CRM source records fail closed",()=>{
  assert.throws(()=>attributeDealFinancialOutcomes({
    outcomes:[direct,{...direct,id:"00000000-0000-4000-8000-000000000004",dealId:"deal-other"}],
  }),/duplicate CRM financial source record/);
});

test("negative contribution margin is preserved",()=>{
  const loss={...direct,marginKopecks:-50_000};
  const result=attributeDealFinancialOutcomes({outcomes:[loss]});
  assert.equal(result.byListing.get(direct.listingId!)?.marginKopecks,-50_000);
});

test("listing revenue is omitted when any directly attributed deal lacks revenue",()=>{
  const withoutRevenue={...direct,id:"00000000-0000-4000-8000-000000000005",dealId:"deal-2",sourceRecordId:"crm-2"};
  delete (withoutRevenue as Partial<typeof withoutRevenue>).revenueKopecks;
  const result=attributeDealFinancialOutcomes({outcomes:[direct,withoutRevenue]});
  assert.equal(result.byListing.get(direct.listingId!)?.deals,2);
  assert.equal(result.byListing.get(direct.listingId!)?.marginKopecks,600_000);
  assert.equal(result.byListing.get(direct.listingId!)?.revenueKopecks,undefined);
});
