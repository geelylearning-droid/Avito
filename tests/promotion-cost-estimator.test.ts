import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionCostReports, type PromotionRankObservation } from "../src/application/promotion/promotion-cost-estimator.js";
const base:PromotionRankObservation={id:"obs-a",listingId:"listing-a",externalItemId:"100000001",searchQuery:"2-комнатная квартира центр",city:"Казань",propertyType:"apartment",rooms:2,areaSqm:60,priceRub:9_000_000,searchPosition:2,spendKopecks:12_000,avitoQuoteKopecks:null,spendSource:"AVITO_STATS",spendWindowFrom:"2026-10-01T00:00:00.000Z",spendWindowTo:"2026-10-08T00:00:00.000Z",observedAt:"2026-10-08T00:00:00.000Z",placementType:"PROMOTED",deviceType:"MOBILE",sortOrder:"RELEVANCE",searchFilters:"район: центр"};
test("reports historical spend for target positions without claiming an exact bid",()=>{const r=buildPromotionCostReports([{...base,id:"a",listingId:"a",searchPosition:1,spendKopecks:10_000},{...base,id:"b",listingId:"b",searchPosition:3,spendKopecks:20_000},{...base,id:"c",listingId:"c",searchPosition:8,spendKopecks:30_000}],"2026-10-09T00:00:00.000Z");assert.equal(r.length,1);const t=r[0]!.targets.find(x=>x.targetPosition===3)!;assert.equal(t.uniqueListings,2);assert.equal(t.spendMinRub,100);assert.equal(t.spendMedianRub,150);assert.equal(t.status,"INSUFFICIENT_DATA");assert.ok(t.limitations.some(x=>x.includes("не гарантированная цена")));});
test("keeps city, query, property type and room cohorts separate",()=>{const r=buildPromotionCostReports([{...base,id:"a",listingId:"a"},{...base,id:"b",listingId:"b",city:"Самара"},{...base,id:"c",listingId:"c",searchQuery:"квартира у метро"},{...base,id:"d",listingId:"d",rooms:1}]);assert.equal(r.length,4);});
test("does not estimate rank targets that have no qualifying observations",()=>{const r=buildPromotionCostReports([{...base,id:"a",listingId:"a",searchPosition:12},{...base,id:"b",listingId:"b",searchPosition:15},{...base,id:"c",listingId:"c",searchPosition:20}]);const t=r[0]!.targets.find(x=>x.targetPosition===1)!;assert.equal(t.spendMedianRub,null);assert.equal(t.status,"INSUFFICIENT_DATA");});
test("separates Avito API spend from manually entered account spend",()=>{const r=buildPromotionCostReports([{...base,id:"a",listingId:"a",spendSource:"AVITO_STATS"},{...base,id:"b",listingId:"b",spendSource:"MANUAL_ACCOUNT"},{...base,id:"c",listingId:"c",spendSource:"MANUAL_ACCOUNT"}]);const t=r[0]!.targets.find(x=>x.targetPosition===3)!;assert.deepEqual(t.sourceCounts,{AVITO_STATS:1,MANUAL_ACCOUNT:2});assert.ok(t.limitations.some(x=>x.includes("вручную")));});

test("compares Avito quote to actual promotion spend only when both were observed",()=>{
 const r=buildPromotionCostReports([
  {...base,id:"q1",listingId:"q1",searchPosition:1,spendKopecks:10_000,avitoQuoteKopecks:30_000},
  {...base,id:"q2",listingId:"q2",searchPosition:2,spendKopecks:20_000,avitoQuoteKopecks:60_000},
  {...base,id:"q3",listingId:"q3",searchPosition:3,spendKopecks:30_000,avitoQuoteKopecks:null}
 ]);
 const top3=r[0]!.targets.find(x=>x.targetPosition===3)!;
 assert.equal(top3.avitoQuoteMedianRub,450);
 assert.equal(top3.quoteToActualRatio,3);
 assert.equal(top3.quoteObservations,2);
});

test("keeps organic and promoted positions in separate cohorts",()=>{
 const reports=buildPromotionCostReports([
  {...base,id:"p1",listingId:"p1",placementType:"PROMOTED"},
  {...base,id:"o1",listingId:"o1",placementType:"ORGANIC"},
  {...base,id:"p2",listingId:"p2",placementType:"PROMOTED"}
 ]);
 assert.equal(reports.length,2);
 assert.deepEqual(new Set(reports.map(x=>x.placementType)),new Set(["PROMOTED","ORGANIC"]));
});
test("keeps device, sort order and search filters in separate cohorts",()=>{
 const reports=buildPromotionCostReports([
  {...base,id:"a",listingId:"a"},
  {...base,id:"b",listingId:"b",deviceType:"DESKTOP"},
  {...base,id:"c",listingId:"c",sortOrder:"PRICE_ASC"},
  {...base,id:"d",listingId:"d",searchFilters:"район: север"}
 ]);
 assert.equal(reports.length,4);
});
