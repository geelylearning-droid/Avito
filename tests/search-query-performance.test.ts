import test from "node:test";
import assert from "node:assert/strict";
import { buildSearchQueryPerformanceReports, type SearchQueryPerformanceObservation } from "../src/application/competitive-intelligence/search-query-performance.js";
const row=(id:string,listingId:string,overrides:Partial<SearchQueryPerformanceObservation>={}):SearchQueryPerformanceObservation=>({
 id,listingId,city:"Казань",searchQuery:"2-комнатная квартира центр",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,
 windowFrom:"2026-10-01T00:00:00Z",windowTo:"2026-10-08T00:00:00Z",
 impressions:1000,views:100,contacts:10,crmContacts:10,qualifiedLeads:4,crmObserved:true,
 placementType:"PROMOTED",deviceType:"MOBILE",sortOrder:"RELEVANCE",...overrides
});
test("aggregates the query funnel and reports CTR separately from lead quality",()=>{
 const reports=buildSearchQueryPerformanceReports(Array.from({length:20},(_,i)=>row("r"+i,"l"+i)));
 assert.equal(reports.length,1);
 assert.equal(reports[0]!.ctr,0.1);
 assert.equal(reports[0]!.viewToContactRate,0.1);
 assert.equal(reports[0]!.contactToQualifiedRate,0.4);
 assert.equal(reports[0]!.qualifiedLeads,80);
 assert.equal(reports[0]!.status,"OBSERVATIONAL");
});
test("does not turn missing CRM coverage into zero qualified leads",()=>{
 const reports=buildSearchQueryPerformanceReports(Array.from({length:20},(_,i)=>row("r"+i,"l"+i,{crmObserved:false,crmContacts:null,qualifiedLeads:null})));
 assert.equal(reports[0]!.qualifiedLeads,null);
 assert.equal(reports[0]!.contactToQualifiedRate,null);
 assert.equal(reports[0]!.crmCoveredListings,0);
 assert.ok(reports[0]!.limitations.some(x=>x.includes("CRM-покрытие")));
});
test("keeps search contexts separate and deduplicates repeated windows per listing",()=>{
 const reports=buildSearchQueryPerformanceReports([
  row("a","l1"),row("b","l1"),row("c","l2",{searchQuery:"квартира у метро"}),
  row("d","l3"),row("e","l4"),row("f","l5"),row("g","l6")
 ]);
 const center=reports.find(x=>x.searchQuery==="2-комнатная квартира центр")!;
 assert.equal(center.uniqueListings,5);
 assert.equal(center.metricWindows,5);
 assert.equal(reports.length,2);
});
test("rejects invalid windows and incomplete metric records",()=>{
 const reports=buildSearchQueryPerformanceReports([
  row("a","l1",{windowTo:"2026-10-01T00:00:00Z"}),
  row("b","l2",{impressions:null}),
 ]);
 assert.equal(reports.length,0);
});
