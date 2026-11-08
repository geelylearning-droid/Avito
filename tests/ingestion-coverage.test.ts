import test from "node:test";import assert from "node:assert/strict";import { analyzeIngestionCoverage } from "../src/application/ingestion/ingestion-coverage.js";
const item=(id:string)=>({listing:{id,propertyId:"p",platform:"avito",state:"ACTIVE",autonomyLevel:"L1",createdAt:"x",updatedAt:"x"},currentContent:{}} as any);
test("coverage exposes partial and stale Avito ingestion",()=>{const r=analyzeIngestionCoverage({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a"),item("b")],properties:[],windows:[{id:"w",listingId:"a",from:"1",to:"2",source:"avito",capturedAt:"2026-10-28T00:00:00Z",spendKopecks:10}],leads:[]}});assert.equal(r.avitoMetricCoverage,.5);assert.equal(r.spendCoverage,.5);assert.deepEqual(r.staleAvitoListings.sort(),["a","b"]);assert.ok(r.issues.includes("partial_spend_coverage"));});
test("property-only CRM evidence does not masquerade as direct listing coverage",()=>{const r=analyzeIngestionCoverage({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a")],properties:[],windows:[],leads:[{id:"e",propertyId:"p",personKey:"x",stage:"CONTACT",occurredAt:"x",source:"crm"} as any],dealFinancialOutcomes:[{id:"d",dealId:"d",propertyId:"p",personKey:"x",marginKopecks:1,occurredAt:"x",source:"crm",sourceRecordId:"r"} as any]}});assert.equal(r.crmListingCoverage,0);assert.equal(r.directFinanceListingCoverage,0);});


test("inventory denominator includes active listings missing content",()=> {
 const r=analyzeIngestionCoverage({capturedAt:"2026-10-30T12:00:00Z",dataset:{
  items:[item("a")],properties:[],windows:[{id:"w",listingId:"a",from:"2026-10-01",to:"2026-10-02",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:10}],leads:[],
  inventory:{activeListingIds:["a","b"],experimentListingIds:[],activeListingsMissingContentIds:["b"],experimentListingsMissingContentIds:[]}
 }});
 assert.equal(r.listings,2);
 assert.equal(r.avitoMetricCoverage,.5);
 assert.equal(r.spendCoverage,.5);
 assert.equal(r.contentCoverage,.5);
 assert.deepEqual(r.missingContentListings,["b"]);
 assert.ok(r.issues.includes("active_listings_missing_content"));
});
