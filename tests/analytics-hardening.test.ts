import assert from "node:assert/strict";
import test from "node:test";
import { buildFunnel } from "../src/application/analytics/funnel.js";
import { cohortKey, sameComparableCohort } from "../src/application/analytics/cohorts.js";
import { compareWithCohort } from "../src/application/analytics/bottlenecks.js";

test("overlapping metric windows fail closed", () => {
  const windows:any[] = [
    {id:"1",listingId:"l",from:"2026-10-01",to:"2026-10-10",source:"avito",capturedAt:"2026-10-11",views:10},
    {id:"2",listingId:"l",from:"2026-10-05",to:"2026-10-12",source:"avito",capturedAt:"2026-10-13",views:20},
  ];
  assert.throws(() => buildFunnel("l", windows, []), /Overlapping metric windows/);
});

test("Avito contacts do not become qualified leads", () => {
  const windows:any[] = [{id:"1",listingId:"l",from:"2026-10-01",to:"2026-10-02",source:"avito",capturedAt:"2026-10-03",contacts:7}];
  assert.equal(buildFunnel("l", windows, []).qualifiedLeads, undefined);
});

test("default price cohort band is one million rubles", () => {
  const base:any = {propertyType:"apartment",complex:"X",rooms:2,areaM2:60,status:"AVAILABLE",features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},createdAt:"x",updatedAt:"x"};
  assert.equal(cohortKey({...base,priceKopecks:10_500_000_00}).priceBand,10);
  assert.equal(sameComparableCohort({...base,priceKopecks:10_100_000_00},{...base,priceKopecks:10_900_000_00}),true);
});


test("bottleneck confidence cannot exceed the cohort sample confidence", () => {
  const listing = { listingId: "l", impressions: 1000, views: 100, contacts: 20 };
  const cohort = { listingId: "c", impressions: 10, views: 2, contacts: 1 };
  const signal = compareWithCohort(listing, cohort).find((x) => x.stage === "IMPRESSION_TO_VIEW");
  assert.equal(signal?.confidence, "INSUFFICIENT_DATA");
});


test("funnel detects overlap by timestamp instant across timezone offsets", () => {
 const windows:any[] = [
  {id:"offset",listingId:"l",from:"2026-09-30T22:00:00.000-03:00",to:"2026-09-30T23:00:00.000-03:00",source:"avito",capturedAt:"2026-10-01T04:00:00Z",views:10},
  {id:"utc",listingId:"l",from:"2026-10-01T00:00:00.000Z",to:"2026-10-01T02:00:00.000Z",source:"avito",capturedAt:"2026-10-01T04:00:00Z",views:20},
 ];
 assert.throws(() => buildFunnel("l", windows, []), /Overlapping metric windows/);
});
