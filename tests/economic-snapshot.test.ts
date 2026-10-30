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
