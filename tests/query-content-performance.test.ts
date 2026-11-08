import test from "node:test";
import assert from "node:assert/strict";
import { buildQueryContentComparisons, type QueryContentVersionObservation } from "../src/application/competitive-intelligence/query-content-performance.js";
const row=(id:string,listingId:string,version:string,overrides:Partial<QueryContentVersionObservation>={}):QueryContentVersionObservation=>({
 id,listingId,city:"Казань",searchQuery:"2-комнатная квартира центр",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,
 placementType:"PROMOTED",deviceType:"MOBILE",sortOrder:"RELEVANCE",windowFrom:"2026-10-01T00:00:00Z",windowTo:"2026-10-08T00:00:00Z",
 impressions:1000,views:100,contacts:10,crmContacts:10,qualifiedLeads:4,crmObserved:true,
 contentVersionId:version,title:version==="A"?"2-комнатная, 54 м²":"Квартира у парка, 54 м²",description:"Преимущество квартиры подтверждено.",assignmentCoversWindow:true,...overrides
});
test("compares only versions with at least ten independent listings each",()=>{
 const data=[...Array.from({length:10},(_,i)=>row("a"+i,"la"+i,"A")),
 ...Array.from({length:10},(_,i)=>row("b"+i,"lb"+i,"B",{views:150,contacts:12}))];
 const result=buildQueryContentComparisons(data);
 assert.equal(result.length,1);assert.equal(result[0]!.status,"OBSERVATIONAL");
 assert.equal(result[0]!.variants.length,2);assert.equal(result[0]!.variants[1]!.ctr,.15);
});
test("excludes windows not fully covered by the assigned content version",()=>{
 assert.equal(buildQueryContentComparisons([row("a","l1","A",{assignmentCoversWindow:false})]).length,0);
});
test("does not turn absent CRM coverage into zero",()=>{
 const data=[...Array.from({length:10},(_,i)=>row("a"+i,"la"+i,"A",{crmObserved:false,crmContacts:null,qualifiedLeads:null})),
 ...Array.from({length:10},(_,i)=>row("b"+i,"lb"+i,"B",{crmObserved:false,crmContacts:null,qualifiedLeads:null}))];
 const result=buildQueryContentComparisons(data);
 assert.equal(result[0]!.variants[0]!.qualifiedLeads,null);assert.equal(result[0]!.variants[0]!.contactToQualifiedRate,null);
});
test("one listing cannot count in two content pattern arms",()=>{
 const data=[row("a0","same-listing","A",{windowTo:"2026-10-08T00:00:00Z"}),
  row("b0","same-listing","B",{windowFrom:"2026-10-08T00:00:00Z",windowTo:"2026-10-15T00:00:00Z"}),
  ...Array.from({length:9},(_,i)=>row("a"+(i+1),"la"+i,"A")),
  ...Array.from({length:9},(_,i)=>row("b"+(i+1),"lb"+i,"B"))];
 const result=buildQueryContentComparisons(data);
 assert.equal(result[0]!.variants.reduce((n,v)=>n+v.uniqueListings,0),19);
 assert.equal(result[0]!.status,"INSUFFICIENT_DATA");
});
test("keeps query, device and placement contexts separate",()=>{
 const data=[...Array.from({length:10},(_,i)=>row("a"+i,"la"+i,"A")),
 ...Array.from({length:10},(_,i)=>row("b"+i,"lb"+i,"B",{deviceType:"DESKTOP"}))];
 assert.equal(buildQueryContentComparisons(data).length,2);
});
