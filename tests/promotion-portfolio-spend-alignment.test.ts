import test from "node:test";
import assert from "node:assert/strict";
import { resolveComparableTestedSpend, selectMaturedPromotionEconomicWindows } from "../src/application/promotion/daily-promotion-portfolio.js";
import type { CausalDoseResponseCurve } from "../src/application/experiments/promotion-dose-response.js";

const curve: CausalDoseResponseCurve={
 experimentId:"exp",scopeKey:"scope",status:"VALIDATED",confidence:"HIGH",causalEligible:true,
 measurementWindow:{startsAt:"2026-01-01T00:00:00Z",endsAt:"2026-01-08T00:00:00Z"},
 validatedAt:"2026-04-10T00:00:00Z",staleAfter:"2026-05-10T00:00:00Z",
 arms:{
  CONTROL:{listings:10,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},
  LOW:{listings:10,meanSpendKopecks:10000,meanImpressions:100,meanMarginKopecks:50000},
  MEDIUM:{listings:10,meanSpendKopecks:20000,meanImpressions:180,meanMarginKopecks:60000},
  HIGH:{listings:10,meanSpendKopecks:30000,meanImpressions:240,meanMarginKopecks:65000},
 },
 segments:[],diminishingReturns:true,limitations:[],
};
function dailyWindows(total:number,gapAt=-1){
 return Array.from({length:7},(_,i)=>({
  id:"w"+i,listingId:"listing",source:"avito" as const,
  from:new Date(Date.parse("2026-02-01T00:00:00Z")+i*86400000).toISOString(),
  to:new Date(Date.parse("2026-02-01T00:00:00Z")+(i+1)*86400000).toISOString(),
  spendKopecks:i===gapAt?undefined:Math.floor(total/7)+(i<total%7?1:0),
  capturedAt:"2026-02-08T00:00:00Z",
 }));
}

test("matches current spend only when a complete equal-duration window lands exactly on a tested arm",()=>{
 assert.equal(resolveComparableTestedSpend("listing",dailyWindows(10000),curve,"2026-02-08T00:00:00Z"),10000);
 assert.equal(resolveComparableTestedSpend("listing",dailyWindows(9000),curve,"2026-02-08T00:00:00Z"),undefined);
});

test("missing spend windows, gaps, and stale captures fail closed",()=>{
 assert.equal(resolveComparableTestedSpend("listing",dailyWindows(10000,3),curve,"2026-02-08T00:00:00Z"),undefined);
 assert.equal(resolveComparableTestedSpend("listing",dailyWindows(10000),"no curve" as never,"2026-02-08T00:00:00Z"),undefined);
 assert.equal(resolveComparableTestedSpend("listing",dailyWindows(10000),curve,"2026-02-11T00:00:00Z"),undefined);
});

test("financial attribution selects a matured contiguous window and excludes recent spend windows",()=>{
 const windows=[
  {id:"old",listingId:"listing",source:"avito" as const,from:"2026-01-01T00:00:00Z",to:"2026-01-08T00:00:00Z",spendKopecks:10000,capturedAt:"2026-05-01T00:00:00Z"},
  {id:"recent",listingId:"listing",source:"avito" as const,from:"2026-04-24T00:00:00Z",to:"2026-05-01T00:00:00Z",spendKopecks:10000,capturedAt:"2026-05-01T00:00:00Z"},
  {id:"old-crm",listingId:"listing",source:"crm" as const,from:"2026-01-01T00:00:00Z",to:"2026-01-08T00:00:00Z",spendKopecks:undefined,capturedAt:"2026-05-01T00:00:00Z"},
 ];
 const selected=selectMaturedPromotionEconomicWindows(windows,"2026-05-01T00:00:00Z");
 assert.deepEqual(selected.map(x=>x.id),["old","old-crm"]);
});
